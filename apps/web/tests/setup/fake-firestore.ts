/**
 * Small in-memory stand-in for the Firebase Admin Firestore API used by @lsc/server modules, so
 * server workflows (transactions, queries, audit writes) can be tested without the emulator.
 * Supports: collection/doc refs, sub-collections, where (==, in, <, <=, >, >=, array-contains),
 * orderBy, limit, select, count, get, add, set (merge), create, update, delete, runTransaction,
 * FieldValue.serverTimestamp / increment / arrayUnion / delete.
 */
import { FieldValue, Timestamp } from "firebase-admin/firestore";

type Data = Record<string, unknown>;
let clock = Date.UTC(2026, 11, 8, 10, 0, 0);
const nextTs = () => Timestamp.fromMillis((clock += 1000));
let autoId = 0;

function resolveSentinel(v: unknown, prev: unknown): unknown {
  if (!(v instanceof FieldValue)) return v;
  const name = v.constructor.name;
  const any = v as unknown as Record<string, unknown>;
  if (name.includes("ServerTimestamp")) return nextTs();
  if (name.includes("Increment")) return (typeof prev === "number" ? prev : 0) + Number(any.operand ?? any._operand ?? 0);
  if (name.includes("ArrayUnion")) {
    const add = (any.elements ?? any._elements ?? []) as unknown[];
    const base = Array.isArray(prev) ? prev : [];
    return [...base, ...add.filter((x) => !base.includes(x))];
  }
  if (name.includes("Delete")) return undefined;
  return v;
}

function applyData(prev: Data | undefined, data: Data, merge: boolean): Data {
  const out: Data = merge && prev ? { ...prev } : {};
  for (const [k, v] of Object.entries(data)) {
    if (k.includes(".")) {
      const [head, ...rest] = k.split(".");
      const child = (out[head!] as Data | undefined) ?? {};
      out[head!] = applyData(child, { [rest.join(".")]: v }, true);
      continue;
    }
    const r = resolveSentinel(v, prev?.[k]);
    if (r === undefined && v instanceof FieldValue) delete out[k];
    else out[k] = r;
  }
  return out;
}

export class FakeDb {
  docs = new Map<string, Data>();
  collection(name: string) {
    return new FakeCollection(this, name);
  }
  doc(path: string) {
    const parts = path.split("/");
    return new FakeDocRef(this, parts.slice(0, -1).join("/"), parts.at(-1)!);
  }
  /** Firestore transactions are serializable (contending ones are retried); modelled by running them one at a time. */
  private txQueue: Promise<unknown> = Promise.resolve();
  runTransaction<T>(fn: (tx: FakeTx) => Promise<T>): Promise<T> {
    const run = async () => {
      const tx = new FakeTx(this);
      const result = await fn(tx);
      tx.commit();
      return result;
    };
    const next = this.txQueue.then(run, run);
    this.txQueue = next.catch(() => undefined);
    return next;
  }
  getAll(...refs: FakeDocRef[]) {
    return Promise.all(refs.map((r) => r.get()));
  }
  batch() {
    const tx = new FakeTx(this);
    const apply = tx.commit.bind(tx);
    return Object.assign(tx, { commit: async () => apply() });
  }
  /** Test helper: all docs of a collection path. */
  all(collection: string): Data[] {
    return [...this.docs.entries()].filter(([p]) => p.startsWith(`${collection}/`) && p.split("/").length === collection.split("/").length + 1).map(([, d]) => d);
  }
}

class FakeSnap {
  constructor(public ref: FakeDocRef, private d: Data | undefined) {}
  get exists() {
    return this.d !== undefined;
  }
  get id() {
    return this.ref.id;
  }
  data() {
    return this.d ? structuredClone(this.d) : undefined;
  }
  get(field: string) {
    return field.split(".").reduce<unknown>((o, k) => (o as Data | undefined)?.[k], this.d);
  }
}

export class FakeDocRef {
  constructor(private db: FakeDb, public parentPath: string, public id: string) {}
  get path() {
    return `${this.parentPath}/${this.id}`;
  }
  collection(name: string) {
    return new FakeCollection(this.db, `${this.path}/${name}`);
  }
  async get() {
    return new FakeSnap(this, this.db.docs.get(this.path));
  }
  async set(data: Data, opts?: { merge?: boolean }) {
    this.db.docs.set(this.path, applyData(this.db.docs.get(this.path), data, !!opts?.merge));
  }
  async create(data: Data) {
    if (this.db.docs.has(this.path)) throw Object.assign(new Error("ALREADY_EXISTS"), { code: 6 });
    this.db.docs.set(this.path, applyData(undefined, data, false));
  }
  async update(data: Data) {
    if (!this.db.docs.has(this.path)) throw Object.assign(new Error("NOT_FOUND"), { code: 5 });
    this.db.docs.set(this.path, applyData(this.db.docs.get(this.path), data, true));
  }
  async delete() {
    this.db.docs.delete(this.path);
  }
}

type Filter = { field: string; op: string; value: unknown };

class FakeQuery {
  constructor(protected db: FakeDb, public path: string, protected filters: Filter[] = [], protected order: { field: string; dir: string }[] = [], protected max = Infinity) {}
  where(field: string, op: string, value: unknown) {
    return new FakeQuery(this.db, this.path, [...this.filters, { field, op, value }], this.order, this.max);
  }
  orderBy(field: string, dir = "asc") {
    return new FakeQuery(this.db, this.path, this.filters, [...this.order, { field, dir }], this.max);
  }
  limit(n: number) {
    return new FakeQuery(this.db, this.path, this.filters, this.order, n);
  }
  select() {
    return this;
  }
  private matches(d: Data) {
    const val = (f: string) => f.split(".").reduce<unknown>((o, k) => (o as Data | undefined)?.[k], d);
    const cmp = (a: unknown) => (a instanceof Timestamp ? a.toMillis() : a) as number;
    return this.filters.every(({ field, op, value }) => {
      const v = val(field);
      switch (op) {
        case "==": return v === value;
        case "!=": return v !== value;
        case "in": return (value as unknown[]).includes(v);
        case "array-contains": return Array.isArray(v) && v.includes(value);
        case "<": return cmp(v) < cmp(value);
        case "<=": return cmp(v) <= cmp(value);
        case ">": return cmp(v) > cmp(value);
        case ">=": return cmp(v) >= cmp(value);
        default: throw new Error(`op ${op}`);
      }
    });
  }
  run(): FakeSnap[] {
    const depth = this.path.split("/").length + 1;
    let rows = [...this.db.docs.entries()]
      .filter(([p]) => p.startsWith(`${this.path}/`) && p.split("/").length === depth)
      .filter(([, d]) => this.matches(d));
    for (const o of [...this.order].reverse()) {
      rows = rows.sort(([, a], [, b]) => {
        const av = a[o.field] instanceof Timestamp ? (a[o.field] as Timestamp).toMillis() : (a[o.field] as number);
        const bv = b[o.field] instanceof Timestamp ? (b[o.field] as Timestamp).toMillis() : (b[o.field] as number);
        return (av > bv ? 1 : av < bv ? -1 : 0) * (o.dir === "desc" ? -1 : 1);
      });
    }
    return rows.slice(0, this.max).map(([p, d]) => new FakeSnap(new FakeDocRef(this.db, p.split("/").slice(0, -1).join("/"), p.split("/").at(-1)!), d));
  }
  async get() {
    const docs = this.run();
    return { docs, empty: docs.length === 0, size: docs.length, forEach: (f: (d: FakeSnap) => void) => docs.forEach(f) };
  }
  count() {
    return { get: async () => ({ data: () => ({ count: this.run().length }) }), __count: this };
  }
}

export class FakeCollection extends FakeQuery {
  doc(id?: string) {
    return new FakeDocRef(this.db, this.path, id ?? `auto${String(++autoId).padStart(6, "0")}`);
  }
  async add(data: Data) {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }
}

class FakeTx {
  private ops: (() => void)[] = [];
  private wrote = false;
  constructor(private db: FakeDb) {}
  async get(target: FakeDocRef | FakeQuery | { __count: FakeQuery }) {
    if (this.wrote) throw new Error("Firestore transactions require all reads to be executed before all writes.");
    if (target instanceof FakeDocRef) return target.get();
    if ("__count" in target) return { data: () => ({ count: target.__count.run().length }) };
    return (target as FakeQuery).get();
  }
  getAll(...refs: FakeDocRef[]) {
    return Promise.all(refs.map((r) => this.get(r)));
  }
  private push(fn: () => Promise<void>) {
    this.wrote = true;
    this.ops.push(() => void fn());
    return this;
  }
  set(ref: FakeDocRef, data: Data, opts?: { merge?: boolean }) {
    return this.push(() => ref.set(data, opts));
  }
  create(ref: FakeDocRef, data: Data) {
    if (this.db.docs.has(ref.path)) throw Object.assign(new Error(`ALREADY_EXISTS: ${ref.path}`), { code: 6 });
    return this.push(() => ref.create(data));
  }
  update(ref: FakeDocRef, data: Data) {
    if (!this.db.docs.has(ref.path)) throw Object.assign(new Error(`NOT_FOUND: ${ref.path}`), { code: 5 });
    return this.push(() => ref.update(data));
  }
  delete(ref: FakeDocRef) {
    return this.push(() => ref.delete());
  }
  commit() {
    this.ops.forEach((op) => op());
  }
}
