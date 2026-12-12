import type { Capabilities } from '@rabbit-ui/core/capabilities/capabilities.dto';
import type {
  AppMeta,
  ConnectionInput,
  ConnectionSummary,
  KubernetesDiscoveryStatus,
  TestConnectionResult,
} from '@rabbit-ui/core/connections/contract.dto';
import type {
  ConnectionsFile,
  ImportConnectionsResult,
} from '@rabbit-ui/core/connections/transfer.dto';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { Vhost } from '@rabbit-ui/core/management/resources.dto';
import { connectionPath, request } from '../api/http';

export const connectionsApi = {
  meta: () => request<AppMeta>('GET', '/api/meta'),
  list: () => request<ConnectionSummary[]>('GET', '/api/connections'),
  kubernetesDiscovery: () => request<KubernetesDiscoveryStatus>('GET', '/api/kubernetes-discovery'),
  create: (input: ConnectionInput) => request<ConnectionSummary>('POST', '/api/connections', input),
  update: (id: string, input: ConnectionInput) =>
    request<ConnectionSummary>('PUT', connectionPath(id), input),
  remove: (id: string) => request<void>('DELETE', connectionPath(id)),
  exportAll: () => request<ConnectionsFile>('GET', '/api/connections/export'),
  importFile: (file: unknown) =>
    request<ImportConnectionsResult>('POST', '/api/connections/import', file),
  test: (input: ConnectionInput) =>
    request<TestConnectionResult>('POST', '/api/connections/test', input),
  capabilities: (id: string, refresh = false) =>
    request<Capabilities>(
      'GET',
      `${connectionPath(id)}/capabilities${refresh ? '?refresh=1' : ''}`,
    ),
  kubernetesObjects: (id: string) =>
    request<ManagedObject[]>('GET', `${connectionPath(id)}/kubernetes-objects`),
  vhosts: (id: string) => request<Vhost[]>('GET', `${connectionPath(id)}/vhosts`),
};
