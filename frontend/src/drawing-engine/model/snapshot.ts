/** Stable JSON for comparing validated snapshots and tying a confirmation to its exact input. */
export function snapshotKey(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(snapshotKey).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return '{' + Object.keys(object).sort()
      .filter(key => object[key] !== undefined)
      .map(key => JSON.stringify(key) + ':' + snapshotKey(object[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}
