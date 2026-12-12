import type { AccessPolicy } from '@rabbit-ui/core/platform/access.dto';
import type { z } from 'zod';
import type { AuthConfig } from './auth-config.dto.js';
import type {
  configSchema,
  connectionConfigSchema,
  prometheusServerSchema,
} from './config.schema.js';

export type PrometheusServerConfig = z.infer<typeof prometheusServerSchema>;

export type ConnectionConfig = z.infer<typeof connectionConfigSchema> & { id: string };

export type AppConfig = Omit<z.infer<typeof configSchema>, 'connections' | 'auth' | 'access'> & {
  auth: AuthConfig;
  access: AccessPolicy;
  connections: ConnectionConfig[];
};

export interface LoadConfigOptions {
  configPath?: string | undefined;
  env?: NodeJS.ProcessEnv;
  overrides?: { host?: string | undefined; port?: number | undefined };
}
