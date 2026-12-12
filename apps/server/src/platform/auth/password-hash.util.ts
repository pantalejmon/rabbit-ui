import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/**
 * Password hashes for static users: `scrypt$<N>$<r>$<p>$<salt>$<key>` (base64). The cost is
 * stored in the hash, so it can be raised later without breaking existing ones.
 */
const PREFIX = 'scrypt';
const COST = 2 ** 15;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
/** Hashes with a higher cost than this are refused – a config typo must not stall every sign-in. */
const MAX_COST = 2 ** 20;
const BYTES_PER_COST_UNIT = 128;

interface ParsedHash {
  options: ScryptOptions;
  salt: Buffer;
  key: Buffer;
}

function derive(password: string, salt: Buffer, length: number, options: ScryptOptions) {
  const maxmem = 2 * BYTES_PER_COST_UNIT * (options.N ?? COST) * (options.r ?? BLOCK_SIZE);
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, length, { ...options, maxmem }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const options = { N: COST, r: BLOCK_SIZE, p: PARALLELISM };
  const key = await derive(password, salt, KEY_BYTES, options);
  return [PREFIX, COST, BLOCK_SIZE, PARALLELISM, salt.toString('base64'), key.toString('base64')]
    .map(String)
    .join('$');
}

/** Parses a stored hash; `undefined` when it is not one `hashPassword` could have produced. */
export function parsePasswordHash(hash: string): ParsedHash | undefined {
  const [prefix, costText, blockSizeText, parallelismText, salt, key, ...rest] = hash.split('$');
  const cost = Number(costText);
  const blockSize = Number(blockSizeText);
  const parallelism = Number(parallelismText);
  const valid =
    prefix === PREFIX &&
    rest.length === 0 &&
    Number.isInteger(cost) &&
    cost > 1 &&
    cost <= MAX_COST &&
    (cost & (cost - 1)) === 0 &&
    Number.isInteger(blockSize) &&
    blockSize >= 1 &&
    Number.isInteger(parallelism) &&
    parallelism >= 1 &&
    !!salt &&
    !!key;
  if (!valid) {
    return undefined;
  }
  const keyBytes = Buffer.from(key, 'base64');
  if (keyBytes.length === 0) {
    return undefined;
  }
  return {
    options: { N: cost, r: blockSize, p: parallelism },
    salt: Buffer.from(salt, 'base64'),
    key: keyBytes,
  };
}

/** Constant-time check of `password` against a stored hash. */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const parsed = parsePasswordHash(hash);
  if (!parsed) {
    return false;
  }
  const key = await derive(password, parsed.salt, parsed.key.length, parsed.options);
  return timingSafeEqual(key, parsed.key);
}
