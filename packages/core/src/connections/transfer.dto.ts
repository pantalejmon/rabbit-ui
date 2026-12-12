import type { ConnectionInput } from './contract.dto.js';
import type { CONNECTIONS_FILE_FORMAT, CONNECTIONS_FILE_VERSION } from './transfer.constants.js';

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
