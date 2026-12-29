# Test report
## MOCK (AI mocked, real browser)
PASS batch 4, one failure keeps other 3
PASS single regenerate adds a version, keeps old
PASS export 1450x2030 300DPI RGB
PASS persistence after refresh (library, concepts)
PASS API 500 shows error, library intact
PASS API 401 shows error, library intact
PASS backup has 4 artworks with prompt and status
PASS delete goes to trash, then permanent delete
PASS restore adds only missing
PASS custom provider invalid key
PASS provider key not in localStorage
PASS NON-TEXT prompt is wordless
PASS TEXT prompt keeps exact headline
PASS no horizontal scroll on mobile
PASS no page errors
## REAL PROVIDER: NOT RUN
## Logs
$ npm test

 ✓ test/core.test.ts (9 tests) 11ms

 Test Files  1 passed (1)
      Tests  9 passed (9)
   Start at  00:06:38
   Duration  333ms (transform 95ms, setup 0ms, collect 113ms, tests 11ms, environment 0ms, prepare 81ms)

$ npm run build (includes tsc)
transforming...
✓ 28 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.35 kB │ gzip:  0.26 kB
dist/assets/index-DmRLq7S4.css    2.31 kB │ gzip:  1.02 kB
dist/assets/index-DSFV-6gM.js   169.20 kB │ gzip: 56.67 kB
✓ built in 968ms
$ npm audit

To address all issues (including breaking changes), run:
  npm audit fix --force
@vitest/mocker  <=4.1.11
Severity: moderate
fix available via `npm audit fix --force`
tinypool  <=2.1.1
Severity: critical
fix available via `npm audit fix --force`
3 vulnerabilities (1 moderate, 2 critical)
production audit: found 0 vulnerabilities


## V8.1 patch verification (2026-12-29)
### PASS
- TypeScript/TSX syntax transpilation check: `main.tsx`, `lib.ts`, `netlify/functions/ai.ts`, `test/core.test.ts`.
- Isolated TypeScript compilation of `src/lib.ts`.
- Runtime parser checks: four-concept JSON array, fenced JSON, provider `{text: ...}` envelope, evaluation `{content: ...}` envelope, and malformed input rejection.
- Brainstorm flow changed to one AI request for all four concepts; no partial state is committed until all four validate.

### NOT VERIFIED IN THIS ENVIRONMENT
- Full `npm test` / Vitest suite and Vite production build: dependency installation (`npm ci`) did not complete in this environment, so the local `vitest` executable was unavailable.
- Real Cloudflare model response and real image generation: not run.
- Netlify deploy: not run.

Do not interpret syntax/runtime parser checks as a full production build or a real-provider test. Run `npm ci`, `npm test`, and `npm run build` in the connected project environment before deployment.
