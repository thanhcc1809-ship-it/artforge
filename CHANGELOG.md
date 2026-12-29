# v8
Category and subcategory, 19-field concepts, wording-novelty score, secondary text, negative prompt, brightness and sharpness checks, rejection advice, MASTER_READY and UPSCALED_FILE_IMPORTED states, trash and recovery, tags, summary line, 120 s timeout, provider key kept in memory, Vite 6 and Vitest 3.
Not done: 10 separate workspaces, comparison view, ComfyUI adapter, cloud storage, per-image progress bars, collections beyond tags.


## V8.1 — concept pipeline and response-shape hardening
- Replaced four separate concept-generation requests with one structured request that returns exactly four distinct concepts. This reduces request count and prevents partially rendered concept sets.
- Added strict parsing for plain JSON, fenced JSON, parsed objects, arrays, and common AI-provider response envelopes. Unsupported or incomplete responses now produce actionable errors instead of `m.indexOf is not a function`.
- Added validation for concept count, required title/prompt fields, and duplicate titles.
- Expanded the concept brief to keep subject, narrative, symbolism, composition, palette, lighting, medium, detail hierarchy, typography and image prompt in one coherent art direction.
- TEXT mode can now brainstorm its own headline and optional secondary line when the user leaves those fields blank. User-provided wording remains exact. NON-TEXT mode explicitly prohibits lettering and pseudo-text.
- Applied the same response-shape hardening to artwork evaluation parsing.
- Existing successful concepts are preserved if a new brainstorm response fails validation.
