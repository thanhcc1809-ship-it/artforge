export type Paid = { key: string; textModel: string; imageModel: string };
export const DEFAULTS = { textModel: "gemini-flash-latest", imageModel: "gemini-3.1-flash-image" };

/** Calls Google directly with the person's own key and answers in the same shape as /api/ai. */
export async function gemini(p: Paid, task: string, prompt: string, images: string[] = []): Promise<Response> {
  const base = "https://generativelanguage.googleapis.com/v1beta/models/";
  const model = task === "image" ? p.imageModel : p.textModel;
  const r = await fetch(base + encodeURIComponent(model) + (task === "ping" ? "" : ":generateContent"), {
    headers: { "x-goog-api-key": p.key.trim(), "Content-Type": "application/json" }, signal: AbortSignal.timeout(180000),
    ...(task !== "ping" && { method: "POST", body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, ...images.map(u => ({ inlineData: { mimeType: "image/jpeg", data: u.split(",")[1] } }))] }],
      ...(task === "image" && { generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "2:3", imageSize: "2K" } } }) }) }),
  });
  if (!r.ok) {
    const why: string = (await r.json().catch(() => null))?.error?.message ?? "";
    throw new Error(`Gemini ${r.status}: ${r.status === 429 ? "hết hạn mức hoặc chưa bật thanh toán. " : r.status === 404 ? "không có model này, hãy sửa tên model trong Cài đặt. " : ""}${why.slice(0, 200)}`);
  }
  if (task === "ping") return Response.json({ ok: true });
  const parts: any[] = (await r.json()).candidates?.[0]?.content?.parts ?? [];
  if (task !== "image") return Response.json({ text: parts.map(x => x.text ?? "").join("") });
  const img = parts.filter(x => x.inlineData && !x.thought).at(-1)?.inlineData;
  if (!img) throw new Error("Gemini không trả về ảnh. Hãy sửa mô tả cảnh rồi thử lại.");
  return new Response(await (await fetch(`data:${img.mimeType};base64,${img.data}`)).blob());
}
