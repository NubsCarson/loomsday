---
name: roastpage
description: Capture a live startup or product landing page at DPR=2 via media-fetch.mjs and Playwright, run a factual DevTools UX/copy/performance teardown, and render a sharp annotated video with concrete headline and CTA rewrites.
recipe: roastpage
parent: skills/general.md
default_aspect: 16:9
target_duration: 35-50s
---

# RoastPage: Annotated DevTools UX & Copy Teardown Video

RoastPage loads a real live URL at `DPR=2`, captures its actual pixels (desktop and mobile), audits real copy clarity, visual hierarchy, metadata, and bloat, overlays sharp redline callouts directly onto the real website screenshot, and finishes with a concrete before/after rewrite.

---

## Step 1: Probe Host, Capture Real Live Screenshots & Audit DOM

1. Run `node skills/probe.mjs --json`.
2. Download the real favicon, `og:image`, and crisp DPR=2 desktop (`2880x1620`) + mobile (`780x1688`) screenshots FIRST:
   ```bash
   node skills/media-fetch.mjs --url "<target-url>" --out public/media --mobile --json
   ```
   - **Access Gate Rule:** If `media-manifest.json` reports `blockedByChallenge: true` (CAPTCHA, Cloudflare Turnstile, or bot wall), STOP and report the block to the user. Never bypass anti-bot protections.
3. Extract exact DOM coordinates (`boundingBox()` for `<h1>`, subheadline, primary CTA, navbar) and factual page telemetry via Playwright:
   - Exact `<h1>` text, word count, and buzzword hits (`AI-powered`, `next-generation`, `seamless`, `revolutionize`, `supercharge`, `all-in-one`).
   - Competing above-the-fold CTAs and nav links.
   - Missing `og:image` / `meta[name="description"]`, external `<script>` count, missing `alt` tags, low-contrast CTA checks, and `390px` mobile horizontal overflow.
4. Compute an honest deterministic score (`0-100`) grounded strictly in observed defects (never invent fake bugs).

---

## Step 2: Normie-Clear, Sharp Editorial Teardown Script

Write `voice/script.json` with 5-6 short, witty, crystal-clear spoken beats (8-14 words per sentence, one clear point per shot, sharp design-director critique without mean noise or robotic SEO jargon, zero emojis). Use clean kickers (`FIRST LOOK`, `THE HEADLINE`, `THE BUTTON`, `THE REWRITE`, `THE VERDICT`) -- ZERO `01 /` prefixes:

1. **First Look (`0-6s`):** Domain name (with real favicon), honest score (`/100`), and the #1 thing confusing a first-time visitor in the first 3 seconds.
2. **The Headline (`6-14s`):** Pan calmly onto the real `<h1>` box in `screenshot-desktop.png`; explain in plain English why a visitor still doesn't know what the product does.
3. **The Button & Clutter (`14-22s`):** Highlight competing buttons, weak label copy ("Get Started"), or buried proof directly on the real captured page.
4. **Under the Hood (`22-30s`):** Call out 1-2 real measured technical findings (e.g. broken social preview, heavy script load, or mobile squeeze using `screenshot-mobile.png`).
5. **The Rewrite (`30-39s`):** Clean side-by-side Before vs. After showing a concrete, specific headline and CTA that immediately tells a normal person what they get.
6. **The Verdict (`39-46s`):** Top 3 fixes ranked by impact.

Generate studio audio:
```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 104 --bars 24
```

---

## Step 3: Anti-Slop DevTools Composition (`skills/stage-template.tsx`)

- **Real Website Pixels Always:** Render `public/media/screenshot-desktop.png` (and `screenshot-mobile.png`) inside `Stage` (`1440x810`) — NEVER draw a fake wireframe mockup of the site.
- **Exact Coordinate Callouts:** Anchor clean `#f85149` inspection boxes + crisp monospace pixel badges (`742 x 96`) directly to saved `boundingBox()` coordinates so redlines frame the real elements accurately.
- **Zero Slop & Zero Overlap:** Matte dark Chrome DevTools aesthetic (`#18181b` chrome, `#27272a` 1px borders, `#f85149` redline accent, `#3fb950` rewrite accent). ZERO neon purple/cyan gradients, ZERO fake sci-fi reticles, ZERO emojis, generous margin between callout pills and captions.
- **Calm Camera & Audio:** Single smooth `1.12x-1.20x` push-in via `CAMERA_EASE` (`0.65, 0, 0.25, 1`), hold every defect `>= 1.8s`, `boom` on score drop (`vol: 0.44`), `tapestop` on the main headline flaw (`vol: 0.34`), `click` on element inspect, `ding` on the clean rewrite, `sfx/bed.wav` ducked `-12dB` via `createDuckedBedVolume`.

---

## Step 4: Mandatory Every-Scene Visual Inspection Gate & Export

Render and visually inspect a PNG still for **EVERY distinct scene** in BOTH 16:9 and 9:16:
- Confirm the real live screenshot rendered sharply (no blank frame or blurred upscale).
- Confirm redline boxes align cleanly with the real `<h1>` and CTA elements without drifting or overlapping callout labels.
- Confirm `WordSyncedCaptions` never cover the score ring, annotated element, or rewrite box, and zero text clips any edge.
- Export `out/roastpage-16x9.mp4` (`1920x1080`, 30fps) and `out/roastpage-9x16.mp4` (`1080x1920`, 30fps).
