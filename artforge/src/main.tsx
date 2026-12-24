import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { SPEC, inspect, plan, setDpi, type Check } from "./lib";
import "./style.css";

type Art = { id: string; title: string; prompt: string; created: number; blob: Blob; parent?: string };
const THEMES = ["Scandinavian urban expression","Emotive alternative rock","French hip-hop & futuristic digital","Stealth adventure & cartoon thieves","Historical manga romance & suspense","German hip-hop & alternative R&B","European rap & introspective storytelling","Indie singer-songwriter","Victorian fantasy detective","Military anime & armored battles","Tactical modern warfare","German motivational urban","Alternative rock & resilience","Tropical zombie survival","Musical horror comedy & botanicals"];

function db<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((res, rej) => {
    const open = indexedDB.open("artforge", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("art", { keyPath: "id" });
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("art", mode), r = run(tx.objectStore("art"));
      tx.oncomplete = () => { open.result.close(); res(r.result); };
      tx.onabort = () => rej(tx.error);
    };
  });
}

function App() {
  const [list, setList] = useState<Art[]>([]);
  const [sel, setSel] = useState<Art>();
  const [prompt, setPrompt] = useState("");
  const [ideas, setIdeas] = useState<string[]>([]);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [checks, setChecks] = useState<Check[]>([]);
  const [url, setUrl] = useState("");

  const load = () => db<Art[]>("readonly", s => s.getAll()).then(a => setList(a.sort((x, y) => y.created - x.created)));
  useEffect(() => { load().catch(e => setMsg(String(e))); }, []);
  useEffect(() => {
    setChecks([]);
    if (!sel) return;
    const u = URL.createObjectURL(sel.blob); setUrl(u);
    sel.blob.arrayBuffer().then(b => setChecks(inspect(new Uint8Array(b))));
    return () => URL.revokeObjectURL(u);
  }, [sel]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setMsg("");
    try { await fn(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    setBusy("");
  }
  async function ai(task: string, p: string) {
    const r = await fetch("/api/ai", { method: "POST", headers: { "x-app-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ task, prompt: p }) });
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Request failed (${r.status})`);
    return r;
  }
  async function save(blob: Blob, p: string, parent?: string) {
    const art: Art = { id: crypto.randomUUID(), title: p.slice(0, 40) || "Imported artwork", prompt: p, created: Date.now(), blob, parent };
    await db("readwrite", s => s.put(art)); await load(); setSel(art);
  }
  async function exportJpg() {
    if (!sel) return;
    const img = await createImageBitmap(sel.blob), c = plan(img.width, img.height);
    if (!c) throw new Error(`Source is ${img.width} × ${img.height}. Export needs at least ${SPEC.w} × ${SPEC.h}; ARTFORGE does not upscale.`);
    if ((c.w !== img.width || c.h !== img.height) && !confirm(`Center-crop to ${c.w} × ${c.h}, then downscale to ${SPEC.w} × ${SPEC.h}?`)) return;
    const cv = Object.assign(document.createElement("canvas"), { width: SPEC.w, height: SPEC.h });
    cv.getContext("2d")!.drawImage(img, c.x, c.y, c.w, c.h, 0, 0, SPEC.w, SPEC.h);
    const jpg = await new Promise<Blob | null>(r => cv.toBlob(r, "image/jpeg", 0.95));
    if (!jpg) throw new Error("This browser could not encode the image.");
    const out = new Blob([setDpi(new Uint8Array(await jpg.arrayBuffer()))], { type: "image/jpeg" });
    await save(out, sel.prompt, sel.id);
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(out), download: "artforge.jpg" }); a.click();
  }

  return <main>
    <header><h1>ARTFORGE</h1><span>{SPEC.w} × {SPEC.h} px, {SPEC.dpi} DPI, sRGB JPG, borderless</span>
      <input type="password" placeholder="App password" aria-label="App password" value={key} onChange={e => setKey(e.target.value)} /></header>
    <p className="warn">This ratio (403:609) differs from Displate's 1:1.4. Generated images are 1360 × 1904 drafts, too small for print export.</p>
    <section>
      <select aria-label="Theme" onChange={e => setPrompt(e.target.value)} defaultValue=""><option value="" disabled>Start from a theme</option>{THEMES.map(t => <option key={t}>{t}</option>)}</select>
      <textarea aria-label="Prompt" rows={6} placeholder="Describe your artwork" value={prompt} onChange={e => setPrompt(e.target.value)} />
      <button disabled={!!busy || !prompt} onClick={() => run("Brainstorming", async () => setIdeas(((await (await ai("ideas", prompt)).json()).text as string).split("\n").filter(Boolean)))}>Brainstorm</button>
      <button disabled={!!busy || !prompt} onClick={() => run("Generating", async () => save(await (await ai("image", prompt)).blob(), prompt, sel?.prompt === prompt ? sel.id : undefined))}>Generate artwork</button>
      <button disabled={!prompt} onClick={() => run("Copying", async () => { await navigator.clipboard.writeText(prompt); setMsg("Prompt copied."); })}>Copy prompt</button>
      <label className="file">Import artwork<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) run("Importing", () => save(f, "")); e.target.value = ""; }} /></label>
      <p role="status">{busy && `${busy}…`} {msg}</p>
      {ideas.map((i, n) => <button className="idea" key={n} onClick={() => setPrompt(i)}>{i}</button>)}
    </section>
    <section className="view">{sel ? <>
      <img src={url} alt={sel.title} />
      <button disabled={!!busy} onClick={() => run("Exporting", exportJpg)}>Export JPG</button>
      <button onClick={() => { if (confirm("Delete this version?")) run("Deleting", async () => { await db("readwrite", s => s.delete(sel.id)); setSel(undefined); await load(); }); }}>Delete</button>
      <ul>{checks.map(c => <li key={c.name} className={c.status === "PHÙ HỢP" ? "ok" : c.status === "CHƯA PHÙ HỢP" ? "bad" : "warn"}><b>{c.status}</b> {c.name}: {c.detail}</li>)}</ul>
    </> : <p>Generate or import an artwork to inspect it.</p>}</section>
    <nav aria-label="Library">{list.map(a => <button key={a.id} aria-pressed={a.id === sel?.id} onClick={() => setSel(a)}>{a.title}<small>{new Date(a.created).toLocaleString()}{a.parent && ", new version"}</small></button>)}</nav>
  </main>;
}
createRoot(document.getElementById("root")!).render(<App />);
