# StegoVault

Static web app that hides AES-256-GCM encrypted messages in PNG pixels. Read `PROGRESS.md` first and continue from Next steps. After any change, update it and commit it with the work.

## Commands

- `npm start` serves the site on http://localhost:8000
- `npm test` runs the unit tests
- `npm run test:e2e` runs the browser tests and starts its own server

## Rules

- No build step and no runtime dependencies. Scripts are classic scripts, not modules, so that `index.html` also works when opened from disk. Load order is ui, cipher, encode, decode.
- Nothing may leave the browser. Keep `connect-src 'none'` in the content policy. No CDN, analytics or remote fonts.
- No inline scripts, inline styles or `style` attributes. The content policy blocks them.
- Insert user or decoded content with `textContent`, never as HTML.
- The hidden format must stay readable: length (4 bytes), IV (12), ciphertext with tag. A change breaks every existing picture, so give it a new format version and say so in the README.
- Every security claim in the README must match the code. Say what the tool does not protect against.
- Copy is plain and direct: no buzzwords, exclamation marks or dashes.
- Never write secrets or personal data into the repository.
