---
name: tldrreel
description: Distill any article URL, docs page, arXiv paper, Solana transaction/address, or raw text into a sharp 45-60 second plain-English kinetic typography reel grounded in real source media in 9:16 and 16:9 formats.
recipe: tldrreel
parent: skills/general.md
default_aspect: 9:16
target_duration: 45-60s
---

# TLDRReel: 60-Second Kinetic Typography Reel

TLDRReel ingests any dense link or text — an article, technical docs, an arXiv paper, a Solana transaction/account, or pasted notes — fetches real source media and verified facts, distills them into 6-7 effortless plain-English spoken beats, and cuts a clean, zero-slop 9:16 and 16:9 kinetic typography reel.

---

## Step 1: Probe Host, Fetch Real Source Media & Verified Facts

1. Run `node skills/probe.mjs --json`.
2. If the input is a web URL (article, docs, blog, or landing page), fetch its real favicon, `og:image`, and DPR=2 screenshot FIRST:
   ```bash
   node skills/media-fetch.mjs --url "<target-url>" --out public/media --json
   ```
   - **Access Gate Rule:** If `media-manifest.json` reports `blockedByChallenge: true` (CAPTCHA, Cloudflare Turnstile, or login wall), STOP and report the block to the user. Never bypass anti-bot protections.
3. Ingest verified source facts by input type:
   - **Article / Technical Docs URL:** Extract `<title>`, canonical domain, key headings, real numbers, and main takeaways (strip nav/footer chrome).
   - **arXiv Paper URL or ID (`arxiv.org/abs/...` or `YYMM.NNNNN`):** Fetch real title, authors, year, and abstract directly from arXiv (`https://export.arxiv.org/api/query?id_list=<id>`).
   - **Solana Transaction or Public Address:** Query public Solana mainnet JSON-RPC (`https://api.mainnet-beta.solana.com`) via `getTransaction` (`maxSupportedTransactionVersion: 0`) or `getBalance` + `getSignaturesForAddress` for real slot, fee, SOL balance/delta, and status.
   - **Raw Text / Notes:** Distill directly without inventing outside numbers.
4. **Zero-Hallucination Rule:** Every number, claim, quote, paper result, or transaction detail MUST trace directly to the fetched source.

---

## Step 2: Distill Into 6-7 Normie-Clear Spoken Beats (45-60s)

Write `voice/script.json` with short, punchy 8-14 word spoken sentences — one crisp idea per beat, zero academic bloat or dev jargon, zero emojis. Clean kickers only (`THE HOOK`, `CONTEXT`, `KEY NUMBER`, `HOW IT WORKS`, `THE CATCH`, `BOTTOM LINE`, `SOURCE`) -- ZERO `01 /` prefixes:

1. **The Hook (`0-6s`):** The single most surprising or consequential takeaway from the source in plain English.
2. **Context (`6-13s`):** Who published it (paired with real favicon/`og:image` or arXiv badge) and why it matters today.
3. **Key Number / Proof (`13-22s`):** One oversized real figure, benchmark, or quoted line from the source.
4. **How It Works (`22-31s`):** Plain-English explanation of the core mechanism or argument.
5. **The Catch / Nuance (`31-40s`):** One concrete tradeoff, limitation, or contrast (`Before` vs `After`).
6. **Bottom Line (`40-49s`):** What a normal reader or builder should actually remember or do next.
7. **Source Card (`49-56s`):** Clean domain, paper ID, or transaction prefix with real favicon held steady for bookmarking.

Generate studio narration and procedural audio:
```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 104 --bars 28
```

---

## Step 3: Anti-Slop Kinetic Typography Craft (`skills/stage-template.tsx`)

Great kinetic typography comes from editorial restraint, scale contrast, and rhythm — NEVER chaotic neon animations:

- **Palette:** Deep obsidian `#0b0b0c` alternating cleanly with crisp warm paper `#f5f4ef` on 1-2 pivot beats for structural contrast, hairline `1px` rules, crisp geometric display sans + tabular monospace for figures, and at most one disciplined accent (`#e3b341` warm amber or `#58a6ff` editorial blue) strictly on focal numbers/words. ZERO neon purple/cyan gradients, ZERO rainbow glow borders, ZERO fake HUD reticles, ZERO emojis.
- **Grounded Real Source Visuals:** Feature the real downloaded `favicon` in the clean top source pill, and optionally integrate a subtle `FocusedCard` crop of `og-image` or `screenshot-desktop.png` on the Context beat so viewers immediately recognize the real source.
- **Four Clean Editorial Layouts:** Rotate cleanly across Big Stat Card (`140px+` tabular figure), Pull-Quote Card (2-3 crisp lines revealed clause-by-clause via `voice/words.json`), Split Contrast Card (`Before` / `After`), and Clean Source Attribution Card — maintaining >= 30% open breathing room on every frame.
- **Safe Zones & Zero Collision:** In `9:16` (`1080x1920`), keep all focal typography strictly inside `x: 90..990`, `y: 260..1460`. On beats where the large display typography IS the verbatim spoken text, hide duplicate bottom `WordSyncedCaptions` so text never doubles up or collides.
- **Calm Motion & Audio:** Wrap in `Stage` with `CAMERA_EASE` (`0.65, 0, 0.25, 1`), subtle `1.04x-1.08x` drift, hold every card `>= 1.5s`, duck `sfx/bed.wav` `-12dB` via `createDuckedBedVolume`, `boom` on opening claim and big stat, `whoosh` on section cuts, `ding` on source close.

---

## Step 4: Mandatory Every-Scene Visual Inspection Gate & Dual Export

Render and visually inspect a PNG still for **EVERY distinct scene** in BOTH `9:16` and `16:9`:
- Confirm all display headlines, figures, and source pills sit strictly inside safe zones with zero edge clipping and zero orphan 1-word wraps.
- Confirm zero overlap between kinetic typography, real favicon/media frames, and captions.
- Confirm zero emojis, zero AI-slop HUD clutter, and 100% factual accuracy against the source.
- Export `out/tldrreel-9x16.mp4` (`1080x1920`, 30fps primary) and `out/tldrreel-16x9.mp4` (`1920x1080`, 30fps).
