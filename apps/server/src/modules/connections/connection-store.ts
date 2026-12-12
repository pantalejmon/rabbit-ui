import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { connectionConfigSchema, type ConnectionConfig } from '../../platform/config/config.js';

const FILE_NAME = 'connections.json';
/** It holds passwords: only the user running rabbit-ui may read it. */
const FILE_MODE = 0o600;

/**
 * Encrypts saved connections – the desktop app passes the operating system's keychain
 * (docs/desktop.md#saved-connections). Without one the file is plain JSON, mode 0600.
 */
export interface SecretVault {
  /** Recorded in the file, so a file sealed by something else is recognised. */
  readonly name: string;
  seal(text: string): Promise<string>;
  /**
   * Rejects when `sealed` cannot be decrypted (another keychain, another machine). `stale`: the
   * keychain has a newer key – the text should be sealed again.
   */
  open(sealed: string): Promise<{ text: string; stale: boolean }>;
}

/** The file when a vault encrypted it: the whole list, so URLs with credentials are covered too. */
interface SealedFile {
  sealedWith: string;
  data: string;
}

export interface StoredConnections {
  connections: ConnectionConfig[];
  /** The file could not be read and was moved aside under this name, in the same directory. */
  unreadableFile?: string;
}

function isSealedFile(value: unknown): value is SealedFile {
  const candidate = value as Partial<SealedFile> | null;
  return typeof candidate?.sealedWith === 'string' && typeof candidate.data === 'string';
}

function parseList(list: unknown[]): ConnectionConfig[] {
  return list.flatMap((raw) => {
    const parseResult = connectionConfigSchema.safeParse(raw);
    return parseResult.success && parseResult.data.id
      ? [{ ...parseResult.data, id: parseResult.data.id }]
      : [];
  });
}

/** Connections added in the UI, in `<dataDir>/connections.json`. */
export class ConnectionStore {
  private readonly file: string;

  constructor(
    private readonly dataDir: string,
    private readonly vault: SecretVault | undefined,
  ) {
    this.file = join(dataDir, FILE_NAME);
  }

  get encrypted(): boolean {
    return this.vault !== undefined;
  }

  /**
   * Reads the saved connections. A plain file is encrypted on the spot when a vault is there.
   * A file that cannot be read is moved aside rather than overwritten by the next save – the
   * connections in it may still be recovered with the keychain that sealed them.
   */
  async load(): Promise<StoredConnections> {
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch {
      return { connections: [] }; // nothing saved yet
    }
    let decoded: { list: unknown[]; resave: boolean };
    try {
      decoded = await this.decode(JSON.parse(text));
    } catch {
      return { connections: [], unreadableFile: await this.moveAside() };
    }
    const connections = parseList(decoded.list);
    if (decoded.resave) {
      await this.save(connections);
    }
    return { connections };
  }

  async save(connections: readonly ConnectionConfig[]): Promise<void> {
    const json = JSON.stringify(connections, null, 2);
    const text = this.vault
      ? JSON.stringify({
          sealedWith: this.vault.name,
          data: await this.vault.seal(json),
        } satisfies SealedFile)
      : json;
    await mkdir(this.dataDir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, text, { mode: FILE_MODE });
    await rename(tmp, this.file);
    await chmod(this.file, FILE_MODE);
  }

  /** The list in the file, and whether it should be written again (encrypted, or re-sealed). */
  private async decode(content: unknown): Promise<{ list: unknown[]; resave: boolean }> {
    if (Array.isArray(content)) {
      // saved before encryption was available: encrypt it now
      return { list: content, resave: this.vault !== undefined };
    }
    if (!isSealedFile(content) || content.sealedWith !== this.vault?.name) {
      throw new Error('sealed by something this server does not have');
    }
    const opened = await this.vault.open(content.data);
    const list: unknown = JSON.parse(opened.text);
    if (!Array.isArray(list)) {
      throw new Error('not a list of connections');
    }
    return { list, resave: opened.stale };
  }

  private async moveAside(): Promise<string> {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = join(this.dataDir, `connections.unreadable-${stamp}.json`);
    await rename(this.file, target);
    return basename(target);
  }
}
