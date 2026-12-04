/*
 * Moving connections between rabbit-ui installations (docs/configuration.md#import-and-export).
 * An export file never holds passwords, tokens or credentials in URLs.
 */
import type { ConnectionInput } from './contract.js';

export const CONNECTIONS_FILE_FORMAT = 'rabbit-ui/connections';
export const CONNECTIONS_FILE_VERSION = 1;

/** `GET /api/connections/export`, and the body of `POST /api/connections/import`. */
export interface ConnectionsFile {
  format: typeof CONNECTIONS_FILE_FORMAT;
  version: typeof CONNECTIONS_FILE_VERSION;
  exportedAt: string;
  connections: ConnectionInput[];
}

export interface ImportConnectionsResult {
  /** Names of the connections added. */
  added: string[];
  skipped: { name: string; reason: string }[];
}
