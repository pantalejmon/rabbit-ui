// Builds the installers of the current platform into release/ (docs/desktop.md#installers).
// Arguments go to electron-builder: `pnpm package --linux AppImage`, `pnpm package --dir`.
// Nothing is published here – the release workflow attaches the files to a GitHub release.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// One version for the whole app: the server's (CLAUDE.md, Git workflow).
const { version } = JSON.parse(
  readFileSync(new URL('../../server/package.json', import.meta.url), 'utf8'),
);
const result = spawnSync(
  'electron-builder',
  ['--publish', 'never', `-c.extraMetadata.version=${version}`, ...process.argv.slice(2)],
  { stdio: 'inherit', shell: process.platform === 'win32' },
);
process.exit(result.status ?? 1);
