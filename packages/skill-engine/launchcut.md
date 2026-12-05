---
name: launchcut
description: Capture a live web application via media-fetch.mjs and Playwright DPR=2 screencast and produce a tight 30-40 second studio launch video in 16:9 and 9:16 with normie-clear copy, real app pixels, WER-selected narration, and procedural SFX.
recipe: launchcut
parent: skills/general.md
default_aspect: 16:9
target_duration: 30-40s
---

# LaunchCut: Live App URL to Viral 35-Second Launch Video

LaunchCut captures the real, live application at `DPR=2` (`2880x1620`), grounds every scene in authentic browser pixels and real brand icons, and cuts a punchy 30-40 second launch video with zero fake UI mockups and zero buzzword fluff.

---

## Step 1: Probe Host and Fetch Real Live Media

1. Run `node skills/probe.mjs --json` to confirm `playwright.chromiumAvailable`, `voiceTier`, `videoEncoder`, and `remotionConcurrency`.
2. Download the real favicon, `og:image`, and crisp DPR=2 desktop + mobile screenshots FIRST:
   ```bash
   node skills/media-fetch.mjs --url "<target-url>" --out public/media --mobile --json
   ```
   - **Access Gate Rule:** If `media-manifest.json` reports `blockedByChallenge: true` (CAPTCHA, Cloudflare challenge, bot interstitial, or login wall), STOP immediately and report the block to the user. Never bypass anti-bot protections.

---

## Step 2: Real Interactive Capture (Playwright CDP Screencast @ DPR=2)

For interactive web apps, record the actual product workflow in headless Chromium so viewers watch the real interface work:
- Viewport: `1440x810`, `deviceScaleFactor: 2` (`2880x1620`), `--hide-scrollbars`, `--force-device-scale-factor=2`.
- Inject a clean visible pointer cursor SVG + subtle click ripple overlay.
- Capture JPEG frames via CDP `Page.startScreencast({ format: 'jpeg', quality: 95, maxWidth: 2880, maxHeight: 1620, everyNthFrame: 1 })`.
- Record 2 focused real product actions with smooth mouse glides (`steps: 28`) and natural typing (`delay: 65-75ms`):
  - **Take A (Real Product Input):** Open the live app, glide cleanly to the primary control, enter a concrete relatable example, submit.
  - **Take B (Real Payoff State):** Capture the real generated result, link, or visual outcome and trigger the primary action (copy/share/export).
- Save `times[]`, named interaction `marks`, and element `boundingBox()` coordinates into `public/rec/state.json`. If the target is a static marketing/product site without interactive input, combine `public/media/screenshot-desktop.png` + smooth real scroll capture inside `Stage` and `FocusedCard`.

---

## Step 3: Normie-Clear 30-40 Second Launch Script

Write `voice/script.json` with 5-6 short, sharp, human spoken beats (8-14 words each, one clear idea per shot, zero corporate buzzwords like "seamless next-gen synergy", zero emojis):

1. **The Friction (`0-5s`):** Name the everyday annoyance in plain English over a clean opening hook or real hero view.
2. **The Product (`5-11s`):** Reveal the real live app (`screenshot-desktop.png` or Take A opening) and what it does in one crisp sentence.
3. **Watch It Work (`11-18s`):** Show the real interactive input being typed and submitted cleanly.
4. **The Payoff (`18-25s`):** Cut to `FocusedCard` tightly cropped onto the real result card (excluding cluttered secondary buttons).
5. **Why It Wins (`25-31s`):** One concrete differentiator (speed, simplicity, zero signup, verified result).
6. **Clean Closer (`31-37s`):** Real site favicon (`public/media/favicon.*`), short memorable tagline, and crisp domain URL.

Generate audio:
```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 100 --bars 22
```

---

## Step 4: Anti-Slop Cinema Composition (`skills/stage-template.tsx`)

- **Real Pixels Only:** Never draw wireframe browser placeholders when `public/media/screenshot-desktop.png` or `RecFrame` frames exist. Frame the live site inside a minimal dark cinema backdrop (`#0b0b0c` / `#141416`, subtle hairline border, zero fake HUD brackets, zero neon rainbow glows, zero `01 /` kickers).
- **Snappy Typing, Steady Camera:** Compress slow typing to `1.45x-1.55x` with `pw(localTime, pts)` while keeping `Stage` steady (at most one calm `1.10x` push-in via `CAMERA_EASE`).
- **Focused Proof Cuts:** Crop `FocusedCard` strictly using saved `boundingBox()` coordinates so no clipped sibling buttons leak into the edges.
- **Hold Discipline & Audio Mix:** Hold every cut `>= 1.5s`; align `key0..3` via `pwInv()`, `click` on real submit/copy marks, `ding` on payoff, `whoosh` on cuts, `sfx/bed.wav` ducked `-12dB` under voice via `createDuckedBedVolume`; hide `WordSyncedCaptions` on the clean typographic End Card.

---

## Step 5: Mandatory Every-Scene Visual Inspection Gate & Dual Export

Render and visually inspect a PNG still for **EVERY distinct scene** in BOTH `16:9` and `9:16`:
- Confirm sharp DPR=2 real app pixels with zero blank frames or ugly stretched crops.
- Confirm `FocusedCard` crops cleanly with balanced padding and zero clipped controls.
- Confirm `WordSyncedCaptions` never cover the focal input, cursor, or payoff card, and zero text overlaps or clips off frame edges.
- Confirm zero emojis, zero AI-slop HUD clutter, and exact domain spelling on the End Card.
- Export `out/launchcut-16x9.mp4` (`1920x1080`, 30fps) and `out/launchcut-9x16.mp4` (`1080x1920`, 30fps).
