import type { LoginRequest, SessionInfo } from '@rabbit-ui/core/platform/auth-contract';
import { request, setCsrfToken } from '@platform/api/http';

/** Keeps the CSRF token of whatever session the server reports. */
function remember(info: SessionInfo): SessionInfo {
  setCsrfToken(info.csrfToken);
  return info;
}

export const authApi = {
  session: async () => remember(await request<SessionInfo>('GET', '/api/auth/session')),
  login: async (body: LoginRequest) =>
    remember(await request<SessionInfo>('POST', '/api/auth/login', body)),
  logout: async () => {
    await request<void>('POST', '/api/auth/logout');
    setCsrfToken(undefined);
  },
};
