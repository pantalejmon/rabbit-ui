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
import { connectionPath, request } from '@platform/api/http.util';

export const connectionsApi = {
  meta: (): Promise<AppMeta> => request<AppMeta>('GET', '/api/meta'),
  list: (): Promise<ConnectionSummary[]> => request<ConnectionSummary[]>('GET', '/api/connections'),
  kubernetesDiscovery: (): Promise<KubernetesDiscoveryStatus> =>
    request<KubernetesDiscoveryStatus>('GET', '/api/kubernetes-discovery'),
  create: (input: ConnectionInput): Promise<ConnectionSummary> =>
    request<ConnectionSummary>('POST', '/api/connections', input),
  update: (id: string, input: ConnectionInput): Promise<ConnectionSummary> =>
    request<ConnectionSummary>('PUT', connectionPath(id), input),
  remove: (id: string): Promise<void> => request<void>('DELETE', connectionPath(id)),
  exportAll: (): Promise<ConnectionsFile> =>
    request<ConnectionsFile>('GET', '/api/connections/export'),
  importFile: (file: unknown): Promise<ImportConnectionsResult> =>
    request<ImportConnectionsResult>('POST', '/api/connections/import', file),
  test: (input: ConnectionInput): Promise<TestConnectionResult> =>
    request<TestConnectionResult>('POST', '/api/connections/test', input),
  capabilities: (id: string, refresh = false): Promise<Capabilities> =>
    request<Capabilities>(
      'GET',
      `${connectionPath(id)}/capabilities${refresh ? '?refresh=1' : ''}`,
    ),
  kubernetesObjects: (id: string): Promise<ManagedObject[]> =>
    request<ManagedObject[]>('GET', `${connectionPath(id)}/kubernetes-objects`),
  vhosts: (id: string): Promise<Vhost[]> => request<Vhost[]>('GET', `${connectionPath(id)}/vhosts`),
};
