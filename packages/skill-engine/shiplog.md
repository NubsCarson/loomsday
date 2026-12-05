---
name: shiplog
description: Generate a crisp, plain-English 45-60 second daily or weekly team ship-log recap video from real GitHub commits, merged PRs, and real contributor avatars using gh and media-fetch.mjs.
recipe: shiplog
parent: skills/general.md
default_aspect: 16:9
target_duration: 45-60s
---

# ShipLog: GitHub Repo Daily / Weekly Team Ship-Log Video

ShipLog turns real repository activity over the last 24 hours, 7 days, 14 days, or 30 days into an effortless, human-readable team recap video grounded in real GitHub avatars, real commit milestones, and plain-English outcomes.

---

## Step 1: Probe Hardware, Fetch Real GitHub Data & Real Avatars

1. Run `node skills/probe.mjs --json` to lock `voiceTier`, `videoEncoder`, `remotionConcurrency`, and confirm `gh` availability.
2. Download the real repository avatar, repo OpenGraph social preview, and top contributor avatars FIRST:
   ```bash
   node skills/media-fetch.mjs --github "<owner>/<repo>" --out public/media --contributors --json
   ```
3. Fetch real repository activity via `gh api` (or `https://api.github.com/...` with `User-Agent: ShipLog/1.0`):
   ```bash
   gh api "repos/<owner>/<repo>"
   gh api "repos/<owner>/<repo>/commits?since=<SINCE_ISO>&per_page=50"
   gh api "repos/<owner>/<repo>/pulls?state=closed&sort=updated&direction=desc&per_page=25"
   ```
4. **Zero-Fabrication Rule:**
   - NEVER invent `+24 -5` line-change deltas when using the commits list endpoint! Only display line additions/deletions if you actually fetched `/commits/<sha>` or `/pulls/<n>/files`.
   - NEVER render giant empty filler cards for zero-value metrics (for example, do not show a big `0 MERGED PRS` box if commits landed straight to `main`). Show only real, meaningful activity.
   - If the chosen timeframe has 0 commits, expand honestly to the latest 10 commits and state the real date range.

---

## Step 2: Normie-First Plain-English Ship Stories

Translate raw git commit logs into crisp, high-level stories that a founder, PM, designer, or engineer immediately understands:
- **BANNED robotic log dumps:** NEVER write `"Primary focus areas: core (4), frontend (1), readme (1)"` or `"Activity clustered around core, led by..."`.
- **REQUIRED plain-English framing:** Group related commits into 2-3 clear human takeaways ("Sharper sharing previews", "Faster mobile navigation", "Cleaner dark-mode prompt box") backed by real commit headlines and real contributor handles/avatars.
- Keep kickers clean and human (`THE RECAP`, `WHAT CHANGED`, `HIGHLIGHTS`, `WHO SHIPPED`, `NEXT UP`) -- ZERO `01 /` or `// 01 /` prefixes.

Write `voice/script.json` with 5-6 short, natural spoken beats (8-14 words per sentence, one clear idea per shot, zero emojis):
1. **The Recap (`0-7s`):** Repo name (with real GitHub avatar), timeframe, and the one-sentence headline of what shipped.
2. **Shipped Highlight 1 (`7-17s`):** The single most visible improvement users or teammates will notice, in plain English.
3. **Shipped Highlight 2 (`17-27s`):** The second real milestone with clean commit attribution (real SHA pill + non-overlapping truncated message).
4. **Shipped Highlight 3 (`27-37s`):** Third meaningful fix, polish, or speed win (or omit and tighten to 45s if fewer than 3 real themes exist).
5. **Who Shipped (`37-46s`):** Real contributor avatars and handles with actual commit counts.
6. **Clean Closer (`46-52s`):** Simple summary and repository link.

---

## Step 3: Generate Narration and Procedural SFX

```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 100 --bars 26
```

Verify `voice/lines.json` (`-16 LUFS`, `48000 Hz`) and `voice/words.json` before wiring scene durations.

---

## Step 4: Anti-Slop GitHub-Skin Composition (`skills/stage-template.tsx`)

- **Palette:** Clean dark GitHub editorial surfaces (`#0d1117` canvas, `#161b22` cards, `#30363d` 1px hairlines, `#f0f6fc` text, `#58a6ff` subtle link/pill accent, `#3fb950` shipped indicator). Zero neon purple/cyan gradients, zero sci-fi HUD corner brackets, zero fake cadence grids, zero emojis.
- **Real Media First:** Display the real circular GitHub avatar (`public/media/avatar.*`) in the header and real contributor avatars (`public/media/contributor-*.png`) next to author names.
- **Strict Non-Overlap Layout Law:** Inside every commit row, clip strictly to card bounds, measure the 7-char SHA pill width first (`pillW`), place the commit title at `pillX + pillW + 14`, set explicit left alignment, and truncate cleanly to `cardRight - textX - 24` so a commit headline NEVER overlaps a SHA pill or clips off the left/right edge.
- **Calm Camera & Audio:** Single gentle `1.08x-1.12x` push-in via `Stage` + `CAMERA_EASE` (`0.65, 0, 0.25, 1`), hold every card `>= 1.8s`, duck `sfx/bed.wav` `-12dB` under narration via `createDuckedBedVolume`, soft `whoosh` on cuts, `ding` on milestone highlights.

---

## Step 5: Mandatory Every-Scene Visual Inspection Gate & Export

Render and visually inspect a PNG still for **EVERY distinct scene** in the ShipLog timeline (especially the commit list and contributor cards):
- Confirm ZERO text overlapping SHA pills or avatars.
- Confirm ZERO left/right edge clipping on headers, commit headlines, or kickers.
- Confirm real GitHub avatar rendered sharply (no broken placeholder circle).
- Confirm ZERO robotic directory-count jargon, ZERO `// 01 /` noise, ZERO fake `+24 -5` deltas, ZERO empty `0` boxes, and ZERO emojis.
- Export `out/shiplog-16x9.mp4` (`1920x1080`, 30fps) and optional `out/shiplog-9x16.mp4` (`1080x1920`, 30fps).
