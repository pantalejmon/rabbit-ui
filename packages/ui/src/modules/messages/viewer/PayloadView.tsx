import { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { bytesToBase64, hexDump, payloadViews } from '@rabbit-ui/core/messages/payload.logic';
import type { ViewedMessage } from '@rabbit-ui/core/messages/peek.dto';
import { fmtBytes } from '@platform/format/format.util';
import type { JSX } from 'react';

type View = 'json' | 'text' | 'hex' | 'base64';
const VIEW_LABEL: Record<View, string> = {
  json: 'JSON',
  text: 'Text',
  hex: 'Hex',
  base64: 'Base64',
};

/** The payload as pretty JSON, text, hex dump or base64 – whichever forms it has. */
export function PayloadView({ message }: { message: ViewedMessage }): JSX.Element {
  const views = useMemo(
    () => payloadViews(message.payload, message.payload_encoding),
    [message.payload, message.payload_encoding],
  );
  const available: View[] = [
    ...(views.json !== undefined ? (['json'] as const) : []),
    ...(views.text !== undefined ? (['text'] as const) : []),
    'hex',
    'base64',
  ];
  const [chosen, setChosen] = useState<View>(available[0]!);
  const view = available.includes(chosen) ? chosen : available[0]!;
  const content =
    view === 'json'
      ? views.json!
      : view === 'text'
        ? views.text!
        : view === 'hex'
          ? hexDump(views.bytes)
          : bytesToBase64(views.bytes);
  const truncated = views.bytes.length < message.payload_bytes;

  return (
    <section className="payload-view">
      <div className="payload-view__bar">
        <div className="segmented" role="group" aria-label="Payload view">
          {available.map((option) => (
            <button key={option} aria-pressed={view === option} onClick={() => setChosen(option)}>
              {VIEW_LABEL[option]}
            </button>
          ))}
        </div>
        <span className="payload-view__size">
          {truncated
            ? `First ${fmtBytes(views.bytes.length)} of ${fmtBytes(message.payload_bytes)}`
            : fmtBytes(message.payload_bytes)}
        </span>
        <button
          className="btn btn--ghost btn--sm"
          onClick={() => void navigator.clipboard?.writeText(content)}
        >
          <Copy /> Copy
        </button>
      </div>
      <pre className="code-block payload-view__content">{content}</pre>
    </section>
  );
}
