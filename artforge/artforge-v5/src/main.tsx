import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { SPEC, inspect, plan, setDpi, parseReport, level, WEIGHTS, type Check, type Report } from "./lib";
import "./style.css";

type Art = { id: string; title: string; prompt: string; created: number; blob: Blob; parent?: string; reports?: Report[]; hash?: string };
const ASK = `You are a strict art director and print reviewer. Image 1 is the artwork; image 2 shows its four corners enlarged. Score 0-100; average work is 50-65. Look for logos, watermarks, signatures, garbled or unwanted text, frames, anatomy errors, very dark composition, content near edges, known characters, trademarks, real people. Reply with JSON only: {"scores":{${Object.keys(WEIGHTS).map(k => `"${k}":{"s":0,"why":"","fix":""}`).join(",")}},"findings":["..."],"risk":"NO_OBVIOUS_RISK_DETECTED|POTENTIAL_RISK|MANUAL_REVIEW_REQUIRED"}. Keep each why and fix under 20 words.`;
function draw(img: ImageBitmap, w: number, h: number, parts: number[][]) {
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = cv.getContext("2d")!;
  for (const [sx, sy, sw, sh, x, y, dw, dh] of parts) g.drawImage(img, sx, sy, sw, sh, x, y, dw, dh);
  return cv;
}
async function dhash(b: Blob) {
  const i = await createImageBitmap(b), d = draw(i, 9, 8, [[0, 0, i.width, i.height, 0, 0, 9, 8]]).getContext("2d")!.getImageData(0, 0, 9, 8).data;
  let h = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) h += d[(y * 9 + x) * 4 + 1] > d[(y * 9 + x + 1) * 4 + 1] ? "1" : "0";
  return h;
}
const near = (a?: string, b?: string) => !!a && !!b && [...a].filter((c, i) => c !== b[i]).length <= 8;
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
  const [key, setKey] = useState(() => sessionStorage.getItem("k") ?? "");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState<string>();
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
    let live = true;
    Promise.all([sel.blob.arrayBuffer(), createImageBitmap(sel.blob)]).then(([b, i]) => { if (live) setChecks(inspect(new Uint8Array(b), { w: i.width, h: i.height })); }).catch(e => setMsg(String(e)));
    return () => { live = false; URL.revokeObjectURL(u); };
  }, [sel]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setMsg("");
    try { await fn(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    setBusy("");
  }
  async function ai(task: string, p: string, images?: string[]) {
    const r = await fetch("/api/ai", { method: "POST", headers: { "x-app-key": encodeURIComponent(key), "Content-Type": "application/json" }, body: JSON.stringify({ task, prompt: p, images }) });
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Request failed (${r.status})`);
    return r;
  }
  async function save(blob: Blob, p: string, parent?: string) {
    const hash = await dhash(blob).catch(() => { throw new Error("This file is not a readable image."); });
    const art: Art = { hash, id: crypto.randomUUID(), title: p.slice(0, 40) || "Imported artwork", prompt: p, created: Date.now(), blob, parent };
    await db("readwrite", s => s.put(art)); await load(); setSel(art);
  }
  async function exportJpg() {
    if (!sel) return;
    const img = await createImageBitmap(sel.blob), c = plan(img.width, img.height);
    if ((c.w !== img.width || c.h !== img.height) && !confirm(`Center-crop and resize down to ${c.outW} × ${c.outH}?`)) return;
    const jpg = await new Promise<Blob | null>(r => draw(img, c.outW, c.outH, [[c.x, c.y, c.w, c.h, 0, 0, c.outW, c.outH]]).toBlob(r, "image/jpeg", 0.95));
    if (!jpg) throw new Error("This browser could not encode the image.");
    const out = new Blob([setDpi(new Uint8Array(await jpg.arrayBuffer()))], { type: "image/jpeg" });
    const href = URL.createObjectURL(out);
    Object.assign(document.createElement("a"), { href, download: `artforge-${c.outW}x${c.outH}.jpg` }).click();
    setMsg(`Downloaded ${c.outW} × ${c.outH}, 300 DPI.${c.outW < SPEC.w ? " Source is smaller than 1450 × 2030, so its real size was kept." : ""}`);
  }
  async function evaluate() {
    if (!sel) return;
    const i = await createImageBitmap(sel.blob), w = i.width, h = i.height, q = Math.round(w / 4);
    const full = draw(i, 1024, Math.round((1024 * h) / w), [[0, 0, w, h, 0, 0, 1024, Math.round((1024 * h) / w)]]);
    const corners = draw(i, 1024, 1024, [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [x * (w - q), y * (h - q), q, q, x * 512, y * 512, 512, 512]));
    const { text } = await (await ai("evaluate", ASK, [full, corners].map(c => c.toDataURL("image/jpeg", 0.85)))).json();
    const art = { ...sel, reports: [...(sel.reports ?? []), parseReport(text)] };
    await db("readwrite", s => s.put(art)); await load(); setSel(art);
  }
  function improve(r: Report) {
    const fixes = Object.values(r.scores).sort((a, b) => a.s - b.s).slice(0, 3).map(v => v.fix).filter(Boolean);
    setPrompt(`${sel!.prompt}\nKeep the concept. Improve: ${fixes.join("; ")}`); setFrom(sel!.id);
    setMsg("Improvement prompt is ready. Review it, then press Generate artwork.");
  }
  const rep = sel?.reports?.at(-1), twins = list.filter(a => a.id !== sel?.id && a.id !== sel?.parent && near(a.hash, sel?.hash));
  const prev = list.find(a => a.id === sel?.parent);
  const stage = checks.some(c => c.name === "Master size" && c.detail.startsWith(`${SPEC.upW} ×`)) ? "Externally upscaled" : rep ? "Artistically reviewed" : "AI draft";

  return <main>
    <header><h1>ARTFORGE</h1><span>{SPEC.w} × {SPEC.h} px, {SPEC.dpi} DPI, JPG</span>
      <input type="password" placeholder="App password" aria-label="App password" value={key} onChange={e => { setKey(e.target.value); sessionStorage.setItem("k", e.target.value); }} /></header>
    <p className="note">Master 1450 × 2030 → external 3× → 4350 × 6090. Displate says manually enlarged images can be rejected or get an account blocked.</p>
    <section>
      <select aria-label="Theme" onChange={e => setPrompt(e.target.value)} defaultValue=""><option value="" disabled>Start from a theme</option>{THEMES.map(t => <option key={t}>{t}</option>)}</select>
      <textarea aria-label="Prompt" rows={6} placeholder="Describe your artwork" value={prompt} onChange={e => setPrompt(e.target.value)} />
      <button disabled={!!busy || !prompt} onClick={() => run("Brainstorming", async () => setIdeas(((await (await ai("ideas", prompt)).json()).text as string).split("\n").filter(Boolean)))}>Brainstorm</button>
      <button className="primary" disabled={!!busy || !prompt} onClick={() => run("Generating", async () => save(await (await ai("image", prompt)).blob(), prompt, from ?? (sel?.prompt === prompt ? sel.id : undefined)))}>Generate artwork</button>
      <button disabled={!prompt} onClick={() => run("Copying", async () => { await navigator.clipboard.writeText(prompt); setMsg("Prompt copied."); })}>Copy prompt</button>
      <label className="file">Import artwork<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) run("Importing", () => save(f, "")); e.target.value = ""; }} /></label>
      {(busy || msg) && <p role="status" className={busy ? "busy" : ""} onClick={() => setMsg("")}>{busy ? `${busy}…` : msg}</p>}
      {ideas.map((i, n) => <button className="idea" key={n} onClick={() => setPrompt(i)}>{i}</button>)}
    </section>
    <section className="view">{sel ? <>
      <span className="badge">{stage}</span><img src={url} alt={sel.title} />
      <button disabled={!!busy} className="primary" onClick={() => run("Exporting", exportJpg)}>Download JPG (300 DPI)</button>
      <button disabled={!!busy} onClick={() => run("Evaluating", evaluate)}>Evaluate artwork</button>
      {rep && <button onClick={() => improve(rep)}>Improve weakest</button>}
      <button disabled={!!busy} onClick={() => { if (confirm("Delete this version?")) run("Deleting", async () => { await db("readwrite", s => s.delete(sel.id)); setSel(undefined); await load(); }); }}>Delete</button>
      <ul>{checks.map(c => <li key={c.name} className={c.status === "PHÙ HỢP" ? "ok" : c.status === "CHƯA PHÙ HỢP" ? "bad" : "warn"}><b>{c.status}</b> {c.name}: {c.detail}</li>)}</ul>
      {twins.length > 0 && <p className="warn">CẦN KIỂM TRA: looks very similar to {twins.length} artwork(s) in your library.</p>}
      {rep ? <>
        <h2>{rep.overall}/100 {level(rep.overall)} <small>AI opinion, not a certification. {sel.reports!.length} report(s){prev?.reports?.length ? `; previous version ${prev.reports.at(-1)!.overall}` : ""}</small></h2>
        <div className="cards">{Object.entries(rep.scores).map(([k, v]) => <article key={k}><b>{k} · {v.s} {level(v.s)}</b><progress max={100} value={v.s} /><p>{v.why}</p>{v.s < 70 && <p className="warn">{v.fix}</p>}</article>)}</div>
        <p><b>Originality: {rep.risk}</b>. Detection can miss things; zoom in and check yourself.</p>
        <ul>{rep.findings.map((f, n) => <li key={n}>{f}</li>)}</ul>
      </> : <p>Artistic quality and originality: NOT ANALYZED.</p>}
    </> : <p>Generate or import an artwork to inspect it.</p>}</section>
    <nav aria-label="Library"><input placeholder="Search history" aria-label="Search history" value={query} onChange={e => setQuery(e.target.value)} />{list.filter(a => a.prompt.toLowerCase().includes(query.toLowerCase())).map(a => <button key={a.id} aria-pressed={a.id === sel?.id} onClick={() => { setSel(a); setFrom(undefined); }}>{a.title}<small>{new Date(a.created).toLocaleString()}{a.parent && ", new version"}</small></button>)}</nav>
  </main>;
}
createRoot(document.getElementById("root")!).render(<App />);
