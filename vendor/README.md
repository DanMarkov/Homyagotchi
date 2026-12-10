# Vendored libraries

- `gsap.min.js` — **GSAP 3.12.5** (https://gsap.com), downloaded from the npm registry
  (`npm pack gsap@3.12.5`, file `dist/gsap.min.js`) and vendored into the repo —
  **no CDN at runtime**, loaded as a plain `<script src="vendor/gsap.min.js">` (sets `window.gsap`).
  License: GreenSock Standard License (free, no charge) — the license header is inside the file.
