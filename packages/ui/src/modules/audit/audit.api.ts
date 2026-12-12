import type { AuditPage } from '@rabbit-ui/core/platform/audit-contract.dto';
import { request } from '@platform/api/http.util';

export const auditApi = {
  recent: (): Promise<AuditPage> => request<AuditPage>('GET', '/api/audit'),
};
