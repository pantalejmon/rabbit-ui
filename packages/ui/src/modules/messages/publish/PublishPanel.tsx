import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { MAX_PUBLISH_BATCH } from '@rabbit-ui/core/messages/contract.constants';
import { emptyDraft, toPublishBody, validateDraft } from '@rabbit-ui/core/messages/draft.logic';
import type { MessageDraft } from '@rabbit-ui/core/messages/draft.dto';
import {
  renderBatch,
  renderDraft,
  unknownPlaceholders,
} from '@rabbit-ui/core/messages/templates.logic';
import { problemText } from '@platform/api/http.util';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Panel } from '@platform/ui/Panel';
import { messagesApi } from '../messages.api';
import { HeadersEditor } from './HeadersEditor';
import { PayloadEditor } from './PayloadEditor';
import { PropertiesSection } from './PropertiesSection';
import { PublishOutcome } from './PublishOutcome';
import { predictRoute } from './RoutePreview';
import { useTopologySnapshot } from '../useTopologySnapshot';
import { sectionHref } from '@platform/shell/navigation.logic';
import { TargetSection } from './TargetSection';
import { TemplatesBar } from './TemplatesBar';
import { randomUuid } from './uuid.util';
import { VariablesEditor } from './VariablesEditor';
import type { JSX } from 'react';

/** Shown in the route preview instead of a random id, so the preview does not flicker. */
const PREVIEW_UUID = '00000000-0000-4000-8000-000000000000';

export function PublishPanel({
  connId,
  vhost,
  initialExchange,
}: {
  connId: string;
  vhost: string;
  initialExchange: string | undefined;
}): JSX.Element {
  const access = useWriteAccess(connId, 'message.publish');
  const [draft, setDraft] = useState<MessageDraft>(() => ({
    ...emptyDraft(),
    exchange: initialExchange ?? '',
  }));
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [count, setCount] = useState(1);
  const [confirming, setConfirming] = useState(false);

  const preview = useMemo(
    () => renderDraft(draft, { seq: 1, now: new Date(), uuid: () => PREVIEW_UUID, variables }),
    [draft, variables],
  );
  // validate the rendered message: placeholders may turn into numbers or JSON
  const issues = validateDraft(preview);
  const unknown = unknownPlaceholders(draft, variables);
  const countValid = Number.isInteger(count) && count >= 1 && count <= MAX_PUBLISH_BATCH;

  // where the batch should land, by the topology at the moment of publishing
  const topology = useTopologySnapshot(connId, vhost);
  const [landedIn, setLandedIn] = useState<string[]>();
  const publish = useMutation({
    onMutate: () =>
      setLandedIn(topology.data ? predictRoute(topology.data, vhost, preview).names : undefined),
    mutationFn: () => {
      const now = new Date();
      const batch = renderBatch(draft, { count, variables, now, uuid: randomUuid });
      return messagesApi.publish(connId, {
        vhost,
        exchange: draft.exchange,
        messages: batch.map((message) => toPublishBody(message, now)),
      });
    },
    onSettled: () => setConfirming(false),
  });
  const start = () => (access.environment === 'prod' ? setConfirming(true) : publish.mutate());

  return (
    <div className="messages-layout">
      <Panel title="Message" className="messages-layout__main">
        <TemplatesBar
          connId={connId}
          current={{ draft, variables }}
          onLoad={(template) => {
            setDraft(template.draft);
            setVariables(template.variables);
          }}
        />
        <TargetSection
          connId={connId}
          vhost={vhost}
          draft={draft}
          preview={preview}
          onChange={setDraft}
        />
        <PayloadEditor draft={draft} issues={issues} onChange={setDraft} />
        <HeadersEditor draft={draft} issues={issues} onChange={setDraft} />
        <PropertiesSection draft={draft} issues={issues} onChange={setDraft} />
        <VariablesEditor variables={variables} unknown={unknown} onChange={setVariables} />
      </Panel>

      <aside className="messages-layout__side">
        <Panel title="Publish">
          <label className="field">
            <span className="field__label">Copies</span>
            <input
              className="input input--mono"
              type="number"
              min={1}
              max={MAX_PUBLISH_BATCH}
              value={count}
              aria-invalid={countValid ? undefined : true}
              onChange={(event) => setCount(event.target.valueAsNumber)}
            />
            <span className={countValid ? 'field__hint' : 'field__error'}>
              1 to {MAX_PUBLISH_BATCH}. Placeholders are filled for each copy.
            </span>
          </label>
          <button
            className="btn btn--primary publish-button"
            disabled={!access.writable || issues.length > 0 || !countValid || publish.isPending}
            title={
              access.reason ??
              (issues.length > 0 ? 'Fix the problems in the form first' : undefined)
            }
            onClick={start}
          >
            <Send />{' '}
            {publish.isPending
              ? 'Publishing…'
              : `Publish ${count > 1 ? `${count} messages` : 'message'}`}
          </button>
          {!access.writable && <p className="field__hint">{access.reason}</p>}
          {publish.isError && <p className="field__error">{problemText(publish.error)}</p>}
          {publish.data && (
            <PublishOutcome
              result={publish.data}
              landedIn={landedIn}
              peekHref={(queue) =>
                `${sectionHref(connId, 'messages')}?${new URLSearchParams({ vhost, tab: 'peek', queue })}`
              }
            />
          )}
        </Panel>
      </aside>

      {confirming && (
        <ConfirmDialog
          options={{
            title: `Publish to production?`,
            body: (
              <p>
                {count} message{count === 1 ? '' : 's'} to{' '}
                <code>{draft.exchange || '(default exchange)'}</code> in <code>{vhost}</code>.
                Consumers will process {count === 1 ? 'it' : 'them'} like any other message.
              </p>
            ),
            confirmLabel: 'Publish',
          }}
          busy={publish.isPending}
          onConfirm={() => publish.mutate()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
