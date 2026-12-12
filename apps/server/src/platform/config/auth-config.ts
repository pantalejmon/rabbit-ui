import { z } from 'zod';

const MINUTES_PER_WEEK = 7 * 24 * 60;
const HOURS_PER_MONTH = 31 * 24;

export const sessionSchema = z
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
const staticUserSchema = z
  .object({
    username: z.string().min(1).max(128),
    /** From `rabbit-ui hash-password`. Plain passwords are not accepted. */
    passwordHash: z.string().optional(),
    passwordHashFile: z.string().optional(),
    /** For `access.rules[].groups`. */
    groups: z.array(z.string().min(1)).optional(),
  })
  .strict()
  .refine((user) => (user.passwordHash === undefined) !== (user.passwordHashFile === undefined), {
    message: 'set exactly one of passwordHash and passwordHashFile',
  });

const oidcSchema = z
  .object({
    mode: z.literal('oidc'),
    /** Issuer URL; `/.well-known/openid-configuration` is read from it. */
    issuer: z.url(),
    clientId: z.string().min(1),
    clientSecret: z.string().optional(),
    clientSecretFile: z.string().optional(),
    /** Where users reach rabbit-ui; the redirect URI is `<publicUrl>/api/auth/oidc/callback`. */
    publicUrl: z.url(),
    scopes: z.array(z.string().min(1)).default(['openid', 'profile', 'email']),
    /** Claim shown as the user name; falls back to `email`, then `sub`. */
    usernameClaim: z.string().min(1).default('preferred_username'),
    groupsClaim: z.string().min(1).default('groups'),
    /** When set, only members of at least one of these groups may sign in. */
    allowedGroups: z.array(z.string().min(1)).default([]),
    /** Shown on the sign-in button. */
    providerName: z.string().min(1).max(64).default('single sign-on'),
    /** Allows an `http://` issuer – for a local test provider only. */
    allowHttp: z.boolean().default(false),
    session: sessionSchema,
  })
  .strict()
  .refine((oidc) => oidc.clientSecret === undefined || oidc.clientSecretFile === undefined, {
    message: 'set at most one of clientSecret and clientSecretFile',
  })
  .refine((oidc) => oidc.allowHttp || !oidc.issuer.startsWith('http:'), {
    message: 'the issuer must use https (allowHttp: true for a local test provider)',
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
    oidcSchema,
    z
      .object({
        mode: z.literal('rabbitmq'),
        /** Connection whose broker checks the password; the first one when unset. */
        connection: z.string().min(1).optional(),
        session: sessionSchema,
      })
      .strict(),
  ])
  .prefault({ mode: 'none' });

const LOOPBACK_HOSTS = new Set(['localhost', '::1', '[::1]']);

/** Whether binding to `host` keeps the server reachable from this machine only. */
export function isLoopback(host: string): boolean {
  return LOOPBACK_HOSTS.has(host) || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}
