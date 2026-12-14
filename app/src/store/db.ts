// Local storage of records. IndexedDB, append-only (put never overwrites a different id).
// No network, no account. If IndexedDB is unavailable (some private windows), falls back to localStorage.
import { looksLikeRecord, type Location, type Rec } from "../records";

const DB = "bodymap", STORE = "records", LS = "bodymap.records";

let dbp: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: "id" }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}
function tx<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    let out: T | undefined;
    const r = run(t.objectStore(STORE));
    if (r) r.onsuccess = () => (out = r.result);
    t.oncomplete = () => resolve(out as T);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
function lsRead(): Rec[] {
  const rows: unknown = JSON.parse(localStorage.getItem(LS) ?? "[]");
  if (!Array.isArray(rows) || !rows.every(looksLikeRecord)) throw Error("Unreadable local records");
  return rows;
}
// Let quota and access errors reject the write before state reports success.
const lsWrite = (rs: Rec[]) => localStorage.setItem(LS, JSON.stringify(rs));

export const store = {
  async all(): Promise<Rec[]> {
    const db = await open();
    if (!db) return lsRead();
    const rows = await tx<Rec[]>(db, "readonly", (s) => s.getAll());
    return rows.filter(looksLikeRecord);
  },
  async put(r: Rec): Promise<void> { await this.putMany([r]); },
  async putMany(rs: Rec[]): Promise<void> {
    const db = await open();
    if (!db) { const cur = lsRead(); const ids = new Set(cur.map((x) => x.id)); lsWrite([...cur, ...rs.filter((x) => !ids.has(x.id))]); return; }
    await tx(db, "readwrite", (s) => { for (const r of rs) s.add(r); });
  },
  async remove(ids: string[]): Promise<void> {
    const db = await open();
    if (!db) { const drop = new Set(ids); lsWrite(lsRead().filter((x) => !drop.has(x.id))); return; }
    await tx(db, "readwrite", (s) => { for (const id of ids) s.delete(id); });
  },
};

/** All versions of one logical record: walk `supersedes` back and forward. */
export function chainOf(all: Rec[], id: string): string[] {
  const byId = new Map(all.map((r) => [r.id, r]));
  const out = new Set<string>();
  let cur: Rec | undefined = byId.get(id);
  while (cur && !out.has(cur.id)) { out.add(cur.id); cur = cur.supersedes ? byId.get(cur.supersedes) : undefined; }
  let grew = true;
  while (grew) { grew = false; for (const r of all) if (r.supersedes && out.has(r.supersedes) && !out.has(r.id)) { out.add(r.id); grew = true; } }
  return [...out];
}

export interface Backup { format: "bodymap-backup"; schema_version: "1.0"; exported_at: string; app_version?: string; locale?: "zh" | "en"; region?: "CN" | "US" | "other"; records: Rec[] }
function validPoint(p: Location) {
  return p && typeof p.part_id === "string" && /^[a-z0-9]+(_[a-z0-9]+)*$/.test(p.part_id)
    && ["left","right","midline"].includes(p.side)
    && ["skin","muscle","bone","deep"].includes(p.depth)
    && Array.isArray(p.local) && p.local.length === 3
    && p.local.every(v => Number.isFinite(v) && v >= 0 && v <= 1);
}
export function parseBackup(text: string): Backup | null {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return null; }
  if (!j || typeof j !== "object") return null;
  const b = j as Record<string, unknown>;
  if (b.format !== "bodymap-backup" || b.schema_version !== "1.0" || !Array.isArray(b.records)) return null;
  const records = (b.records as unknown[]).filter(looksLikeRecord).filter(r =>
    !r.marks || r.marks.every(m => validPoint(m.location)
      && (m.to === undefined || validPoint(m.to))
      && (m.radius === undefined || (Number.isFinite(m.radius) && m.radius >= 0 && m.radius <= 1))));
  if (b.records.length && !records.length) return null;
  return { format: "bodymap-backup", schema_version: "1.0", exported_at: String(b.exported_at ?? ""), records };
}
