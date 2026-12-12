import type { AuditPage } from '@rabbit-ui/core/platform/audit-contract.dto';
import { request } from '@platform/api/http';

export const auditApi = {
  recent: () => request<AuditPage>('GET', '/api/audit'),
};
