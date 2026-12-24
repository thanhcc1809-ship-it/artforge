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
export type Report = { at: number; overall: number; scores: Record<string, { s: number; why: string; fix: string }>; findings: string[]; risk: string };
export const level = (n: number) => (n >= 85 ? "EXCELLENT" : n >= 70 ? "HIGH" : n >= 50 ? "MEDIUM" : "LOW");

/** Parses the model reply; throws rather than inventing missing scores. */
export function parseReport(text: string): Report {
  const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  let overall = 0;
  const scores: Report["scores"] = {};
  for (const [k, w] of Object.entries(WEIGHTS)) {
    const v = j.scores?.[k], s = Number(v?.s);
    if (!Number.isFinite(s) || s < 0 || s > 100) throw new Error(`Model returned no valid "${k}" score. Try again.`);
    scores[k] = { s, why: String(v.why ?? ""), fix: String(v.fix ?? "") };
    overall += (s * w) / 100;
  }
  const risk = ["NO_OBVIOUS_RISK_DETECTED", "POTENTIAL_RISK"].includes(j.risk) ? j.risk : "MANUAL_REVIEW_REQUIRED";
  return { at: Date.now(), overall: Math.round(overall), scores, findings: (Array.isArray(j.findings) ? j.findings : []).map(String), risk };
}
