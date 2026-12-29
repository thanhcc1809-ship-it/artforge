# ARTForge v8
React + Vite, one Netlify Function, Cloudflare Workers AI.

## Deploy (existing site)
Upload `src`, `netlify`, `test`, `package.json`, `package-lock.json` into the `artforge/` folder of the GitHub repo and commit once.
Environment variables are unchanged: CF_ACCOUNT_ID, CF_API_TOKEN, APP_PASSWORD (see .env.example).

## Backup and recovery
The library lives in this browser only (IndexedDB), not in the cloud.
Use "Providers và Backup" > Backup thư viện regularly. Restore adds missing artworks and never overwrites.
Delete moves to TRASH (status filter); "Xoá vĩnh viễn" there is irreversible.

## Limits
Automated checks are risk indicators, not copyright clearance or Displate approval.
Masters are 1450 x 2030; Displate's minimum is 2900 x 4060 and it rejects manually enlarged images.


## V8.1 patch
This patch hardens AI response parsing and replaces the four-call concept loop with one validated four-concept brainstorm request. See `CHANGELOG.md` and `TEST_REPORT.md` for changes and verification limits.
