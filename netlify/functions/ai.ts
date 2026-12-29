const NEG = "border, frame, corner ornaments, outer stroke, padding, watermark, logo, signature, mockup";
const json = (status: number, error: string) => Response.json({ error }, { status });
const FREE = " The free daily allowance resets at 00:00 UTC (07:00 in Vietnam).";

const handle = async (req: Request) => {
  const { CF_ACCOUNT_ID, CF_API_TOKEN, APP_PASSWORD } = process.env;
  if (!CF_ACCOUNT_ID || !CF_API_TOKEN || !APP_PASSWORD) return json(503, "Set CF_ACCOUNT_ID, CF_API_TOKEN and APP_PASSWORD in Netlify environment variables.");
  if (req.method !== "POST" || req.headers.get("x-app-key") !== encodeURIComponent(APP_PASSWORD)) return json(401, "Wrong app password.");
  const { task, prompt, images } = await req.json().catch(() => ({}));
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 5000) return json(400, "Prompt must be 1-5000 characters.");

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
    const raw = (await r.json()).result?.response;
    return Response.json({ text: typeof raw === "string" ? raw : JSON.stringify(raw ?? "") });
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
    let context: Record<string, unknown> = {};
    try { context = JSON.parse(prompt); } catch { context = { seed: prompt }; }
    const mode = context.artworkMode === "TEXT" ? "TEXT" : "NON-TEXT";
    const userHeadline = typeof context.exactHeadline === "string" ? context.exactHeadline.trim() : "";
    const userSecondary = typeof context.exactSecondaryText === "string" ? context.exactSecondaryText.trim() : "";
    const schema = `Return ONLY valid JSON: {"concepts":[${Array.from({length:4},(_,i)=>`{"category":"","subcategory":"","title":"","subject":"","narrative":"","meaning":"","symbolism":"","storytelling":"","composition":"","palette":"","lighting":"","medium":"","texture":"","layers":"","audience":"","positioning":"","originality":"","headline":"","secondaryText":"","typography":"","textTreatment":"","visualHierarchy":"","focalPoint":"","detailControl":"","uniquenessHook":"","prompt":"","negative":""}`).join(",")}]}`;
    const instruction = `You are a senior art director and premium collectible-poster creative director. Develop EXACTLY FOUR distinct, production-ready artwork concepts from this brief: ${JSON.stringify(context).slice(0,12000)}.

ART-DIRECTION REQUIREMENTS:
- Mode is ${mode}. ${userHeadline ? `The exact user headline is "${userHeadline}". Reproduce it verbatim in every TEXT concept.` : "If TEXT mode has no user headline, invent a concise original headline separately for each concept."} ${userSecondary ? `The exact user secondary line is "${userSecondary}". Reproduce it verbatim.` : "If no secondary line was supplied, create one only when it materially improves the concept; otherwise leave it empty."}
- Each concept must be a complete, specific artwork proposal, not a generic image prompt or a list of visual nouns.
- Make all decisions as ONE coherent system: subject, narrative, symbolism, composition, camera/viewpoint, visual hierarchy, palette with named dominant/support/accent colours, lighting, material/medium, texture, typography (if applicable), negative space, detail density, and print presentation.
- Strong art-school-level composition, intentional focal point, controlled edges, clean silhouettes, disciplined detail hierarchy, sophisticated colour relationships, and a memorable visual metaphor.
- Avoid generic AI-art tropes, random decorative clutter, over-rendered micro-details, muddy gradients, excessive glow, stock fantasy imagery, and amateur collage.
- Each concept must use a different central metaphor, subject arrangement, composition and palette; avoid near-duplicates and avoid the existing library titles/prompts supplied in the brief.
- Be copyright-conscious: no named living/deceased artists, no imitation of a specific artist or studio, no existing franchise/character, celebrity, recognizable fictional IP, trademark, logo, brand identity or copied poster composition. Describe original visual language only.
- The prompt field must be a detailed, image-model-ready art direction of 140-220 words, not a short sentence. Specify exact subject anatomy/pose, setting, foreground/midground/background, composition, colour relationships, lighting, material rendering, focal hierarchy, edge cleanliness and what must be excluded.
- negative must be a concise but useful exclusion list, not contradictory to the prompt.
- For TEXT mode: create an original headline and optional secondary line for each concept unless exact user-supplied wording is present. User-supplied headline must be reproduced verbatim in all four concepts. Text is a designed compositional element: specify type character, scale, placement, hierarchy, contrast, spacing, alignment and relationship to image. Never add extra text. headline and secondaryText fields contain the exact intended strings.
- For NON-TEXT mode: headline and secondaryText must be empty; typography/textTreatment must explicitly state none; prompt must forbid all text, letters, numbers, pseudo-lettering, logos and signatures.
- Keep each concept's fields mutually consistent. No concept may contradict its own palette, medium, narrative, or typography plan.
- Provide exactly 4 concepts, no markdown fences, no preamble. ${schema}`;
    const r = await run("@cf/meta/llama-3.1-8b-instruct-fp8-fast", JSON.stringify({ max_tokens: 3800, temperature: 0.85, messages: [{ role: "user", content: instruction }] }), "application/json");
    if (!r.ok) return fail(r);
    const raw = (await r.json()).result?.response;
    return Response.json({ text: typeof raw === "string" ? raw : JSON.stringify(raw ?? {}) });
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
