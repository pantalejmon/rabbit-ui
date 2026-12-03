import { z } from 'zod';

const MINUTES_PER_WEEK = 7 * 24 * 60;
const HOURS_PER_MONTH = 31 * 24;

const sessionSchema = z
  .object({
    /** Signed out after this long without a request. */
    idleTimeoutMinutes: z.number().int().min(1).max(MINUTES_PER_WEEK).default(60),
    /** Signed out this long after signing in, active or not. */
    maxAgeHours: z.number().int().min(1).max(HOURS_PER_MONTH).default(12),
    /** `auto`: Secure when the request came over HTTPS (behind a proxy: needs `server.trustProxy`). */
    secureCookie: z.enum(['auto', 'always', 'never']).default('auto'),
  })
  .strict()
  .prefault({});

export type SessionConfig = z.infer<typeof sessionSchema>;

const staticUserSchema = z
  .object({
    username: z.string().min(1).max(128),
    /** From `rabbit-ui hash-password`. Plain passwords are not accepted. */
    passwordHash: z.string().optional(),
    passwordHashFile: z.string().optional(),
  })
  .strict()
  .refine((u) => (u.passwordHash === undefined) !== (u.passwordHashFile === undefined), {
    message: 'set exactly one of passwordHash and passwordHashFile',
  });

export const authConfigSchema = z
  .discriminatedUnion('mode', [
    z
      .object({
        mode: z.literal('none'),
        /**
         * Allows `none` on an address other than loopback – only for setups where something in
         * front of rabbit-ui (an authenticating proxy) already decides who gets in.
         */
        allowRemote: z.boolean().default(false),
      })
      .strict(),
    z
      .object({
        mode: z.literal('basic'),
        users: z.array(staticUserSchema).min(1),
        session: sessionSchema,
      })
      .strict(),
  ])
  .prefault({ mode: 'none' });

type ParsedAuthConfig = z.infer<typeof authConfigSchema>;

export interface StaticUser {
  username: string;
  passwordHash: string;
}

/** Auth config after secret files are read. */
export type AuthConfig =
  | Extract<ParsedAuthConfig, { mode: 'none' }>
  | (Omit<Extract<ParsedAuthConfig, { mode: 'basic' }>, 'users'> & { users: StaticUser[] });

const LOOPBACK_HOSTS = new Set(['localhost', '::1', '[::1]']);

/** Whether binding to `host` keeps the server reachable from this machine only. */
export function isLoopback(host: string): boolean {
  return LOOPBACK_HOSTS.has(host) || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}
