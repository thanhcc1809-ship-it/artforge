export type Topic = { id: string; vi: string; group: string; world: string; style: string };
const t = (group: string, id: string, vi: string, world: string, style: string): Topic => ({ group, id, vi, world, style });
const N = "Niche đề xuất từ nghiên cứu", D = "Trending trên Displate (nhân vật tự sáng tác)";
export const TOPICS: Topic[] = [
  t(N, "cryptid", "Sinh vật bí ẩn nước Mỹ", "an invented field survey of American cryptids, the creature half hidden in its real habitat", "antique naturalist field-journal plate, fine engraved linework with transparent watercolor washes, ochre, sage and indigo, soft overcast light"),
  t(N, "hollow", "Truyện kể vùng núi Appalachia", "a mountain valley with one unspoken rule, quiet folk mystery without gore", "layered gouache painting, dry-brush texture, stacked blue-green ridges with one amber light source, dusk mist"),
  t(N, "roadside", "Đêm bên đường quốc lộ", "a fictional one-night roadside town whose visitors are never seen", "mid-century painted nocturne, flat confident shapes, deep teal shadows, one warm neon-free window glow, long cast light"),
  t(N, "lake", "Quái vật hồ và biển", "a tiny human world above the waterline and a vast creature world below, four times larger", "engraved nautical chart artwork, contour lines, crosshatching, aged teal, cream and vermilion accent"),
  t(N, "arthur", "Di vật vua Arthur", "one abandoned legendary object, no people, nature reclaiming it", "luminous oil painting, verdigris, old gold and moss, a single shaft of light, museum still-life gravity"),
  t(D, "punk", "Punk rock hoài cổ", "rebellious garage-band life with an unexpected older or animal musician", "two-colour screenprint gig poster, bold ink shapes, misregistration charm, red and black on cream"),
  t(D, "country", "Đồng quê và nhạc mộc", "heartfelt acoustic Americana moments on porches and backroads", "warm oil sketch, visible palette-knife strokes, wheat gold and denim blue, late sun"),
  t(D, "moto", "Đua mô tô tốc độ", "an anonymous original rider and an unbadged motorcycle at the peak of a turn", "dynamic ink and acrylic action painting, speed strokes, limited orange, black and ivory"),
  t(D, "sport", "Khoảnh khắc thể thao", "an anonymous athlete in plain kit at the decisive instant of a match", "expressive editorial painting, sculptural light, broad brush, two dominant colours"),
  t(D, "sandbox", "Chế xe và vật lý vui", "an inventive animal engineer testing an absurd but mechanically logical vehicle", "detailed storybook gouache, readable mechanical parts, sunny workshop palette"),
  t(D, "cinema", "Chuyện tình điện ảnh xưa", "two original characters in a historical era, emotion shown through distance and gesture", "painterly film-still composition, soft rim light, muted burgundy and slate"),
  t(D, "noir", "Thế giới ngầm thời xưa", "a tense vintage underworld scene told through objects and silhouettes, no violence shown", "gouache noir illustration, hard diagonal shadows, ink black, smoke grey and one mustard accent"),
];
export type Idea = { title: string; vi: string; headline: string; scene: string };
export function brief(tp: Topic, own: string, text: boolean, used: string[]) {
  return `You are a senior illustrator and art director. Invent ONE artwork idea for a vertical collector poster.
World: ${tp.world}. ${own ? `Buyer's own wish: ${own}.` : ""}
It must be fresh and specific, with a small story that reads in two seconds, cause and effect, one surprising but logical detail, and a feeling. No existing characters, franchises, brands, artists or real people. Do not repeat: ${used.join("; ") || "nothing"}.
Reply with JSON only: {"title":"English title","vi":"2 câu tiếng Việt giải thích câu chuyện và vì sao thú vị","headline":"${text ? "an English phrase of 1 to 4 words that completes the story" : ""}","scene":"120 to 170 English words describing only what is visible: the main subject with pose, expression and distinctive details; what it is doing and why; secondary elements and their exact positions; foreground, midground and background; time of day and light direction"}`;
}
export function parseIdea(text: string): Idea {
  const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  if (!j.title || String(j.scene ?? "").length < 200) throw new Error("Ý tưởng trả về quá sơ sài. Hãy bấm lại.");
  return { title: String(j.title), vi: String(j.vi ?? ""), headline: String(j.headline ?? ""), scene: String(j.scene) };
}
export const finalPrompt = (tp: Topic, i: Idea, text: boolean) => `${i.scene.slice(0, 1800)}
Medium and style: ${tp.style}. Hand-crafted surface, varied human brush pressure, deliberate simplification.
Composition: one clear focal point, readable silhouette, three depth layers, calm breathing space, all important content well inside the edges, background continuing to every edge.
${text && i.headline ? `Hand-lettered headline reading exactly "${i.headline}" once at the top, integrated in the same medium, no other writing.` : "Completely wordless, no lettering of any kind."}`;
