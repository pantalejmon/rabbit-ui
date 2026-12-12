import { closeSync, mkdirSync, openSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

const LOG_DIR_NAME = 'logs';
const LOG_FILE_NAME = 'server.log';
/** A log past this size at start is moved aside to `server.log.1`, replacing the one before. */
export const MAX_LOG_BYTES = 5 * 1024 * 1024;
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

/**
 * The embedded server's log file in the data directory (docs/desktop.md#logs), created when
 * missing, readable by the user only. One older log is kept, so the file stays bounded across
 * starts.
 */
export function prepareLogFile(dataDir: string, maxBytes = MAX_LOG_BYTES): string {
  const dir = join(dataDir, LOG_DIR_NAME);
  mkdirSync(dir, { recursive: true, mode: DIR_MODE });
  const file = join(dir, LOG_FILE_NAME);
  try {
    if (statSync(file).size > maxBytes) {
      renameSync(file, `${file}.1`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
    // first start: nothing to move aside
  }
  closeSync(openSync(file, 'a', FILE_MODE));
  return file;
}
