/** A copy without the keys whose value is `undefined` – for APIs that treat a present key as set. */
export function stripUndefined<TObject extends object>(object: TObject): TObject {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined),
  ) as TObject;
}
