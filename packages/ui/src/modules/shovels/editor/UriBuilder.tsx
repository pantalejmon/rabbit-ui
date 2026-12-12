import { buildAmqpUri } from '@rabbit-ui/core/shovels/amqp-uri.logic';
import type { AmqpUriParts } from '@rabbit-ui/core/shovels/amqp-uri.dto';
import { Field } from '@platform/ui/Field';
import { defaultPort, safeParse } from '../endpoint-uri.logic';
import type { JSX } from 'react';

const SCHEMES: readonly AmqpUriParts['scheme'][] = ['amqp', 'amqps'];

/** Field-by-field builder for a custom URI; the URI input below it stays the source of truth. */
export function UriBuilder({
  uri,
  onChange,
}: {
  uri: string;
  onChange: (uri: string) => void;
}): JSX.Element {
  const parts = safeParse(uri);
  if (!parts) {
    return (
      <p className="span-2 field__warning">
        The URI below cannot be parsed. Fix it there, or switch the broker to start over.
      </p>
    );
  }
  const update = (patch: Partial<AmqpUriParts>) => onChange(buildAmqpUri({ ...parts, ...patch }));
  const param = (key: string) => parts.params.find(([name]) => name === key)?.[1] ?? '';
  const setParam = (key: string, value: string) => {
    const others = parts.params.filter(([name]) => name !== key);
    update({ params: value ? [...others, [key, value]] : others });
  };
  const switchScheme = (scheme: AmqpUriParts['scheme']) =>
    // keep a custom port, follow the default one
    update({
      scheme,
      port: parts.port === defaultPort(parts.scheme) ? defaultPort(scheme) : parts.port,
    });
  const tls = parts.scheme === 'amqps';
  const text = (key: keyof AmqpUriParts) => (parts[key] as string | undefined) ?? '';

  return (
    <>
      <Field label="Scheme">
        <div className="segmented" role="group" aria-label="Scheme">
          {SCHEMES.map((scheme) => (
            <button
              type="button"
              key={scheme}
              aria-pressed={parts.scheme === scheme}
              onClick={() => switchScheme(scheme)}
            >
              {scheme === 'amqps' ? 'AMQPS (TLS)' : 'AMQP'}
            </button>
          ))}
        </div>
      </Field>
      <div className="field">
        <span className="field__label">Host and port</span>
        <div className="input-pair">
          <input
            className="input input--mono"
            aria-label="Host"
            value={parts.host}
            onChange={(event) => update({ host: event.target.value })}
            placeholder="rabbitmq.example.com"
          />
          <input
            className="input input--mono input-pair__narrow"
            aria-label="Port"
            value={parts.port ?? ''}
            onChange={(event) =>
              update({ port: event.target.value ? Number(event.target.value) : undefined })
            }
            placeholder={String(defaultPort(parts.scheme))}
            inputMode="numeric"
          />
        </div>
      </div>
      <Field label="Username">
        <input
          className="input input--mono"
          value={text('username')}
          onChange={(event) => update({ username: event.target.value || undefined })}
          autoComplete="off"
        />
      </Field>
      <Field label="Password" hint="*** keeps the stored password.">
        <input
          className="input input--mono"
          type="password"
          value={text('password')}
          onChange={(event) => update({ password: event.target.value })}
          autoComplete="new-password"
        />
      </Field>
      <Field label="Virtual host" className="span-2" hint="Plain name; it is encoded for you.">
        <input
          className="input input--mono"
          value={parts.vhost ?? '/'}
          onChange={(event) =>
            update({ vhost: event.target.value === '/' ? undefined : event.target.value })
          }
        />
      </Field>
      {tls && (
        <>
          <Field label="Verify peer">
            <select
              className="input"
              value={param('verify')}
              onChange={(event) => setParam('verify', event.target.value)}
            >
              <option value="">Broker default</option>
              <option value="verify_peer">verify_peer</option>
              <option value="verify_none">verify_none (insecure)</option>
            </select>
          </Field>
          <Field label="SNI host" optional>
            <input
              className="input input--mono"
              value={param('server_name_indication')}
              onChange={(event) => setParam('server_name_indication', event.target.value)}
              placeholder={parts.host}
            />
          </Field>
          <Field label="CA certificate" className="span-2" hint="Path on the broker node." optional>
            <input
              className="input input--mono"
              value={param('cacertfile')}
              onChange={(event) => setParam('cacertfile', event.target.value)}
              placeholder="/etc/rabbitmq/ca.pem"
            />
          </Field>
          <Field label="Client certificate" optional>
            <input
              className="input input--mono"
              value={param('certfile')}
              onChange={(event) => setParam('certfile', event.target.value)}
            />
          </Field>
          <Field label="Client key" optional>
            <input
              className="input input--mono"
              value={param('keyfile')}
              onChange={(event) => setParam('keyfile', event.target.value)}
            />
          </Field>
        </>
      )}
      <Field label="Heartbeat (s)" optional>
        <input
          className="input input--mono"
          value={param('heartbeat')}
          onChange={(event) => setParam('heartbeat', event.target.value)}
          placeholder="Default"
          inputMode="numeric"
        />
      </Field>
      <Field label="Connect timeout (ms)" optional>
        <input
          className="input input--mono"
          value={param('connection_timeout')}
          onChange={(event) => setParam('connection_timeout', event.target.value)}
          placeholder="Default"
          inputMode="numeric"
        />
      </Field>
    </>
  );
}
