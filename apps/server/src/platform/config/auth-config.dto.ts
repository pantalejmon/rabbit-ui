import type { authConfigSchema, sessionSchema } from './auth-config.schema.js';
import type { z } from 'zod';

export type SessionConfig = z.infer<typeof sessionSchema>;

type ParsedAuthConfig = z.infer<typeof authConfigSchema>;

export interface StaticUser {
  username: string;
  passwordHash: string;
  groups?: string[] | undefined;
}

export type OidcConfig = Omit<
  Extract<ParsedAuthConfig, { mode: 'oidc' }>,
  'clientSecretFile' | 'publicUrl'
> & {
  /** Without a trailing slash. */
  publicUrl: string;
};

export type RabbitmqAuthConfig = Extract<ParsedAuthConfig, { mode: 'rabbitmq' }> & {
  connection: string;
};

/**
 * Set by the Electron app only, never by a config file: the server then answers just the
 * window that knows `token` (docs/desktop.md).
 */
export interface DesktopAuthConfig {
  mode: 'desktop';
  /** Random per start; sent as `Authorization: Bearer <token>`. */
  token: string;
  /** Who the audit log names – the operating system user. */
  user: string;
}

/** Auth config after secret files are read. */
export type AuthConfig =
  | Extract<ParsedAuthConfig, { mode: 'none' }>
  | DesktopAuthConfig
  | (Omit<Extract<ParsedAuthConfig, { mode: 'basic' }>, 'users'> & { users: StaticUser[] })
  | OidcConfig
  | RabbitmqAuthConfig;
