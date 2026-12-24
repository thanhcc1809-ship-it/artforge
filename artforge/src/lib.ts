export const SPEC = { w: 4030, h: 6090, dpi: 300, maxBytes: 30 * 1024 * 1024 };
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

/** Largest centered crop at the target ratio; null when it would need upscaling. */
export function plan(w: number, h: number) {
  const cw = Math.min(w, Math.floor((h * SPEC.w) / SPEC.h));
  const ch = Math.round((cw * SPEC.h) / SPEC.w);
  if (cw < SPEC.w || ch > h) return null;
  return { x: Math.floor((w - cw) / 2), y: Math.floor((h - ch) / 2), w: cw, h: ch };
}

export function inspect(bytes: Uint8Array): Check[] {
  const m = readJpeg(bytes);
  if (!m) return [{ name: "Format", status: "CHƯA PHÙ HỢP", detail: "Not a JPG file" }];
  const c = (name: string, ok: boolean, detail: string): Check => ({ name, status: ok ? "PHÙ HỢP" : "CHƯA PHÙ HỢP", detail });
  const manual = (name: string, detail: string): Check => ({ name, status: "CẦN KIỂM TRA", detail });
  return [
    c("Dimensions", m.w === SPEC.w && m.h === SPEC.h, `${m.w} × ${m.h} px, required ${SPEC.w} × ${SPEC.h}`),
    c("DPI", m.dpi === SPEC.dpi, m.dpi ? `${m.dpi} DPI` : "No DPI metadata"),
    c("Color mode", m.channels === 3, `${m.channels} channels`),
    c("File size", bytes.length <= SPEC.maxBytes, `${(bytes.length / 1048576).toFixed(2)} MB`),
    manual("Color profile", m.icc ? "Profile embedded; confirm it is sRGB" : "No ICC profile embedded"),
    manual("Ratio", "403:609 differs from Displate's 1:1.4"),
    manual("Borders, watermark, safe area", "Check by eye; not detected automatically"),
    manual("Sharpness, originality, near-duplicates", "Check by eye; not detected automatically"),
  ];
}
