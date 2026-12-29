export interface LibraryStore<T> { all(): Promise<T[]>; put(v: T): Promise<unknown>; remove(id: string): Promise<unknown> }
/** IndexedDB today; a cloud adapter only has to implement LibraryStore. */
export function localStore<T>(): LibraryStore<T> {
  const tx = <R>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<R>) => new Promise<R>((res, rej) => {
    const open = indexedDB.open("artforge", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("art", { keyPath: "id" });
    open.onerror = () => rej(open.error);
    open.onsuccess = () => { const t = open.result.transaction("art", mode), r = run(t.objectStore("art")); t.oncomplete = () => { open.result.close(); res(r.result); }; t.onabort = () => rej(t.error); };
  });
  return { all: () => tx<T[]>("readonly", s => s.getAll()), put: v => tx("readwrite", s => s.put(v)), remove: id => tx("readwrite", s => s.delete(id)) };
}
type Item = { id: string; blob: Blob };
const dataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
export async function backup<T extends Item>(items: T[], status: (a: T) => string) {
  const parts: string[] = [];
  for (const { blob, ...meta } of items) parts.push(JSON.stringify({ ...meta, status: status({ blob, ...meta } as T), data: await dataUrl(blob) }));
  return new Blob(['{"v":1,"items":[', parts.join(","), "]}"], { type: "application/json" });
}
/** Adds missing ids only; existing artwork is never overwritten. */
export async function restore<T extends Item>(file: File, store: LibraryStore<T>) {
  const j = JSON.parse(await file.text());
  if (j?.v !== 1 || !Array.isArray(j.items)) throw new Error("Not an ARTFORGE backup.");
  const have = new Set((await store.all()).map(a => a.id));
  let added = 0;
  for (const { data, status: _s, ...meta } of j.items) {
    if (typeof meta.id !== "string" || have.has(meta.id) || !/^data:image\//.test(data)) continue;
    await store.put({ ...meta, blob: await (await fetch(data)).blob() } as T); added++;
  }
  return added;
}
export type Provider = { on: boolean; url: string; model: string };
export const loadProvider = (): Provider => { try { return { on: false, url: "", model: "", ...JSON.parse(localStorage.getItem("provider") ?? "{}") }; } catch { return { on: false, url: "", model: "" }; } };
/** OpenAI-compatible endpoint, called from the browser. The key is never written to disk. */
export async function custom(p: Provider, key: string, prompt?: string) {
  if (!p.url.startsWith("https://")) throw new Error("Endpoint must start with https://");
  const r = await fetch(p.url.replace(/\/$/, "") + (prompt ? "/images/generations" : "/models"), { headers: { Authorization: `Bearer ${key}`, ...(prompt && { "Content-Type": "application/json" }) },
    ...(prompt && { method: "POST", body: JSON.stringify({ model: p.model, prompt, n: 1, size: "1456x2032", response_format: "b64_json" }) }) })
    .catch(() => { throw new Error("Cannot reach the provider (network or CORS blocked)."); });
  if (!r.ok) throw new Error(`Custom provider error ${r.status}${r.status === 401 ? ": invalid API key" : r.status === 429 ? ": quota or rate limit" : ""}`);
  if (!prompt) return new Blob();
  const b64 = (await r.json()).data?.[0]?.b64_json;
  if (!b64) throw new Error("Provider returned no b64_json image.");
  return (await fetch(`data:image/${b64[0] === "/" ? "jpeg" : "png"};base64,${b64}`)).blob();
}
export function usage(add = 0) {
  const k = "calls-" + new Date().toISOString().slice(0, 10);
  const n = Number(localStorage.getItem(k) ?? 0) + add; if (add) localStorage.setItem(k, String(n)); return n;
}
