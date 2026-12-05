---
name: repotour
description: Analyze any real GitHub repository's directory tree, entrypoints, avatars, and request/data flow to produce a calm, plain-English 2.5-3 minute architecture onboarding video with a "read these 5 files first" roadmap.
recipe: repotour
parent: skills/general.md
default_aspect: 16:9
target_duration: 150-180s
---

# RepoTour: 3-Minute Codebase Architecture & Onboarding Video

RepoTour turns any real GitHub repository into a calm, senior-engineer onboarding walkthrough that explains what the codebase does in plain English, traces how data actually moves through it, and gives new contributors the exact **5 files to read first**.

---

## Step 1: Probe Host, Fetch Real Avatars & Map the Real Repository

1. Run `node skills/probe.mjs --json`.
2. Fetch real repository avatar, repo social card, and top contributor avatars FIRST:
   ```bash
   node skills/media-fetch.mjs --github "<owner>/<repo>" --out public/media --contributors --json
   ```
3. Inspect the real repository via `gh api` (or shallow `git clone --depth 1` into a temp directory):
   ```bash
   gh api "repos/<owner>/<repo>"
   gh api "repos/<owner>/<repo>/git/trees/<default_branch>?recursive=1"
   gh api "repos/<owner>/<repo>/languages"
   ```
4. Read real manifest and entrypoint files (`package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `wrangler.jsonc`, `README.md`, main entrypoints, core domain modules, and tests).
5. **Zero-Guessing Rule:** Every file path, function name, route, and CLI command shown MUST exist verbatim in the repository.

---

## Step 2: Select the Exact "Read These 5 Files First" Roadmap

Pick the 5 highest-leverage real files in strict reading order so a newcomer understands 80% of the repo in 15 minutes:
1. **File 1 -- Front Door / Entrypoint:** Where execution or requests begin.
2. **File 2 -- Data Model / Contract:** Where core types, schemas, or state live.
3. **File 3 -- The Engine:** Where the primary business logic actually runs.
4. **File 4 -- Storage / UI / Integration:** How work reaches users or persistence.
5. **File 5 -- Tests & Build:** How to verify changes safely before opening a PR.

Extract 8-10 real representative code lines (with true line numbers) from each file so every walkthrough scene shows authentic code.

---

## Step 3: Clear Human Onboarding Script (2.5-3 Minutes)

Write `voice/script.json` with 9-10 calm, approachable staff-engineer beats (8-14 words per spoken sentence, explaining *why each file exists in plain English* instead of reciting directory counts or raw filenames). Clean kickers only (`ORIENTATION`, `THE MAP`, `HOW DATA FLOWS`, `FILE 1 OF 5`..`FILE 5 OF 5`, `RUN IT LOCALLY`, `READING ORDER`) -- ZERO `// 01 /` noise, zero emojis:

1. **Orientation (`0-12s`):** Repo name (with real GitHub avatar), what it does in one everyday sentence, and primary language/stack.
2. **The Map (`12-28s`):** Clean 4-5 folder overview showing where real code lives and which build/vendor directories to skip.
3. **How Data Flows (`28-48s`):** Clean animated 4-box architecture flow tracing one real user action end-to-end across actual modules.
4. **Files 1 through 5 (`48-148s`, ~20s each):** Highlight each file in the left explorer rail, display 8-10 real lines of code with focal line spotlighting, and explain its one core job in plain English.
5. **Run It Locally (`148-164s`):** Exact real install, dev, and test commands verified from `package.json` / `README.md`.
6. **Reading Order (`164-176s`):** All 5 file paths held cleanly on screen for bookmarking.

Generate narration and procedural bed:
```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 94 --bars 78
```

---

## Step 4: Anti-Slop Editor Workbench Composition (`skills/stage-template.tsx`)

- **Palette:** Clean VS Code Dark Modern surfaces (`#0f1115` editor, `#161920` sidebar rail, `#242936` active tab border, `#58a6ff` active file highlight, crisp monospace `>= 22px`). ZERO neon rainbow glows, ZERO sci-fi HUD corner brackets, ZERO fake CPU/churn gauges, ZERO emojis.
- **Strict Non-Overlap & Clipping Law:** Keep the left explorer rail cleanly bounded (`overflow: hidden`) with truncated paths, spotlight 2-4 focal code lines while dimming surrounding context to 55%, hold every code excerpt `>= 3.5s`, and keep `Stage` camera calm (`CAMERA_EASE`, max `1.08x` gentle push-in).
- **Audio Mix:** Narration at `-16 LUFS`, `sfx/bed.wav` ducked `-14dB` via `createDuckedBedVolume`, soft `click` on tab switches, subtle `whoosh` on section changes.

---

## Step 5: Mandatory Every-Scene Visual Inspection Gate & Export

Render and visually inspect a PNG still for **EVERY distinct scene** (orientation, tree map, data-flow diagram, all 5 file panes, local run card, final 5-file roadmap):
- Confirm zero horizontal code clipping, zero overlapping explorer labels/badges, and sharp real GitHub avatar rendering.
- Confirm `WordSyncedCaptions` sit safely below the editor pane without covering line numbers or active code highlights.
- Export `out/repotour-16x9.mp4` (`1920x1080`, 30fps) and optional vertical summary cut `out/repotour-9x16.mp4` (`1080x1920`).
