// Writes .br and .gz next to the built text assets, so the server sends them compressed without
// compressing on every request (@fastify/static preCompressed; docs/configuration.md#docker).
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const DIST = new URL('../dist/', import.meta.url).pathname;
/** Fonts and images are compressed already; source maps are only fetched by devtools. */
const COMPRESSIBLE = /\.(js|css|html|svg|json|txt)$/;
/** Below this, the headers outweigh the saving. */
const MIN_BYTES = 1024;

async function* files(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* files(path);
    } else {
      yield path;
    }
  }
}

let before = 0;
let after = 0;
for await (const path of files(DIST)) {
  if (!COMPRESSIBLE.test(path)) {
    continue;
  }
  const content = await readFile(path);
  if (content.length < MIN_BYTES) {
    continue;
  }
  const br = brotliCompressSync(content, {
    params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY },
  });
  await writeFile(`${path}.br`, br);
  await writeFile(`${path}.gz`, gzipSync(content, { level: 9 }));
  before += content.length;
  after += br.length;
}
console.log(
  `compressed ${Math.round(before / 1024)} KB of assets to ${Math.round(after / 1024)} KB (brotli)`,
);
