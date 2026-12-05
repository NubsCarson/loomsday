---
name: releasecast
description: Convert a real GitHub release tag or commit range into a customer-facing 40-55 second "What's New" changelog video grounded in real avatars/UI captures, plus a reusable GitHub Action workflow YAML.
recipe: releasecast
parent: skills/general.md
default_aspect: 16:9
target_duration: 40-55s + GitHub Action YAML
---

# ReleaseCast: Customer-Facing "What's New" Changelog Video + GitHub Action

ReleaseCast translates raw developer release notes and git tag diffs into a crisp, customer-facing "What's New" video that real users actually want to watch — plus a drop-in `.github/workflows/releasecast.yml` workflow for automated release cuts on every published tag.

---

## Step 1: Probe Host, Fetch Real Release Data & Real Visuals

1. Run `node skills/probe.mjs --json`.
2. Download the real repository/org avatar and repo social card (and if the project has a live website/app URL, also capture its real DPR=2 screenshot + favicon):
   ```bash
   node skills/media-fetch.mjs --github "<owner>/<repo>" --out public/media --json
   # Optional when live product homepage/demo URL exists:
   node skills/media-fetch.mjs --url "<product-url>" --out public/media --json
   ```
3. Fetch the real latest release (or specific tag + tag comparison) via `gh api` (or GitHub REST API with `User-Agent: ReleaseCast/1.0`):
   ```bash
   gh api "repos/<owner>/<repo>/releases/latest"
   gh api "repos/<owner>/<repo>/releases/tags/<tag>"
   gh api "repos/<owner>/<repo>/compare/<prev_tag>...<tag>"
   ```
4. If the repository has no formal GitHub Release yet, pull the latest tag or recent default-branch commits and state the real tag/commit range transparently. Never invent features or fake version numbers.

---

## Step 2: Translate Dev Commits into Plain-English Customer Outcomes

Users do not care about internal refactors. Translate real release notes into clear human value:
- **BANNED dev-speak:** NEVER say `"Refactored audioBuffer pipeline and normalized schema bindings"` or `"core (7), utils (4)"`.
- **REQUIRED user outcome:** Say `"Exports now finish twice as fast with zero audio dropouts."`
- Organize into 3 crisp buckets:
  - **Headline Upgrades (2 items):** Concrete user-visible capabilities.
  - **Speed & Reliability Polish (1-2 items):** Real bug fixes or latency improvements.
  - **How to Upgrade:** Exact version tag (`vX.Y.Z`) and one-line install/update command (or live URL).

Write `voice/script.json` with 5-6 short spoken beats (8-14 words per sentence, one clear idea per shot, zero hype fluff, zero emojis). Clean kickers only (`NEW RELEASE`, `HEADLINE FEATURE`, `ALSO NEW`, `POLISH`, `UPGRADE`) -- ZERO `01 /` prefixes:
1. **New Release (`0-6s`):** Product name (with real avatar/favicon), version tag, and the single-sentence release theme.
2. **Headline Feature (`6-17s`):** Biggest new capability explained in plain English (with real `FocusedCard` UI capture if available).
3. **Also New (`17-28s`):** Second major upgrade and why users asked for it.
4. **Speed & Fixes (`28-38s`):** Concrete reliability or performance wins shipped in this tag.
5. **Upgrade Now (`38-46s`):** Exact one-line upgrade command or live link, cleanly centered.
6. **Release Closer (`46-52s`):** Version badge, release date, and changelog link.

Generate audio:
```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 98 --bars 26
```

---

## Step 3: Anti-Slop Linear-Style Changelog Composition (`skills/stage-template.tsx`)

- **Palette:** Disciplined monochrome editorial skin (`#0a0a0c` canvas, `#131316` cards, `1px solid rgba(255,255,255,0.09)` borders, crisp off-white typography `#f4f4f6`, single muted steel/indigo version pill `#6e7bf2`). ZERO neon gradients, ZERO HUD corner brackets, ZERO emojis.
- **Generous Breathing Room & Non-Overlap:** Keep at least 30% clean negative space per card, clip text strictly inside containers, measure version pills before placing release titles, and hold every changelog card `>= 2.0s`.
- **Calm Camera & Audio:** Single gentle `1.08x` drift via `Stage` + `CAMERA_EASE` (`0.65, 0, 0.25, 1`), `sfx/bed.wav` ducked `-12dB` via `createDuckedBedVolume`, soft `whoosh` on transitions, `ding` on upgrade/feature landmarks, `WordSyncedCaptions` clear of cards.

---

## Step 4: Emit Drop-In GitHub Action (`out/releasecast.yml`)

Output a clean, ready-to-commit `.github/workflows/releasecast.yml` workflow pinned to Node 22+ with minimal `contents: read` permissions:
- Triggers on `release: types: [published]` and `workflow_dispatch`.
- Checks out repo, runs `node skills/probe.mjs --json` and `node skills/media-fetch.mjs --github "${{ github.repository }}" --out public/media`, fetches real release metadata via `gh api` using `${{ github.token }}`, generates the changelog script + procedural SFX, and uploads the release kit (or renders MP4 on GPU runner) as a workflow artifact.

---

## Step 5: Mandatory Every-Scene Visual Inspection Gate & Export

Render and visually inspect a PNG still for **EVERY distinct scene** in BOTH 16:9 and 9:16:
- Confirm version pill, release headline, feature cards, and upgrade command have zero overlap, zero clipping, and crisp readability.
- Confirm real avatar/favicon/UI media loaded cleanly with zero broken placeholders.
- Export `out/releasecast-16x9.mp4` (`1920x1080`, 30fps) and `out/releasecast-9x16.mp4` (`1080x1920`, 30fps).
