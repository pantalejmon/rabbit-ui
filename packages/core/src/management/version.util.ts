/** Parses `4.1.0`, `3.13.7+1.g1234`, `4.2.0-rc.1` into numeric parts. */
export function parseVersion(version: string): [number, number, number] | undefined {
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(version.trim());
  if (!match) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

/** Returns <0, 0, >0 like a comparator. Unparseable versions sort first. */
export function compareVersions(left: string, right: string): number {
  const pa = parseVersion(left);
  const pb = parseVersion(right);
  if (!pa || !pb) {
    return pa ? 1 : pb ? -1 : 0;
  }
  for (let index = 0; index < 3; index++) {
    const difference = pa[index]! - pb[index]!;
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
}

export function versionAtLeast(version: string, minimum: string): boolean {
  return parseVersion(version) !== undefined && compareVersions(version, minimum) >= 0;
}
