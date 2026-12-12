import { verifyPassword } from './password-hash.util.js';
import type { StaticUser } from '../config/auth-config.dto.js';
import type { Caller } from './caller.dto.js';

/** The users of `auth.mode: basic`, from the config file. */
export class StaticUsers {
  private readonly byName: Map<string, StaticUser>;

  constructor(private readonly users: readonly StaticUser[]) {
    this.byName = new Map(users.map((user) => [user.username, user]));
  }

  async verify(username: string, password: string): Promise<Caller | undefined> {
    const user = this.byName.get(username);
    // An unknown name still costs one hash, so response times do not tell which names exist.
    const hash = user?.passwordHash ?? this.users[0]?.passwordHash ?? '';
    const ok = await verifyPassword(password, hash);
    return user && ok ? { principal: { name: user.username, groups: user.groups } } : undefined;
  }
}
