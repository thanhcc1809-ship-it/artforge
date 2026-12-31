import { expect, test, vi } from "vitest";
import { inspect, plan, readJpeg, setDpi, parseReport, WEIGHTS } from "../src/lib";
import ai from "../netlify/functions/ai";
const jpg = (w: number, h: number) => new Uint8Array([0xff,0xd8,0xff,0xe0,0,16,0x4a,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0,0xff,0xc0,0,17,8,h>>8,h&255,w>>8,w&255,3,1,17,0,2,17,1,3,17,1,0xff,0xd9]);
const status = (b: Uint8Array, n: string) => inspect(b).find(c => c.name === n)!.status;

test("1450 × 2030 master and DPI", () => {
  const good = setDpi(jpg(1450, 2030));
  expect(readJpeg(good)).toMatchObject({ w: 1450, h: 2030, dpi: 300, channels: 3 });
  expect(status(good, "Master size")).toBe("PHÙ HỢP");
  expect(status(good, "Displate minimum")).toBe("CẦN KIỂM TRA");
});
test("output plan", () => {
  expect(plan(1456, 2032)).toMatchObject({ outW: 1450, outH: 2030 });
  expect(plan(1360, 1904)).toMatchObject({ outW: 1360, outH: 1904 });
  expect(plan(4350, 6090)).toMatchObject({ outW: 4350, outH: 6090 });
});
test("weighted score, and no invented scores", () => {
  const scores = Object.fromEntries(Object.keys(WEIGHTS).map(k => [k, { s: 60 }]));
  expect(parseReport(JSON.stringify({ scores })).overall).toBe(60);
  expect(() => parseReport('{"scores":{}}')).toThrow();
});
test("function refuses without credentials or password", async () => {
  const req = () => new Request("http://x/api/ai", { method: "POST", body: "{}" });
  delete process.env.CF_API_TOKEN;
  expect((await ai(req())).status).toBe(503);
  process.env.CF_ACCOUNT_ID = "a"; process.env.CF_API_TOKEN = "t"; process.env.APP_PASSWORD = "p";
  expect((await ai(req())).status).toBe(401);
});
test("decodes the Cloudflare image (mocked)", async () => {
  Object.assign(process.env, { CF_ACCOUNT_ID: "a", CF_API_TOKEN: "t", APP_PASSWORD: "p" });
  vi.stubGlobal("fetch", async () => Response.json({ result: { image: Buffer.from([0xff, 0xd8]).toString("base64") } }));
  const r = await ai(new Request("http://x/api/ai", { method: "POST", headers: { "x-app-key": "p" }, body: JSON.stringify({ task: "image", prompt: "cat" }) }));
  expect(r.headers.get("content-type")).toBe("image/jpeg");
  vi.unstubAllGlobals();
});

import { approval, parseConcept, novelty, pixelChecks } from "../src/lib";
test("strict approval", () => {
  const r = (s: number) => parseReport(JSON.stringify({ scores: Object.fromEntries(Object.keys(WEIGHTS).map(k => [k, { s }])), risk: "NO_OBVIOUS_RISK_DETECTED" }));
  expect(approval(r(60), false, true)).toBe("NOT_APPROVED");
  expect(approval(r(90), false, false)).toBe("REVIEW_REQUIRED");
  expect(approval(r(90), false, true)).toBe("READY_FOR_EXTERNAL_UPSCALING");
  expect(approval(r(90), true, true)).toBe("UPLOAD_READY");
});

test("a FAIL layer blocks approval", () => {
  const scores = Object.fromEntries(Object.keys(WEIGHTS).map(k => [k, { s: 95 }]));
  expect(approval(parseReport(JSON.stringify({ scores, layers: { trademark: { v: "FAIL" } } })), false, true)).toBe("NOT_APPROVED");
});
test("invalid Cloudflare token and network failure", async () => {
  Object.assign(process.env, { CF_ACCOUNT_ID: "a", CF_API_TOKEN: "bad", APP_PASSWORD: "p" });
  const req = () => new Request("http://x/api/ai", { method: "POST", headers: { "x-app-key": "p" }, body: JSON.stringify({ task: "ping", prompt: "ping" }) });
  vi.stubGlobal("fetch", async () => new Response("", { status: 401 }));
  expect((await ai(req())).status).toBe(401);
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
  expect((await ai(req())).status).toBe(502);
  vi.unstubAllGlobals();
});
test("concept, novelty and pixel checks", () => {
  expect(parseConcept(JSON.stringify({ title: "A", prompt: "p".repeat(40) })).title).toBe("A");
  expect(() => parseConcept('{"title":"A"}')).toThrow();
  expect(novelty("golden river valley", ["golden river valley"])).toBe(0);
  expect(pixelChecks(new Array(100).fill(10), 10).every(c => c.status === "CẦN KIỂM TRA")).toBe(true);
});

import { risky, brief, TOPICS } from "../src/topics";
test("IP word list and research seeds", () => {
  expect(risky("A Pikachu on Route 66")).toEqual(["pikachu", "route 66"]);
  expect(risky("a moth over a fire tower")).toEqual([]);
  expect(brief(TOPICS[0], "", false, [])).toContain("Mothman night census");
});
