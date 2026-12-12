import { parseAmqpUri } from './amqp-uri.js';
import type { ShovelValue } from './form.js';
export interface ReasonExplanation {
  /** Short, human headline. */
  title: string;
  /** What to check, most likely cause first. */
  hints: string[];
  /** Whether a connectivity check (run from rabbit-ui) can narrow it down. */
  suggestCheck: boolean;
  /** The end the reason names, when it names one. */
  side?: 'source' | 'destination';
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
  if (!reason) {
    return undefined;
  }
  const side = /source|src/i.test(reason)
    ? 'source'
    : /destination|dest/i.test(reason)
      ? 'destination'
      : undefined;
  const rule = RULES.find((rule) => rule.test.test(reason));
  if (!rule) {
    return {
      title: 'Shovel terminated',
      hints: ['See the raw reason below and the broker log for details.'],
      suggestCheck: true,
    };
  }
  return side ? { ...rule.explain, title: `${rule.explain.title} (${side})`, side } : rule.explain;
}

/**
 * `host:port` of the end a failure names – the first URI of that side, so the headline can say
 * where the shovel could not get to. Undefined for a direct (local) connection or an unreadable URI.
 */
export function failedEndpoint(
  definition: ShovelValue | undefined,
  side: ReasonExplanation['side'],
): string | undefined {
  if (!definition || !side) {
    return undefined;
  }
  const value = definition[side === 'source' ? 'src-uri' : 'dest-uri'];
  const uri = Array.isArray(value) ? value[0] : value;
  if (typeof uri !== 'string') {
    return undefined;
  }
  try {
    const parts = parseAmqpUri(uri);
    return parts.host ? `${parts.host}${parts.port ? `:${parts.port}` : ''}` : undefined;
  } catch {
    return undefined; // the raw reason below still says what failed
  }
}
