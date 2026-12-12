import { readFileSync } from 'node:fs';

/** Version from package.json – works from src (tsx) and dist alike. */
export const VERSION: string = (
  JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;
