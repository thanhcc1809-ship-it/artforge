import { expect, test, vi } from "vitest";
import { inspect, plan, readJpeg, setDpi } from "../src/lib";
import ai from "../netlify/functions/ai";
const jpg = (w: number, h: number) => new Uint8Array([0xff,0xd8,0xff,0xe0,0,16,0x4a,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0,0xff,0xc0,0,17,8,h>>8,h&255,w>>8,w&255,3,1,17,0,2,17,1,3,17,1,0xff,0xd9]);
const status = (b: Uint8Array, n: string) => inspect(b).find(c => c.name === n)!.status;

test("dimensions and DPI", () => {
  const good = setDpi(jpg(4030, 6090));
  expect(readJpeg(good)).toMatchObject({ w: 4030, h: 6090, dpi: 300, channels: 3 });
  expect(status(good, "Dimensions")).toBe("PHÙ HỢP");
  expect(status(good, "DPI")).toBe("PHÙ HỢP");
  expect(status(jpg(896, 1344), "Dimensions")).toBe("CHƯA PHÙ HỢP");
  expect(status(jpg(896, 1344), "DPI")).toBe("CHƯA PHÙ HỢP");
});
test("never upscales", () => {
  expect(plan(896, 1344)).toBeNull();
  expect(plan(4030, 6090)).toEqual({ x: 0, y: 0, w: 4030, h: 6090 });
  expect(plan(5000, 6090)).toMatchObject({ x: 485, w: 4030 });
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
