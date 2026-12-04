// Builds the installers of the current platform into release/ (docs/desktop.md#installers).
// Arguments go to electron-builder: `pnpm package --linux AppImage`, `pnpm package --dir`.
// Nothing is published here – the release workflow attaches the files to a GitHub release.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// One version for the whole app: the server's (CLAUDE.md, Git workflow).
const { version } = JSON.parse(
  readFileSync(new URL('../../server/package.json', import.meta.url), 'utf8'),
);
// GitHub Actions passes a secret that does not exist as an empty string, and electron-builder
// takes an empty CSC_LINK for a certificate path (the current directory) instead of "unsigned".
// Unset means unsigned (docs/desktop.md#signing).
const SIGNING_VARIABLES = [
  'CSC_LINK',
  'CSC_KEY_PASSWORD',
  'WIN_CSC_LINK',
  'WIN_CSC_KEY_PASSWORD',
  'APPLE_ID',
  'APPLE_APP_SPECIFIC_PASSWORD',
  'APPLE_TEAM_ID',
];
const env = { ...process.env };
for (const name of SIGNING_VARIABLES) {
  if (env[name] === '') {
    delete env[name];
  }
}
const result = spawnSync(
  'electron-builder',
  ['--publish', 'never', `-c.extraMetadata.version=${version}`, ...process.argv.slice(2)],
  { stdio: 'inherit', shell: process.platform === 'win32', env },
);
process.exit(result.status ?? 1);
