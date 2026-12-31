import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { SPEC, inspect, readJpeg, plan, setDpi, parseReport, approval, advice, level, WEIGHTS, LAYERS, type Report, type Check } from "./lib";
import { localStore, backup, restore, custom, loadProvider } from "./extra";
import { TOPICS, brief, parseIdea, finalPrompt, risky, type Idea } from "./topics";
import { gemini, DEFAULTS } from "./gemini";
import "./style.css";

type Art = { id: string; title: string; prompt: string; created: number; blob: Blob; parent?: string; reports?: Report[]; meaning?: string; confirmed?: boolean; final?: boolean; deleted?: boolean; tags?: string };
const store = localStore<Art>();
const LABEL = { MASTER_READY: "Bản gốc", UPSCALED_FILE_IMPORTED: "File đã phóng", REVIEW_REQUIRED: "Cần xem lại", NOT_APPROVED: "Không đạt", READY_FOR_EXTERNAL_UPSCALING: "Sẵn sàng phóng to", UPLOAD_READY: "Sẵn sàng đăng", APPROVED_FOR_REVIEW: "Chờ xem" };
const statusOf = (a: Art) => approval(a.reports?.at(-1), !!a.final, !!a.confirmed);
const ASK = `Strict art director. Image 1 is the artwork, image 2 its corners enlarged. Score 0-100, average work is 50-65. Check logos, watermarks, signatures, garbled text, frames, anatomy, known characters. Reply JSON only: {"layers":{${LAYERS.map(k => `"${k}":{"v":"PASS|WARNING|FAIL","note":""}`)}},"scores":{${Object.keys(WEIGHTS).map(k => `"${k}":{"s":0,"why":"","fix":""}`)}},"findings":[],"risk":"NO_OBVIOUS_RISK_DETECTED|POTENTIAL_RISK|MANUAL_REVIEW_REQUIRED"}. why and fix under 15 words, in Vietnamese.`;
function draw(i: ImageBitmap, w: number, h: number, parts: number[][]) {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d")!;
  for (const [a, b, cw, ch, x, y, dw, dh] of parts) g.drawImage(i, a, b, cw, ch, x, y, dw, dh);
  return c;
}
const saveFile = (b: Blob, name: string) => Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: name }).click();
function Thumb({ blob, alt }: { blob: Blob; alt: string }) {
  const [u, setU] = useState("");
  useEffect(() => { const x = URL.createObjectURL(blob); setU(x); return () => URL.revokeObjectURL(x); }, [blob]);
  return <img src={u || undefined} alt={alt} loading="lazy" />;
}

function App() {
  const [tab, setTab] = useState("create");
  const [topic, setTopic] = useState(TOPICS[0]);
  const [withText, setText] = useState(false);
  const [own, setOwn] = useState("");
  const [ideas, setIdeas] = useState<(Idea & { topic: string; text: boolean })[]>(() => { try { return JSON.parse(localStorage.getItem("ideas9") ?? "[]"); } catch { return []; } });
  const [list, setList] = useState<Art[]>([]);
  const [sel, setSel] = useState<Art>();
  const [checks, setChecks] = useState<Check[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");
  const [trash, setTrash] = useState(false);
  const [key, setKey] = useState(() => sessionStorage.getItem("k") ?? "");
  const [prov, setProv] = useState(loadProvider);
  const [paid, setPaid] = useState(() => { try { return { key: "", ...DEFAULTS, ...JSON.parse(sessionStorage.getItem("paid") ?? "{}") }; } catch { return { key: "", ...DEFAULTS }; } });
  useEffect(() => { sessionStorage.setItem("paid", JSON.stringify(paid)); }, [paid]);
  const [pkey, setPkey] = useState("");

  const load = () => store.all().then(a => setList(a.sort((x, y) => y.created - x.created)));
  useEffect(() => { navigator.storage?.persist?.(); load().catch(e => setMsg(String(e))); }, []);
  useEffect(() => { localStorage.setItem("ideas9", JSON.stringify(ideas)); }, [ideas]);
  useEffect(() => { localStorage.setItem("provider", JSON.stringify(prov)); sessionStorage.setItem("k", key); }, [prov, key]);
  useEffect(() => { setChecks([]); let live = true; if (sel) sel.blob.arrayBuffer().then(async b => { const i = await createImageBitmap(sel.blob); if (live) setChecks(inspect(new Uint8Array(b), { w: i.width, h: i.height })); }); return () => { live = false; }; }, [sel]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setMsg("");
    try { await fn(); } catch (e) { setMsg((e as Error).message); }
    setBusy("");
  }
  async function ai(task: string, prompt: string, images?: string[]) {
    if (paid.key.trim()) return gemini(paid, task, prompt, images);
    const r = await fetch("/api/ai", { method: "POST", headers: { "x-app-key": encodeURIComponent(key), "Content-Type": "application/json" }, body: JSON.stringify({ task, prompt, images }), signal: AbortSignal.timeout(120000) });
    if (!r.ok) { const e: string = (await r.json().catch(() => null))?.error ?? `Lỗi ${r.status}`; throw new Error(/neurons/i.test(e) ? "Đã hết hạn mức miễn phí hôm nay. Có lại lúc 07:00 giờ Việt Nam, hoặc dán khoá trả phí trong Cài đặt. Ảnh đã tạo vẫn còn." : e); }
    return r;
  }
  async function add(blob: Blob, extra: Partial<Art>) {
    const i = await createImageBitmap(blob).catch(() => { throw new Error("File ảnh không đọc được."); });
    const art: Art = { id: crypto.randomUUID(), title: "Ảnh nhập", prompt: "", created: Date.now(), blob, final: i.width === SPEC.upW && i.height === SPEC.upH && blob.size <= SPEC.maxBytes && readJpeg(new Uint8Array(await blob.arrayBuffer()))?.dpi === SPEC.dpi, ...extra };
    await store.put(art); await load(); setSel(art);
  }
  const think = () => run("Đang brainstorm", async () => {
    const found: typeof ideas = [];
    for (let n = 1; n <= 4; n++) {
      setBusy(`Đang nghĩ ý tưởng ${n}/4`);
      const { text } = await (await ai("concepts", brief(topic, own.slice(0, 400), withText, [...list.slice(0, 8), ...found].map(x => x.title)))).json();
      found.push({ ...parseIdea(text), topic: topic.id, text: withText }); setIdeas([...found]);
    }
  });
  async function paint(i: (typeof ideas)[number]) {
    const bad = risky(`${i.title} ${i.scene} ${i.headline}`);
    if (bad.length) throw new Error(`Chưa vẽ: mô tả chứa tên có rủi ro bản quyền (${bad.join(", ")}). Hãy sửa rồi thử lại.`);
    const prompt = finalPrompt(TOPICS.find(t => t.id === i.topic) ?? topic, i, i.text);
    const blob = prov.on && !paid.key.trim() ? await custom(prov, pkey, prompt) : await (await ai("image", prompt)).blob();
    await add(blob, { title: i.title, prompt, meaning: i.vi, parent: list.find(a => a.title === i.title)?.id });
  }
  async function paintAll() {
    let done = 0, error = "";
    for (const [n, i] of ideas.entries()) {
      setBusy(`Đang vẽ ${n + 1}/${ideas.length}`);
      try { await paint(i); done++; } catch (e) { error = (e as Error).message; if (/hạn mức|password|environment|API key/i.test(error)) break; }
    }
    setMsg(`Xong ${done}/${ideas.length} ảnh. ${error}`);
  }
  async function update(a: Art) { await store.put(a); await load(); setSel(a); }
  async function download() {
    const i = await createImageBitmap(sel!.blob), c = plan(i.width, i.height);
    const jpg = await new Promise<Blob>(r => draw(i, c.outW, c.outH, [[c.x, c.y, c.w, c.h, 0, 0, c.outW, c.outH]]).toBlob(b => r(b!), "image/jpeg", 0.95));
    saveFile(new Blob([setDpi(new Uint8Array(await jpg.arrayBuffer()))], { type: "image/jpeg" }), `artforge-${c.outW}x${c.outH}.jpg`);
    setMsg(`Đã tải ${c.outW} × ${c.outH}, 300 DPI.`);
  }
  async function evaluate() {
    const i = await createImageBitmap(sel!.blob), w = i.width, h = i.height, q = Math.round(w / 4), H = Math.round((1024 * h) / w);
    const images = [draw(i, 1024, H, [[0, 0, w, h, 0, 0, 1024, H]]), draw(i, 1024, 1024, [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [x * (w - q), y * (h - q), q, q, x * 512, y * 512, 512, 512]))].map(c => c.toDataURL("image/jpeg", 0.85));
    const { text } = await (await ai("evaluate", ASK, images)).json();
    await update({ ...sel!, confirmed: false, reports: [...(sel!.reports ?? []), parseReport(text)] });
  }
  const rep = sel?.reports?.at(-1);
  const shown = list.filter(a => !!a.deleted === trash && `${a.title} ${a.tags ?? ""}`.toLowerCase().includes(query.toLowerCase()));

  return <div className="app">
    <header><h1>ARTFORGE</h1><nav>{[["create", "Sáng tạo"], ["library", `Thư viện (${list.filter(a => !a.deleted).length})`], ["settings", "Cài đặt"]].map(([id, n]) => <button key={id} aria-current={tab === id} onClick={() => setTab(id)}>{n}</button>)}</nav>
      {paid.key.trim() && <span className="badge">Đang dùng Gemini (trả phí)</span>}
      <input type="password" aria-label="App password" placeholder="Mật khẩu ứng dụng" value={key} onChange={e => setKey(e.target.value)} /></header>

    {tab === "create" && <main>
      <section><h2>1. Chọn một chủ đề</h2>
        {[...new Set(TOPICS.map(t => t.group))].map(g => <div key={g}><h3>{g}</h3><div className="chips">{TOPICS.filter(t => t.group === g).map(t => <button key={t.id} aria-pressed={t.id === topic.id} onClick={() => setTopic(t)}>{t.vi}</button>)}</div></div>)}
        <label className="switch"><input type="checkbox" checked={withText} onChange={e => setText(e.target.checked)} /> Có chữ trên tranh (khẩu hiệu tự viết)</label>
        <textarea rows={2} aria-label="Ý thêm" placeholder="Ý thêm của bạn (không bắt buộc, tiếng Việt cũng được)" value={own} onChange={e => setOwn(e.target.value)} />
        <button className="primary" disabled={!!busy} onClick={think}>2. Brainstorm 4 ý tưởng</button>
      </section>
      {ideas.length > 0 && <section><h2>3. Chọn ý tưởng để vẽ</h2>
        <div className="cards">{ideas.map((i, n) => <article key={n}><b>{i.title}</b><p>{i.vi}</p>
          {i.text && <input aria-label={`Khẩu hiệu ${n + 1}`} value={i.headline} onChange={e => setIdeas(ideas.map((x, k) => k === n ? { ...x, headline: e.target.value } : x))} />}
          <details><summary>Xem mô tả cảnh</summary><textarea rows={8} aria-label={`Cảnh ${n + 1}`} value={i.scene} onChange={e => setIdeas(ideas.map((x, k) => k === n ? { ...x, scene: e.target.value } : x))} /></details>
          <button disabled={!!busy} onClick={() => run("Đang vẽ", () => paint(i))}>Vẽ ảnh này</button></article>)}</div>
        <button className="primary" disabled={!!busy} onClick={() => run("Đang vẽ", paintAll)}>Vẽ cả {ideas.length} ảnh</button>
      </section>}
    </main>}

    {tab === "library" && <main>
      <div className="bar"><input placeholder="Tìm theo tên hoặc tag" aria-label="Tìm" value={query} onChange={e => setQuery(e.target.value)} /><label><input type="checkbox" checked={trash} onChange={e => setTrash(e.target.checked)} /> Thùng rác</label></div>
      <div className="grid">{shown.map(a => <button className="tile" key={a.id} onClick={() => setSel(a)}><Thumb blob={a.blob} alt={a.title} /><span>{a.title}<small>{LABEL[statusOf(a)]}</small></span></button>)}</div>
      {!shown.length && <p>Chưa có ảnh nào.</p>}
    </main>}

    {tab === "settings" && <main>
      <section><h2>Khoá trả phí Google Gemini</h2><p>Dán khoá vào đây thì brainstorm, vẽ và chấm điểm đều chạy bằng Gemini và tính tiền theo tài khoản Google của bạn. Xoá ô để quay lại Cloudflare.</p>
        <input type="password" placeholder="Dán API key" aria-label="Gemini key" value={paid.key} onChange={e => setPaid({ ...paid, key: e.target.value })} />
        <details><summary>Tên model (chỉ sửa khi báo lỗi 404)</summary><input aria-label="Text model" value={paid.textModel} onChange={e => setPaid({ ...paid, textModel: e.target.value })} /><input aria-label="Image model" value={paid.imageModel} onChange={e => setPaid({ ...paid, imageModel: e.target.value })} /></details>
        <button disabled={!!busy || !paid.key.trim()} onClick={() => run("Đang kiểm tra", async () => { await ai("ping", "ping"); setMsg("Khoá Gemini dùng được."); })}>Kiểm tra khoá</button>
        <small>Khoá chỉ lưu trong tab này, đóng tab là mất. Không dán khoá trên máy dùng chung.</small></section>
      <section><h2>Kết nối Cloudflare</h2><p>Khoá Cloudflare được đặt một lần trong biến môi trường của nơi deploy, không dán vào đây.</p>
        <button disabled={!!busy} onClick={() => run("Đang kiểm tra", async () => { await ai("ping", "ping"); setMsg("Kết nối Cloudflare tốt."); })}>Kiểm tra kết nối</button>
        <h3>Provider khác (tuỳ chọn, chỉ để vẽ ảnh)</h3><p>Chỉ nhận API kiểu OpenAI Images. Token Cloudflare không dùng được ở đây.</p>
        <label><input type="checkbox" checked={prov.on} onChange={e => setProv({ ...prov, on: e.target.checked })} /> Dùng provider này</label>
        <input placeholder="https://…/v1" aria-label="API endpoint" value={prov.url} onChange={e => setProv({ ...prov, url: e.target.value })} />
        <input placeholder="Model" aria-label="Model" value={prov.model} onChange={e => setProv({ ...prov, model: e.target.value })} />
        <input type="password" placeholder="API key" aria-label="API key" value={pkey} onChange={e => setPkey(e.target.value)} /></section>
      <section><h2>Sao lưu và nhập ảnh</h2>
        <button onClick={() => run("Đang sao lưu", async () => saveFile(await backup(list, statusOf), "artforge-backup.json"))}>Tải file sao lưu</button>
        <label className="file">Khôi phục từ file<input type="file" accept=".json" aria-label="Restore backup" onChange={e => { const f = e.target.files?.[0]; if (f) run("Đang khôi phục", async () => { const n = await restore(f, store); await load(); setMsg(`Đã khôi phục ${n} ảnh.`); }); e.target.value = ""; }} /></label>
        <label className="file">Nhập ảnh<input type="file" accept="image/*" aria-label="Import artwork" onChange={e => { const f = e.target.files?.[0]; if (f) run("Đang nhập", () => add(f, {})); e.target.value = ""; }} /></label></section>
    </main>}

    {sel && <div className="overlay" onClick={() => setSel(undefined)}><div className="panel" role="dialog" aria-label={sel.title} onClick={e => e.stopPropagation()}>
      <Thumb blob={sel.blob} alt={sel.title} />
      <div><button className="close" onClick={() => setSel(undefined)}>Đóng</button><h2>{sel.title}</h2><p><span className="badge">{LABEL[statusOf(sel)]}</span></p><p>{sel.meaning}</p>
        <button className="primary" disabled={!!busy} onClick={() => run("Đang xuất", download)}>Tải JPG 300 DPI</button>
        <button disabled={!!busy} onClick={() => run("Đang chấm điểm", evaluate)}>Chấm điểm</button>
        <button disabled={!!busy} onClick={() => run("Đang xử lý", async () => { if (!sel.deleted) { await store.put({ ...sel, deleted: true }); } else if (confirm("Xoá vĩnh viễn?")) await store.remove(sel.id); else return; setSel(undefined); await load(); })}>{sel.deleted ? "Xoá vĩnh viễn" : "Xoá"}</button>
        {sel.deleted && <button onClick={() => run("Khôi phục", () => update({ ...sel, deleted: false }))}>Khôi phục</button>}
        <input aria-label="Tags" placeholder="Tag" key={sel.id} defaultValue={sel.tags} onBlur={e => update({ ...sel, tags: e.target.value })} />
        {rep ? <><h3>{rep.overall}/100 {level(rep.overall)}</h3><p>{advice(rep)}</p><ul>{Object.entries(rep.scores).map(([k, v]) => <li key={k}><b>{k} {v.s}</b> {v.why}</li>)}{Object.entries(rep.layers ?? {}).map(([k, v]) => <li key={k} className={v.v}><b>{v.v}</b> {k}: {v.note}</li>)}</ul>
          <label><input type="checkbox" checked={!!sel.confirmed} onChange={e => update({ ...sel, confirmed: e.target.checked })} /> Tôi đã tự xem 4 góc, chữ, chi tiết và bản quyền</label></> : <p>Chưa chấm điểm.</p>}
        <details><summary>Kiểm tra trước khi đăng</summary><p>Tìm ảnh tương tự: <a href="https://lens.google.com" target="_blank" rel="noreferrer">Google Lens</a>, <a href="https://tineye.com" target="_blank" rel="noreferrer">TinEye</a>. Tra tên và tag: <a href="https://tmsearch.uspto.gov" target="_blank" rel="noreferrer">USPTO</a>, <a href="https://www.tmdn.org/tmview/" target="_blank" rel="noreferrer">TMview</a>.</p></details>
        <details><summary>Thông số file</summary><ul>{checks.map(c => <li key={c.name}><b>{c.status}</b> {c.name}: {c.detail}</li>)}</ul></details>
        <details><summary>Prompt</summary><p>{sel.prompt}</p></details>
        <p><small>AI chấm điểm không đảm bảo được Displate duyệt hay sạch bản quyền. Displate có thể từ chối ảnh phóng to thủ công.</small></p></div></div></div>}
    {(busy || msg) && <p role="status" onClick={() => setMsg("")}>{busy ? `${busy}…` : msg}</p>}
  </div>;
}
createRoot(document.getElementById("root")!).render(<App />);
