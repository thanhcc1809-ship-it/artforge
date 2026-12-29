export const SPEC = { w: 1450, h: 2030, upW: 4350, upH: 6090, dpi: 300, maxBytes: 30 * 1024 * 1024 };
export type Status = "PHÙ HỢP" | "CHƯA PHÙ HỢP" | "CẦN KIỂM TRA";
export type Check = { name: string; status: Status; detail: string };

/** Reads dimensions, DPI and channel count from JPEG bytes. */
export function readJpeg(b: Uint8Array) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let w = 0, h = 0, channels = 0, dpi = 0, icc = false;
  for (let i = 2; i + 4 < b.length && b[i] === 0xff; ) {
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (m === 0xe0 && b[i + 4] === 0x4a && b[i + 11] === 1) dpi = (b[i + 12] << 8) | b[i + 13];
    if (m === 0xe2) icc = true;
    if (m >= 0xc0 && m <= 0xc3) { h = (b[i + 5] << 8) | b[i + 6]; w = (b[i + 7] << 8) | b[i + 8]; channels = b[i + 9]; }
    if (m === 0xda) break;
    i += 2 + len;
  }
  return { w, h, channels, dpi, icc };
}

export function setDpi(src: Uint8Array, dpi = SPEC.dpi) {
  const b = src.slice();
  if (!(b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a)) throw new Error("No JFIF header");
  b.set([1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255], 13);
  return b;
}

/** Output size: keeps 4350 × 6090 imports, otherwise the 1450 × 2030 master; never upscales. */
export function plan(w: number, h: number) {
  if (w === SPEC.upW && h === SPEC.upH) return { x: 0, y: 0, w, h, outW: w, outH: h };
  if (w < SPEC.w || h < SPEC.h) return { x: 0, y: 0, w, h, outW: w, outH: h };
  const cw = Math.min(w, Math.round((h * 5) / 7)), ch = Math.min(h, Math.round((cw * 7) / 5));
  return { x: Math.floor((w - cw) / 2), y: Math.floor((h - ch) / 2), w: cw, h: ch, outW: SPEC.w, outH: SPEC.h };
}

export function inspect(bytes: Uint8Array, shown?: { w: number; h: number }): Check[] {
  const m = readJpeg(bytes), d = shown ?? m;
  const c = (name: string, ok: boolean, detail: string, bad: Status = "CHƯA PHÙ HỢP"): Check => ({ name, status: ok ? "PHÙ HỢP" : bad, detail });
  const out: Check[] = [];
  if (d) out.push(c("Master size", (d.w === SPEC.w && d.h === SPEC.h) || (d.w === SPEC.upW && d.h === SPEC.upH), `${d.w} × ${d.h} px; 3× would be ${d.w * 3} × ${d.h * 3}`, "CẦN KIỂM TRA"),
    c("Displate minimum", d.w >= 2900 && d.h >= 4060, "2900 × 4060 px needed for print", "CẦN KIỂM TRA"));
  if (!m) return [...out, c("Format", false, "Not a JPG yet; download converts it")];
  return [...out, c("DPI", m.dpi === SPEC.dpi, m.dpi ? `${m.dpi} DPI` : "No DPI metadata; download adds 300"),
    c("Color mode", m.channels === 3, `${m.channels} channels`), c("File size", bytes.length <= SPEC.maxBytes, `${(bytes.length / 1048576).toFixed(2)} MB`),
    c("Color profile", false, m.icc ? "Embedded; confirm it is sRGB" : "No ICC profile embedded", "CẦN KIỂM TRA")];
}

export const WEIGHTS: Record<string, number> = { color: 10, storytelling: 15, depth: 10, detail: 10, composition: 15, lighting: 10, uniqueness: 15, masterpiece: 10, commercial: 5 };
export type Report = { at: number; overall: number; scores: Record<string, { s: number; why: string; fix: string }>; findings: string[]; risk: string; layers?: Record<string, Layer> };
export type Layer = { v: "PASS" | "WARNING" | "FAIL"; note: string };
export const LAYERS = ["trademark", "character", "logo_watermark", "text", "similarity", "composition", "concept", "artifacts"];
export const level = (n: number) => (n >= 85 ? "EXCELLENT" : n >= 70 ? "HIGH" : n >= 50 ? "MEDIUM" : "LOW");

/** Parses the model reply; throws rather than inventing missing scores. */
export function parseReport(input: unknown): Report {
  const raw = parseJsonPayload(input);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("AI returned an invalid evaluation report.");
  const j = raw as Record<string, any>;
  let overall = 0;
  const scores: Report["scores"] = {};
  for (const [k, w] of Object.entries(WEIGHTS)) {
    const v = j.scores?.[k], s = Number(v?.s);
    if (!Number.isFinite(s) || s < 0 || s > 100) throw new Error(`Model returned no valid "${k}" score. Try again.`);
    scores[k] = { s, why: String(v.why ?? ""), fix: String(v.fix ?? "") };
    overall += (s * w) / 100;
  }
  const risk = ["NO_OBVIOUS_RISK_DETECTED", "POTENTIAL_RISK"].includes(j.risk) ? j.risk : "MANUAL_REVIEW_REQUIRED";
  const layers: Record<string, Layer> = {};
  for (const k of LAYERS) { const x = j.layers?.[k]; layers[k] = ["PASS", "WARNING", "FAIL"].includes(x?.v) ? { v: x.v, note: String(x.note ?? "") } : { v: "WARNING", note: "Not assessed by the model" }; }
  return { layers, at: Date.now(), overall: Math.round(overall), scores, findings: (Array.isArray(j.findings) ? j.findings : []).map(String), risk };
}

export type Status2 = "MASTER_READY" | "UPSCALED_FILE_IMPORTED" | "REVIEW_REQUIRED" | "NOT_APPROVED" | "READY_FOR_EXTERNAL_UPSCALING" | "UPLOAD_READY";
/** Strict gate: a high average never overrides a weak category, a risk or a finding. */
export function approval(r: Report | undefined, final: boolean, confirmed: boolean): Status2 {
  if (!r) return final ? "UPSCALED_FILE_IMPORTED" : "MASTER_READY";
  const l = Object.values(r.layers ?? {});
  if (r.risk === "POTENTIAL_RISK" || r.overall < 85 || Object.values(r.scores).some(v => v.s < 70) || l.some(x => x.v === "FAIL")) return "NOT_APPROVED";
  if (!confirmed) return "REVIEW_REQUIRED";
  return final ? "UPLOAD_READY" : "READY_FOR_EXTERNAL_UPSCALING";
}
export const FIELDS = ["category","subcategory","title","subject","narrative","meaning","symbolism","storytelling","composition","palette","lighting","medium","texture","layers","audience","positioning","originality","headline","secondaryText","typography","textTreatment","visualHierarchy","focalPoint","detailControl","uniquenessHook","prompt","negative"];
export type Concept = Record<string, string>;

export function extractModelText(value: unknown, depth = 0): string {
  if (depth > 6) throw new Error("AI response is nested too deeply. Try again.");
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      try { const found = extractModelText(item, depth + 1); if (found.trim()) return found; } catch { /* try next item */ }
    }
  }
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const key of ["text", "response", "content", "output", "message"]) {
      if (o[key] !== undefined) {
        try { const found = extractModelText(o[key], depth + 1); if (found.trim()) return found; } catch { /* try next field */ }
      }
    }
    if (Array.isArray(o.choices)) return extractModelText(o.choices, depth + 1);
  }
  if (value && typeof value === "object") return JSON.stringify(value);
  throw new Error("AI returned an unsupported response type. Expected text or structured JSON.");
}

/** Accepts plain JSON, fenced JSON, a parsed object, or common provider response envelopes. */
function parseJsonPayload(input: unknown): unknown {
  if (input && typeof input === "object") {
    const o = input as Record<string, unknown>;
    if (Array.isArray(input)) return input;
    if (o.concepts !== undefined || o.title !== undefined) return input;
    return JSON.parse(extractModelText(input));
  }
  if (typeof input !== "string") throw new Error("AI concept response was not text or JSON.");
  const cleaned = input.trim().replace(/^```(?:json)?\\s*/i, "").replace(/\\s*```$/, "");
  try { return JSON.parse(cleaned); } catch {
    const startArray = cleaned.indexOf("[");
    const startObject = cleaned.indexOf("{");
    const start = startArray < 0 ? startObject : startObject < 0 ? startArray : Math.min(startArray, startObject);
    const end = Math.max(cleaned.lastIndexOf("]"), cleaned.lastIndexOf("}"));
    if (start < 0 || end <= start) throw new Error("AI did not return valid JSON. Please brainstorm again.");
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

export function parseConcept(input: unknown): Concept {
  const raw = parseJsonPayload(input);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("AI returned an invalid concept object.");
  const j = raw as Record<string, unknown>;
  const c: Concept = Object.fromEntries(FIELDS.map(f => [f, typeof j[f] === "string" ? j[f] : j[f] == null ? "" : JSON.stringify(j[f])]));
  if (!c.title.trim() || c.prompt.trim().length < 30) throw new Error("AI returned an incomplete concept (missing title or detailed image prompt). Please brainstorm again.");
  return c;
}

export function parseConcepts(input: unknown, expected = 4): Concept[] {
  let raw = parseJsonPayload(input);
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    raw = o.concepts ?? o.items ?? o.results ?? o.data ?? raw;
  }
  if (!Array.isArray(raw)) {
    // Gracefully accept a single concept only when explicitly requested.
    if (expected === 1) return [parseConcept(raw)];
    throw new Error("AI did not return a list of concepts. Please try again.");
  }
  const parsed = raw.map(parseConcept);
  if (parsed.length !== expected) throw new Error(`AI returned ${parsed.length} concepts; ${expected} are required. Please brainstorm again.`);
  const titles = new Set<string>();
  for (const c of parsed) {
    const key = c.title.trim().toLowerCase();
    if (titles.has(key)) throw new Error("AI returned duplicate concept titles. Please brainstorm again.");
    titles.add(key);
  }
  return parsed;
}
/** Wording novelty (0-100) against earlier prompts. Not a copyright check. */
export function novelty(p: string, others: string[]) {
  const words = (t: string) => new Set(t.toLowerCase().match(/[a-z]{4,}/g) ?? []), a = words(p);
  return Math.round(100 - 100 * Math.max(0, ...others.map(o => { const b = words(o), n = [...a].filter(w => b.has(w)).length; return n / (a.size + b.size - n || 1); })));
}
export function pixelChecks(g: ArrayLike<number>, w: number): Check[] {
  let sum = 0, lap = 0, n = 0;
  for (let i = 0; i < g.length; i++) { sum += g[i]; const x = i % w; if (x && x < w - 1 && i >= w && i < g.length - w) { const d = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; lap += d * d; n++; } }
  const c = (name: string, ok: boolean, detail: string): Check => ({ name, status: ok ? "PHÙ HỢP" : "CẦN KIỂM TRA", detail });
  return [c("Brightness", sum / g.length >= 55, `mean ${Math.round(sum / g.length)}/255`), c("Sharpness (rough)", lap / (n || 1) >= 40, `edge energy ${Math.round(lap / (n || 1))}`)];
}
export function advice(r: Report) {
  const bad = [...Object.entries(r.scores).filter(([, v]) => v.s < 70).map(([k, v]) => `${k} ${v.s}`), ...Object.entries(r.layers ?? {}).filter(([, v]) => v.v === "FAIL").map(([k]) => `${k} FAIL`)];
  if (r.risk === "POTENTIAL_RISK" || r.overall < 60) return `Discard this concept. ${bad.join(", ")}`;
  if (bad.length) return `Revise the prompt, then regenerate: ${bad.join(", ")}`;
  return r.overall < 85 ? `Regenerate: overall ${r.overall} is below 85.` : "No blocking problem. Human review is still required.";
}
