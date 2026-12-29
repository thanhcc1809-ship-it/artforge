const NEG = "border, frame, corner ornaments, outer stroke, padding, watermark, logo, signature, mockup";
const json = (status: number, error: string) => Response.json({ error }, { status });
const FREE = " The free daily allowance resets at 00:00 UTC (07:00 in Vietnam).";

const handle = async (req: Request) => {
  const { CF_ACCOUNT_ID, CF_API_TOKEN, APP_PASSWORD } = process.env;
  if (!CF_ACCOUNT_ID || !CF_API_TOKEN || !APP_PASSWORD) return json(503, "Set CF_ACCOUNT_ID, CF_API_TOKEN and APP_PASSWORD in Netlify environment variables.");
  if (req.method !== "POST" || req.headers.get("x-app-key") !== encodeURIComponent(APP_PASSWORD)) return json(401, "Wrong app password.");
  const { task, prompt, images } = await req.json().catch(() => ({}));
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 2000) return json(400, "Prompt must be 1-2000 characters.");

  if (task === "ping") {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/models/search?per_page=1`, { headers: { Authorization: `Bearer ${CF_API_TOKEN}` } }).catch(() => null);
    if (!r) return json(502, "Cannot reach Cloudflare.");
    return r.ok ? Response.json({ ok: true }) : json(r.status, `Cloudflare: invalid token or account ID (${r.status})`);
  }

  const run = (model: string, body: BodyInit, type?: string) =>
    fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/${model}`, {
      method: "POST", body, headers: { Authorization: `Bearer ${CF_API_TOKEN}`, ...(type && { "Content-Type": type }) } });
  const fail = async (r: Response) => json(r.status, `Cloudflare: ${(await r.text()).slice(0, 300)}${r.status === 429 ? FREE : ""}`);

  if (task === "ideas") {
    const r = await run("@cf/meta/llama-3.1-8b-instruct-fp8-fast", JSON.stringify({ max_tokens: 600, messages: [{ role: "user",
      content: `Give 3 original portrait wall-art concepts for the theme "${prompt}". No existing franchises, characters, artists, logos or real people. Each concept on ONE line: a detailed image prompt. No numbering, no intro.` }] }), "application/json");
    if (!r.ok) return fail(r);
    return Response.json({ text: (await r.json()).result?.response ?? "" });
  }
  if (task === "evaluate") {
    if (!Array.isArray(images) || images.length !== 2 || !images.every(u => typeof u === "string" && u.startsWith("data:image/jpeg;base64,"))) return json(400, "Two JPEG images required.");
    const r = await run("@cf/google/gemma-4-26b-a4b-it", JSON.stringify({ max_completion_tokens: 2500, temperature: 0.2, chat_template_kwargs: { enable_thinking: false },
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, ...images.map(url => ({ type: "image_url", image_url: { url } }))] }] }), "application/json");
    if (!r.ok) return fail(r);
    const d = (await r.json()).result;
    return Response.json({ text: d?.choices?.[0]?.message?.content ?? d?.response ?? "" });
  }
  if (task === "concepts") {
    const r = await run("@cf/meta/llama-3.1-8b-instruct-fp8-fast", JSON.stringify({ max_tokens: 1300, temperature: 0.9, messages: [{ role: "user",
      content: `You are an art director. Create ONE original, uncliched wall-art concept for: ${prompt}. No existing characters, franchises, artists, brands or real people. Reply with a JSON object only, all string values, keys: category, subcategory, title, subject, narrative, meaning, symbolism, storytelling, composition, palette, lighting, medium, texture, layers (foreground/midground/background), audience, positioning, originality, prompt (60-90 words), negative. Keep every value except prompt under 15 words.` }] }), "application/json");
    if (!r.ok) return fail(r);
    return Response.json({ text: (await r.json()).result?.response ?? "" });
  }
  if (task !== "image") return json(400, "Unknown task.");
  const form = new FormData();
  form.append("prompt", `${prompt}. Full-bleed artwork, subjects well inside the frame. Avoid: ${NEG}.`);
  form.append("width", "1456");
  form.append("height", "2032");
  const r = await run("@cf/black-forest-labs/flux-2-klein-4b", form);
  if (!r.ok) return fail(r);
  const b64 = (await r.json()).result?.image;
  if (!b64) return json(502, "Cloudflare returned no image.");
  const bytes = Buffer.from(b64, "base64");
  return new Response(bytes, { headers: { "Content-Type": bytes[0] === 0xff ? "image/jpeg" : "image/png" } });
};
export default (req: Request) => handle(req).catch(() => json(502, "Cloudflare request failed. Try again."));
export const config = { path: "/api/ai" };
