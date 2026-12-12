import type { RequestLogPage } from '@rabbit-ui/core/platform/requests-contract.dto';
import { request } from '@platform/api/http.util';

export const requestsApi = {
  list: (filter: {
    errorsOnly: boolean;
    connectionId: string | undefined;
  }): Promise<RequestLogPage> => {
    const query = new URLSearchParams();
    if (filter.errorsOnly) {
      query.set('errors', 'true');
    }
    if (filter.connectionId !== undefined) {
      query.set('connection', filter.connectionId);
    }
    const qs = query.toString();
    return request<RequestLogPage>('GET', `/api/requests${qs ? `?${qs}` : ''}`);
  },
  revealLogFile: (): Promise<void> => request<void>('POST', '/api/log-file/reveal'),
};
