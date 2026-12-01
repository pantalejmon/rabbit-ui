import { MASK, buildAmqpUri, parseAmqpUri, type AmqpUriParts } from './uri.js';
import type { ShovelValue } from './model.js';

export interface ReasonExplanation {
  /** Short, human headline. */
  title: string;
  /** What to check, most likely cause first. */
  hints: string[];
  /** Whether a connectivity check (run from rabbit-ui) can narrow it down. */
  suggestCheck: boolean;
}

interface Rule {
  test: RegExp;
  explain: ReasonExplanation;
}

const CONNECT_HINTS = [
  'Credentials in the URI (user, password) – RabbitMQ reports a wrong password the same way.',
  'Host and port are reachable from the broker node that runs the shovel (not from your laptop).',
  'The vhost exists on the target – the default vhost is %2F, a trailing "/" means an empty vhost name.',
  'TLS: amqps:// with port 5671, certificate paths valid on the broker node.',
];

/**
 * Known termination reasons. RabbitMQ 4.x reports most connection failures as
 * the same generic text, so the explanation lists likely causes and points to
 * the connectivity check, which can tell them apart. Older versions report
 * Erlang terms – the more specific rules match those.
 */
const RULES: Rule[] = [
  {
    test: /auth_failure|ACCESS_REFUSED|access_refused|authentication|password/i,
    explain: {
      title: 'Authentication failed',
      hints: [
        'Check user name and password in the URI.',
        'Check that the user may access the vhost in the URI.',
      ],
      suggestCheck: true,
    },
  },
  {
    test: /nxdomain|ENOTFOUND|getaddrinfo/i,
    explain: {
      title: 'Host name could not be resolved',
      hints: [
        'The host is resolved by the broker node – use a name its DNS knows (e.g. the Kubernetes service name).',
      ],
      suggestCheck: false,
    },
  },
  {
    test: /econnrefused/i,
    explain: {
      title: 'Connection refused',
      hints: [
        'Nothing listens on that host/port – AMQP is 5672, AMQPS 5671.',
        'A firewall or network policy may block the broker node.',
      ],
      suggestCheck: true,
    },
  },
  {
    test: /timeout|etimedout/i,
    explain: {
      title: 'Connection timed out',
      hints: [
        'The host is not reachable from the broker node (firewall, network policy, wrong address).',
      ],
      suggestCheck: true,
    },
  },
  {
    test: /tls|ssl|certificate|handshake|bad_cert|unknown_ca/i,
    explain: {
      title: 'TLS handshake failed',
      hints: [
        'Use amqps:// with the TLS port (usually 5671).',
        'cacertfile / certfile / keyfile must exist on the broker node.',
        'Check server_name_indication when connecting through a proxy or by IP.',
      ],
      suggestCheck: true,
    },
  },
  {
    test: /not_allowed|vhost.*not found|NOT_ALLOWED/i,
    explain: {
      title: 'Virtual host not accessible',
      hints: [
        'The vhost in the URI does not exist or the user has no permissions on it. Default vhost = %2F.',
      ],
      suggestCheck: true,
    },
  },
  {
    test: /set up topology|not_found|NOT_FOUND|no queue|no exchange/i,
    explain: {
      title: 'Queue or exchange missing',
      hints: [
        'With "predeclared" the queue / exchange must already exist.',
        'Otherwise the user needs "configure" permission to declare it.',
        'A queue declared with different arguments than the existing one is also rejected (PRECONDITION_FAILED).',
      ],
      suggestCheck: true,
    },
  },
  {
    test: /precondition_failed|PRECONDITION_FAILED|inequivalent/i,
    explain: {
      title: 'Declaration does not match an existing object',
      hints: [
        'The queue exists with different arguments (type, durability, TTL…). Enable "predeclared" to use it as it is.',
      ],
      suggestCheck: false,
    },
  },
  {
    test: /failed to connect to (source|destination)/i,
    explain: { title: 'Cannot connect', hints: CONNECT_HINTS, suggestCheck: true },
  },
];

export function explainShovelReason(reason: string | undefined): ReasonExplanation | undefined {
  if (!reason) return undefined;
  const side = /source|src/i.test(reason)
    ? 'source'
    : /destination|dest/i.test(reason)
      ? 'destination'
      : undefined;
  const rule = RULES.find((r) => r.test.test(reason));
  if (!rule) {
    return {
      title: 'Shovel terminated',
      hints: ['See the raw reason below and the broker log for details.'],
      suggestCheck: true,
    };
  }
  return side ? { ...rule.explain, title: `${rule.explain.title} (${side})` } : rule.explain;
}

// ---------------------------------------------------------- secret handling

export interface KnownCredential {
  host: string;
  port?: number | undefined;
  username: string;
  password: string;
}

function samePlace(
  a: AmqpUriParts,
  b: { host: string; port?: number | undefined; username?: string | undefined },
) {
  const port = (p: AmqpUriParts | typeof b, scheme: string) =>
    p.port ?? (scheme === 'amqps' ? 5671 : 5672);
  return (
    a.host.toLowerCase() === b.host.toLowerCase() &&
    port(a, a.scheme) === port(b, a.scheme) &&
    a.username === b.username
  );
}

/**
 * The UI only ever sees URIs with `***` instead of passwords. When it sends one
 * back, put the real password in again – taken from the previously stored
 * definition (same host, port and user) or from a saved connection.
 *
 * Returns the restored value and the URIs whose password could not be restored.
 */
export function restoreMaskedPasswords(
  next: ShovelValue,
  previous: ShovelValue | undefined,
  known: readonly KnownCredential[] = [],
): { value: ShovelValue; unresolved: string[] } {
  const prevUris = [previous?.['src-uri'], previous?.['dest-uri']]
    .flatMap((u) => (Array.isArray(u) ? u : u === undefined ? [] : [u]))
    .map(String)
    .flatMap((u) => {
      try {
        return [parseAmqpUri(u)];
      } catch {
        return [];
      }
    });
  const unresolved: string[] = [];
  const fix = (uri: string): string => {
    let p: AmqpUriParts;
    try {
      p = parseAmqpUri(uri);
    } catch {
      return uri;
    }
    if (p.password !== MASK) return uri;
    const fromPrev = prevUris.find((q) => q.password !== undefined && samePlace(p, q));
    const fromKnown = known.find((k) => samePlace(p, k));
    const password = fromPrev?.password ?? fromKnown?.password;
    if (password === undefined) {
      unresolved.push(uri);
      return uri;
    }
    return buildAmqpUri({ ...p, password });
  };
  const value: ShovelValue = { ...next };
  for (const key of ['src-uri', 'dest-uri']) {
    const u = next[key];
    if (typeof u === 'string') value[key] = fix(u);
    else if (Array.isArray(u)) value[key] = u.map((x) => fix(String(x)));
  }
  return { value, unresolved };
}
