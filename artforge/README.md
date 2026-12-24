# ARTFORGE (core build, Cloudflare Workers AI)
1. Cloudflare (Workers Free): copy the Account ID and create a Workers AI API token.
2. `npm install && npm test`
3. `npx netlify-cli login` then `npx netlify-cli deploy --build --prod`
4. In Netlify environment variables set CF_ACCOUNT_ID, CF_API_TOKEN, APP_PASSWORD (long, random). Deploy again.
Images are 1360 x 1904 drafts, below Displate's 2900 x 4060 minimum. Library stays in one browser.
