import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { validateExchange } from '@rabbit-ui/core/topology/object-validation.logic';
import { problemText } from '@platform/api/http.util';
import { Drawer } from '@platform/ui/Drawer';
import { topologyApi } from '../topology.api';
import { ExchangeFormFields } from './ExchangeFormFields';
import { emptyExchangeForm, exchangeArgumentsOf } from './exchange-form.logic';
import type { JSX } from 'react';

export function CreateExchangeDrawer({
  connId,
  vhost,
  exchangeTypes,
  exchanges,
  onClose,
  onCreated,
}: {
  connId: string;
  vhost: string;
  exchangeTypes: string[];
  exchanges: TopologyNode[];
  onClose: () => void;
  onCreated: (name: string) => void;
}): JSX.Element {
  const [form, setForm] = useState(emptyExchangeForm);
  const { name, type, durable, autoDelete, internal } = form;
  const draft = { type, durable, autoDelete, internal, arguments: exchangeArgumentsOf(form) };
  const issues = validateExchange({ name, ...draft });
  const create = useMutation({
    mutationFn: () => topologyApi.createExchange(connId, vhost, name, draft),
    onSuccess: () => onCreated(name),
  });

  return (
    <Drawer
      title="New exchange"
      subtitle={`Virtual host ${vhost}`}
      onClose={onClose}
      footer={
        <>
          {create.isError && <span className="field__error">{problemText(create.error)}</span>}
          <span style={{ flex: 1 }} />
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            disabled={issues.some((issue) => issue.severity === 'error') || create.isPending}
            onClick={() => create.mutate()}
          >
            Create exchange
          </button>
        </>
      }
    >
      <ExchangeFormFields
        state={form}
        onChange={setForm}
        exchangeTypes={exchangeTypes}
        exchanges={exchanges}
        issues={issues}
      />
    </Drawer>
  );
}
