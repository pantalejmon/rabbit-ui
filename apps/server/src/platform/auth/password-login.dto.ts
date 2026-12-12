import type { Caller } from './caller.dto.js';

export interface PasswordVerifier {
  verify(username: string, password: string): Promise<Caller | undefined>;
}
