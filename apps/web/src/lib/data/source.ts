/**
 * Where list data comes from.
 *  - "demo": isolated sample records (src/features/demo/data.ts), never persisted.
 *  - "live": Firestore via feature repositories. In Phase 1 the collections are locked by
 *    security rules (no authenticated users yet) and contain no records, so live lists are
 *    empty and screens render their zero-data states.
 */
export type DataSource = "demo" | "live";

export function sourceFor(demoEnabled: boolean): DataSource {
  return demoEnabled ? "demo" : "live";
}
