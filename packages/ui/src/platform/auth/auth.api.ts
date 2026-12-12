import type { LoginRequest, SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';
import { request, setCsrfToken } from '@platform/api/http.util';

/** Keeps the CSRF token of whatever session the server reports. */
function remember(info: SessionInfo): SessionInfo {
  setCsrfToken(info.csrfToken);
  return info;
}

export const authApi = {
  session: async (): Promise<SessionInfo> =>
    remember(await request<SessionInfo>('GET', '/api/auth/session')),
  login: async (body: LoginRequest): Promise<SessionInfo> =>
    remember(await request<SessionInfo>('POST', '/api/auth/login', body)),
  logout: async (): Promise<SessionInfo> =>
    remember(await request<SessionInfo>('POST', '/api/auth/logout')),
};
