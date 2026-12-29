import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { SPEC, inspect, readJpeg, plan, setDpi, parseReport, approval, parseConcepts, extractModelText, novelty, pixelChecks, advice, FIELDS, type Concept, level, WEIGHTS, LAYERS, type Check, type Report } from "./lib";
import "./style.css";
import { localStore, backup, restore, custom, loadProvider, usage } from "./extra";

type Art = { id: string; title: string; prompt: string; created: number; blob: Blob; parent?: string; reports?: Report[]; hash?: string; type?: string; meaning?: string; confirmed?: boolean; final?: boolean; concept?: Concept; negative?: string; provider?: string; model?: string; tags?: string; deleted?: boolean };
const ASK = `You are a strict art director and print reviewer. Image 1 is the artwork; image 2 shows its four corners enlarged. Score 0-100; average work is 50-65. Look for logos, watermarks, signatures, garbled or unwanted text, frames, anatomy errors, very dark composition, content near edges, known characters, trademarks, real people. Also give a verdict PASS, WARNING or FAIL with a short note for each layer. Reply with JSON only: {"layers":{${LAYERS.map(k => `"${k}":{"v":"PASS|WARNING|FAIL","note":""}`).join(",")}},"scores":{${Object.keys(WEIGHTS).map(k => `"${k}":{"s":0,"why":"","fix":""}`).join(",")}},"findings":["..."],"risk":"NO_OBVIOUS_RISK_DETECTED|POTENTIAL_RISK|MANUAL_REVIEW_REQUIRED"}. Keep each why and fix under 20 words.`;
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

const store = localStore<Art>();
const CATS: Record<string, string[]> = Object.fromEntries(Object.entries({ "Surrealism": "Dreamscape,Impossible architecture,Animal metaphor", "Cinematic fantasy": "Quiet epic,Lost world,Creature companion", "Contemporary art": "Urban life,Flat graphic,Mixed media", "Abstract expressionism": "Gestural,Colour field", "Brutalist typography": "Concrete poster,Raw collage", "Dark romanticism": "Moonlit nature,Gothic garden", "Retro futurism": "Space age travel,Analog machines", "Neo-noir": "Rain city,Lone detective", "Mythological reinterpretation": "Modern folklore,Guardian beasts", "Psychological storytelling": "Memory,Solitude", "Premium illustrative art": "Gouache,Ink and wash,Woodblock", "Conceptual art": "Visual paradox,Social satire" }).map(([k, v]) => [k, v.split(",")]));

function App() {
  const [list, setList] = useState<Art[]>([]);
  const [sel, setSel] = useState<Art>();
  const [prompt, setPrompt] = useState("");
  const [ideas, setIdeas] = useState<string[]>([]);
  const [key, setKey] = useState(() => sessionStorage.getItem("k") ?? "");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("NON-TEXT");
  const [headline, setHeadline] = useState("");
  const [concepts, setConcepts] = useState<Concept[]>(() => { try { const v: unknown = JSON.parse(localStorage.getItem("concepts8") ?? "[]"); return Array.isArray(v) ? v.filter(x => x && typeof x === "object").map(x => Object.fromEntries(FIELDS.map(f => [f, typeof (x as Record<string, unknown>)[f] === "string" ? (x as Record<string, string>)[f] : ""]))).filter(x => x.title.trim() && x.prompt.trim().length >= 30) : []; } catch { return []; } });
  const [prov, setProv] = useState(loadProvider);
  const [pkey, setPkey] = useState("");
  useEffect(() => { localStorage.setItem("concepts8", JSON.stringify(concepts)); }, [concepts]);
  useEffect(() => { localStorage.setItem("provider", JSON.stringify(prov)); }, [prov]);
  const [cat, setCat] = useState("");
  const [subcat, setSubcat] = useState("");
  const [second, setSecond] = useState("");
  const [filter, setFilter] = useState("");
  const [from, setFrom] = useState<string>();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [checks, setChecks] = useState<Check[]>([]);
  const [url, setUrl] = useState("");

  const load = () => store.all().then(a => setList(a.sort((x, y) => y.created - x.created)));
  useEffect(() => { navigator.storage?.persist?.(); load().catch(e => setMsg(String(e))); }, []);
  useEffect(() => {
    setChecks([]);
    if (!sel) return;
    const u = URL.createObjectURL(sel.blob); setUrl(u);
    let live = true;
    Promise.all([sel.blob.arrayBuffer(), createImageBitmap(sel.blob)]).then(([b, i]) => { const cv = draw(i, 256, 358, [[0, 0, i.width, i.height, 0, 0, 256, 358]]).getContext("2d")!.getImageData(0, 0, 256, 358).data;
      if (live) setChecks([...inspect(new Uint8Array(b), { w: i.width, h: i.height }), ...pixelChecks(Array.from({ length: cv.length / 4 }, (_, n) => (cv[n * 4] + cv[n * 4 + 1] + cv[n * 4 + 2]) / 3), 256)]); }).catch(e => setMsg(String(e)));
    return () => { live = false; URL.revokeObjectURL(u); };
  }, [sel]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setMsg("");
    try { await fn(); } catch (e) { localStorage.setItem("fails", String(Number(localStorage.getItem("fails") ?? 0) + 1)); setMsg(e instanceof Error ? e.message : String(e)); }
    setBusy("");
  }
  async function ai(task: string, p: string, images?: string[]) {
    const r = await fetch("/api/ai", { method: "POST", headers: { "x-app-key": encodeURIComponent(key), "Content-Type": "application/json" }, body: JSON.stringify({ task, prompt: p, images }), signal: AbortSignal.timeout(120000) });
    if (!r.ok) {
      const error: string = (await r.json().catch(() => null))?.error ?? `Request failed (${r.status})`;
      throw new Error(/neurons/i.test(error) ? "Đã hết 10.000 Neurons miễn phí hôm nay. Có lại lúc 07:00 (giờ Việt Nam). Ảnh đã tạo vẫn được giữ." : error);
    }
    if (task !== "ping") usage(1);
    return r;
  }
  async function save(blob: Blob, p: string, parent?: string, extra: Partial<Art> = {}) {
    const hash = await dhash(blob).catch(() => { throw new Error("This file is not a readable image."); });
    const size = await createImageBitmap(blob);
    const art: Art = { final: size.width === SPEC.upW && size.height === SPEC.upH && blob.size <= SPEC.maxBytes && readJpeg(new Uint8Array(await blob.arrayBuffer()))?.dpi === SPEC.dpi, hash, id: crypto.randomUUID(), title: p.slice(0, 40) || "Imported artwork", prompt: p, created: Date.now(), blob, parent, ...extra };
    await store.put(art); await load(); setSel(art);
  }
  const textRule = (extra: Partial<Art> = {}) => {
    if (type !== "TEXT") return " STRICT NON-TEXT ARTWORK: absolutely no words, letters, numbers, typography, captions, signatures or pseudo-text anywhere.";
    const h = String(extra.concept?.headline || headline || "").trim();
    const sub = String(extra.concept?.secondaryText || second || "").trim();
    if (!h) throw new Error("TEXT concept chưa có headline. Hãy brainstorm lại hoặc nhập headline.");
    return ` TEXT ARTWORK: render the exact headline "${h}" with correct spelling, once only. ${sub ? `Render the exact secondary line "${sub}" once only. ` : "No secondary line. "}Typography is an intentional designed element integrated into the composition, with clear hierarchy, deliberate type character, excellent kerning, optical alignment, strong legibility and generous safe margins. No other readable text.`;
  };
  async function make(p: string, extra: Partial<Art> = {}, parent?: string) {
    const full = p.slice(0, 2600) + textRule(extra) + (extra.negative ? ` Avoid: ${extra.negative.slice(0, 500)}.` : "");
    await save(prov.on ? await custom(prov, pkey, full) : await (await ai("image", full)).blob(), p, parent, { type, provider: prov.on ? prov.url : "Cloudflare", model: prov.on ? prov.model : "flux-2-klein-4b", ...extra }).catch(e => { throw e; });
    setFrom(undefined);
  }
  async function brief() {
    if (!prompt.trim()) throw new Error("Hãy nhập chủ đề hoặc ý tưởng gốc trước khi brainstorm.");
    const context = {
      seed: prompt.trim(), category: cat || "AI-selected category", subcategory: subcat || "AI-selected subcategory",
      artworkMode: type, exactHeadline: type === "TEXT" ? headline.trim() : "",
      exactSecondaryText: type === "TEXT" ? second.trim() : "",
      existingTitles: concepts.map(c => c.title).filter(Boolean).slice(0, 12),
      existingLibraryMotifs: list.filter(a => !a.deleted).slice(0, 8).map(a => String(a.title || a.prompt).slice(0, 90))
    };
    setBusy("Đang phát triển 4 concept đồng bộ…");
    const response = await (await ai("concepts", JSON.stringify(context))).json() as { text?: unknown; error?: string };
    const found = parseConcepts(response?.text, 4);
    // Do not replace the previous successful set unless all four concepts validate.
    setConcepts(found);
    setIdeas([]);
    setMsg("Đã hoàn thành 4 concept. Mỗi concept có chủ đề, thông điệp, bố cục, bảng màu, typography và prompt hình ảnh đồng bộ.");
  }
  const again = (c: Concept) => make(c.prompt, { title: c.title, meaning: c.meaning, concept: c, negative: c.negative }, list.find(a => a.prompt === c.prompt)?.id);
  async function batch() {
    let done = 0; const errors: string[] = [];
    for (const c of concepts) {
      setBusy(`Ảnh ${done + errors.length + 1}/${concepts.length}`);
      try { await again(c); done++; }
      catch (e) { errors.push((e as Error).message); if (/Neurons|password|environment|invalid API key/i.test(errors.at(-1)!)) break; }
    }
    setMsg(`Xong ${done}/${concepts.length}. ${errors[0] ?? ""}`);
  }
  async function confirmChecked(v: boolean) {
    const art = { ...sel!, confirmed: v };
    await store.put(art); await load(); setSel(art);
  }
  const statusOf = (a: Art) => approval(a.reports?.at(-1), !!a.final, !!a.confirmed);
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
    const art = { ...sel, confirmed: false, reports: [...(sel.reports ?? []), parseReport(text)] };
    await store.put(art); await load(); setSel(art);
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
    <p className="note">{(() => { const a = list.filter(x => !x.deleted), ok = a.filter(x => /READY/.test(statusOf(x)) && x.reports?.length).length; return `Artworks ${a.length} · Approved ${ok} · Rejected ${a.filter(x => statusOf(x) === "NOT_APPROVED").length} · Success rate ${a.length ? Math.round(100 * ok / a.length) : 0}% · Failed actions ${localStorage.getItem("fails") ?? 0} · Stored images ${(list.reduce((n, x) => n + x.blob.size, 0) / 1048576).toFixed(1)} MB`; })()}</p>
    <section>
      <select aria-label="Theme" onChange={e => setPrompt(e.target.value)} defaultValue=""><option value="" disabled>Start from a theme</option>{THEMES.map(t => <option key={t}>{t}</option>)}</select>
      <select aria-label="Artwork type" value={type} onChange={e => setType(e.target.value)}><option value="NON-TEXT">NON-TEXT ARTWORK</option><option value="TEXT">TEXT ARTWORK</option></select>
      <select aria-label="Category" value={cat} onChange={e => { setCat(e.target.value); setSubcat(""); }}><option value="">Main category</option>{Object.keys(CATS).map(c => <option key={c}>{c}</option>)}</select>
      {cat && <select aria-label="Subcategory" value={subcat} onChange={e => setSubcat(e.target.value)}><option value="">Subcategory</option>{CATS[cat].map(c => <option key={c}>{c}</option>)}</select>}
      {type === "TEXT" && <input className="wide" aria-label="Secondary text" placeholder="Dòng chữ phụ (tuỳ chọn)" value={second} onChange={e => setSecond(e.target.value)} />}
      {type === "TEXT" && <input className="wide" aria-label="Headline" placeholder="Khẩu hiệu chính xác" maxLength={40} value={headline} onChange={e => setHeadline(e.target.value)} />}
      <textarea aria-label="Prompt" rows={6} placeholder="Describe your artwork" value={prompt} onChange={e => setPrompt(e.target.value)} />
      <button disabled={!!busy || !prompt} onClick={() => run("Brainstorming", async () => setIdeas(((await (await ai("ideas", prompt)).json()).text as string).split("\n").filter(Boolean)))}>Brainstorm</button>
      <button className="primary" disabled={!!busy || !prompt} onClick={() => run("Generating", () => make(prompt, {}, from ?? (sel?.prompt === prompt ? sel.id : undefined)))}>Generate artwork</button>
      <button disabled={!!busy || !prompt} onClick={() => run("Đang lập concept", brief)}>4 concepts</button>
      {concepts.filter(c => c && typeof c === "object").map((c, n) => <details key={n}><summary>{n + 1}. {c.title} (novelty {novelty(c.prompt, [...list.map(a => a.prompt), ...concepts.filter((_, i) => i !== n).map(x => x.prompt)])})</summary>{FIELDS.filter(f => f !== "prompt").map(f => <p key={f}><b>{f}:</b> {c[f]}</p>)}<textarea rows={5} aria-label={`Prompt ${n + 1}`} value={c.prompt} onChange={e => setConcepts(concepts.map((x, i) => i === n ? { ...x, prompt: e.target.value } : x))} /><button disabled={!!busy} onClick={() => run("Generating", () => again(c))}>Tạo riêng ảnh này</button></details>)}
      {concepts.length > 0 && <button className="primary" disabled={!!busy} onClick={() => run("Batch", batch)}>Tạo cả {concepts.length} ảnh</button>}
      <button disabled={!prompt} onClick={() => run("Copying", async () => { await navigator.clipboard.writeText(prompt); setMsg("Prompt copied."); })}>Copy prompt</button>
      <label className="file">Import artwork<input type="file" aria-label="Import artwork" accept="image/jpeg,image/png,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) run("Importing", () => save(f, "")); e.target.value = ""; }} /></label>
      {(busy || msg) && <p role="status" className={busy ? "busy" : ""} onClick={() => setMsg("")}>{busy ? `${busy}…` : msg}</p>}
      <details><summary>Providers và Backup</summary>
        <label><input type="checkbox" checked={prov.on} onChange={e => setProv({ ...prov, on: e.target.checked })} /> Tạo ảnh bằng provider riêng (mặc định: Cloudflare)</label>
        <input className="wide" placeholder="https://…/v1" aria-label="API endpoint" value={prov.url} onChange={e => setProv({ ...prov, url: e.target.value })} />
        <input className="wide" placeholder="Model" aria-label="Model" value={prov.model} onChange={e => setProv({ ...prov, model: e.target.value })} />
        <input className="wide" type="password" placeholder="API key (chỉ giữ trong bộ nhớ, mất khi tải lại)" aria-label="API key" value={pkey} onChange={e => setPkey(e.target.value)} />
        <button disabled={!!busy} onClick={() => run("Đang kiểm tra", async () => { if (prov.on) await custom(prov, pkey); else await ai("ping", "ping"); setMsg("Kết nối thành công."); })}>Kiểm tra kết nối</button>
        <small>Hôm nay (UTC): {usage()} lượt Cloudflare từ trình duyệt này. Số Neurons còn lại xem ở dashboard Cloudflare.</small>
        <button disabled={!!busy} onClick={() => run("Đang sao lưu", async () => { const href = URL.createObjectURL(await backup(list, statusOf)); Object.assign(document.createElement("a"), { href, download: "artforge-backup.json" }).click(); })}>Backup thư viện</button>
        <label className="file">Restore<input type="file" accept=".json" aria-label="Restore backup" onChange={e => { const f = e.target.files?.[0]; if (f) run("Đang khôi phục", async () => { const n = await restore(f, store); await load(); setMsg(`Đã khôi phục ${n} ảnh.`); }); e.target.value = ""; }} /></label>
      </details>
      {ideas.map((i, n) => <button className="idea" key={n} onClick={() => setPrompt(i)}>{i}</button>)}
    </section>
    <section className="view">{sel ? <>
      <span className="badge">{statusOf(sel)}</span> <small>{stage}{sel.meaning && `: ${sel.meaning}`}</small><img src={url} alt={sel.title} />
      <button disabled={!!busy} className="primary" onClick={() => run("Exporting", exportJpg)}>Download JPG (300 DPI)</button>
      <button disabled={!!busy} onClick={() => run("Evaluating", evaluate)}>Evaluate artwork</button>
      {rep && <button onClick={() => improve(rep)}>Improve weakest</button>}
      <button disabled={!!busy} onClick={() => { if (confirm("Delete this version?")) run("Deleting", async () => { await (sel.deleted ? store.remove(sel.id) : store.put({ ...sel, deleted: true })); setSel(undefined); await load(); }); }}>{sel.deleted ? "Xoá vĩnh viễn" : "Delete"}</button>
      {sel.deleted && <button onClick={() => run("Khôi phục", async () => { await store.put({ ...sel, deleted: false }); setSel(undefined); await load(); })}>Khôi phục</button>}
      <input className="wide" aria-label="Tags" placeholder="Tags / bộ sưu tập" defaultValue={sel.tags} key={sel.id} onBlur={async e => { const art = { ...sel, tags: e.target.value }; await store.put(art); await load(); setSel(art); }} />
      {sel.concept && <details><summary>Concept, novelty {novelty(sel.prompt, list.filter(a => a.id !== sel.id && a.id !== sel.parent).map(a => a.prompt))}/100</summary>{FIELDS.map(f => <p key={f}><b>{f}:</b> {sel.concept![f]}</p>)}</details>}
      <p><small>Tìm ảnh tương tự (tải ảnh lên thủ công): <a href="https://lens.google.com" target="_blank" rel="noreferrer">Google Lens</a>, <a href="https://tineye.com" target="_blank" rel="noreferrer">TinEye</a></small></p>
      <ul>{checks.map(c => <li key={c.name} className={c.status === "PHÙ HỢP" ? "ok" : c.status === "CHƯA PHÙ HỢP" ? "bad" : "warn"}><b>{c.status}</b> {c.name}: {c.detail}</li>)}</ul>
      {rep && <label><input type="checkbox" checked={!!sel.confirmed} onChange={e => confirmChecked(e.target.checked)} /> Tôi đã tự kiểm tra 4 góc, chữ, chi tiết, bản quyền và hồ sơ màu sRGB</label>}
      {twins.length > 0 && <p className="warn">CẦN KIỂM TRA: looks very similar to {twins.length} artwork(s) in your library.</p>}
      {rep ? <>
        <h2>{rep.overall}/100 {level(rep.overall)} <small>AI opinion, not a certification. {sel.reports!.length} report(s){prev?.reports?.length ? `; previous version ${prev.reports.at(-1)!.overall}` : ""}</small></h2>
        <p className="warn">{advice(rep)}</p>
        <div className="cards">{Object.entries(rep.scores).map(([k, v]) => <article key={k}><b>{k} · {v.s} {level(v.s)}</b><progress max={100} value={v.s} /><p>{v.why}</p>{v.s < 70 && <p className="warn">{v.fix}</p>}</article>)}</div>
        <p><b>Originality: {rep.risk}</b>. Detection can miss things; zoom in and check yourself.</p>
        <ul>{Object.entries(rep.layers ?? {}).map(([k, v]) => <li key={k} className={v.v === "PASS" ? "ok" : v.v === "FAIL" ? "bad" : "warn"}><b>{v.v}</b> {k}: {v.note}</li>)}
          <li className={sel.final ? "ok" : "warn"}><b>{sel.final ? "PASS" : "WARNING"}</b> print readiness: needs a 4350 × 6090, 300 DPI JPG under 30 MB</li></ul>
        <ul>{rep.findings.map((f, n) => <li key={n}>{f}</li>)}</ul>
      </> : <p>Artistic quality and originality: NOT ANALYZED.</p>}
    </> : <p>Generate or import an artwork to inspect it.</p>}</section>
    <nav aria-label="Library"><input placeholder="Search history" aria-label="Search history" value={query} onChange={e => setQuery(e.target.value)} /><select aria-label="Status filter" value={filter} onChange={e => setFilter(e.target.value)}><option value="">Tất cả trạng thái</option>{["TRASH","MASTER_READY","UPSCALED_FILE_IMPORTED","REVIEW_REQUIRED","NOT_APPROVED","READY_FOR_EXTERNAL_UPSCALING","UPLOAD_READY"].map(s => <option key={s}>{s}</option>)}</select>{list.filter(a => (filter === "TRASH" ? a.deleted : !a.deleted && (!filter || statusOf(a) === filter)) && `${a.prompt} ${a.title} ${a.tags ?? ""}`.toLowerCase().includes(query.toLowerCase())).map(a => <button key={a.id} aria-pressed={a.id === sel?.id} onClick={() => { setSel(a); setFrom(undefined); }}>{a.title}<small>{new Date(a.created).toLocaleString()}{a.parent && ", new version"}</small></button>)}</nav>
  </main>;
}
createRoot(document.getElementById("root")!).render(<App />);
