---
name: prwalk
description: Turn any real GitHub Pull Request URL into a crystal-clear dual-perspective (Reviewer + Author) walkthrough video grounded in real diffs and avatars, plus a copyable GitHub PR review comment in Markdown.
recipe: prwalk
parent: skills/general.md
default_aspect: 16:9
target_duration: 60-90s + PR comment Markdown
---

# PRWalk: Dual-View Author + Reviewer Code Review Walkthrough

PRWalk fetches a real GitHub Pull Request's metadata, file diffs, and author avatar, translates the change into clear high-level engineering storytelling (in **Reviewer** or **Author** perspective), highlights the exact lines that matter most, and emits a ready-to-post Markdown review comment.

---

## Step 1: Probe Host, Fetch Real PR Diffs & Real Avatars

1. Run `node skills/probe.mjs --json`.
2. Parse `https://github.com/<owner>/<repo>/pull/<number>`.
3. Fetch real repo/author avatars first:
   ```bash
   node skills/media-fetch.mjs --github "<owner>/<repo>" --out public/media --json
   ```
   Also download the PR author's real `user.avatar_url` if different from the repo owner.
4. Fetch real PR metadata, per-file patches, and commits via `gh api` (or GitHub REST API with `User-Agent: PRWalk/1.0`):
   ```bash
   gh api "repos/<owner>/<repo>/pulls/<number>"
   gh api "repos/<owner>/<repo>/pulls/<number>/files?per_page=100"
   gh api "repos/<owner>/<repo>/pulls/<number>/commits?per_page=50"
   ```
5. Never invent patch lines, file paths, or line counts. Quote real lines directly from `files[].patch`.

---

## Step 2: Classify Risk & Plain-English Scope

Analyze every changed file deterministically before scripting:
- **Risk Tiers:**
  - `HIGH`: auth/session/JWT/OAuth, SQL/schema/migrations, permissions/CORS/security headers, crypto/secrets, billing/payments, CI permissions, breaking public API changes.
  - `MEDIUM`: shared core modules, routers, state machines, worker bindings, build configs, dependency upgrades.
  - `LOW`: tests, docs, styling tweaks, static copy.
- **Plain-English Summary First:** Explain *what behavior changes for users or the system* in one crisp sentence BEFORE diving into files. Ban dry jargon dumps like `"Modified 6 files across core (3), lib (2), config (1)"`.
- **Dual Perspective:**
  - **Reviewer View (default):** Leads with the highest-risk files, edge cases to double-check, missing test coverage, and exact reading order.
  - **Author View:** Leads with why this PR exists, how the new flow works end-to-end, key trade-offs, and what was verified.

---

## Step 3: Emit Copyable GitHub PR Comment (`out/pr-comment.md`)

Generate a clean, zero-emoji Markdown file ready for `gh pr comment` or pasting directly on GitHub:
- **What Changed (Plain English):** 2-3 clear sentences anchored in the real diff.
- **Risk & Blast Radius Table:** File path, risk tier, real `+ / -` lines from the API, and one-line focus note.
- **Check These First:** 3-5 concrete review questions pointing to exact files and symbols from the patch.
- **Reading Order:** Numbered sequence starting with contracts/schemas before call sites.

---

## Step 4: Script, Narration, SFX & Anti-Slop Diff Composition

Write `voice/script.json` (6-7 tight spoken beats, 8-14 words per sentence, one clear idea per shot, clean kickers like `THE CHANGE`, `BLAST RADIUS`, `KEY DIFF`, `TEST CHECK`, `VERDICT` -- ZERO `01 /` prefixes, zero emojis):
1. **The Change (`0-9s`):** PR title, author (with real circular avatar), repo, and plain-English explanation of what this PR actually does.
2. **Blast Radius (`9-19s`):** Real files touched, real `+add / -del` counts from the PR API, and highest-risk area flagged cleanly.
3. **Key Diff 1 (`19-35s`):** Real syntax-highlighted unified diff excerpt (10-12 lines max, unchanged context dimmed to 55%, focal 2-4 lines clearly highlighted).
4. **Key Diff 2 (`35-50s`):** Second critical contract or logic change from the real patch.
5. **Test & Edge-Case Check (`50-62s`):** Real test file updates or concrete edge cases for the reviewer to verify.
6. **Merge Verdict (`62-72s`):** Crisp 3-step reading order and next action.

Generate audio:
```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 96 --bars 36
```

Compose with `skills/stage-template.tsx`:
- **Palette:** Clean GitHub PR dark diff (`#0d1117` canvas, `#161b22` card, `rgba(46,160,67,0.16)` additions, `rgba(248,81,73,0.16)` deletions, crisp monospace `>= 22px`). Zero neon purple/cyan, zero sci-fi HUD brackets, zero emojis.
- **Strict Non-Overlap & Hold Law:** Clip every code pane cleanly inside its container, truncate long file paths cleanly from the left (`.../path/file.ts`), measure risk badges (`HIGH`/`MED`/`LOW`) before positioning filenames, hold every diff card `>= 3.0s`, and keep `Stage` camera calm (`CAMERA_EASE`, max `1.08x` push-in).

---

## Step 5: Mandatory Every-Scene Visual Inspection Gate & Export

Render and visually inspect a PNG still for **EVERY distinct scene** (PR header, blast radius list, both real diff panes, test check, merge verdict):
- Confirm zero text colliding with risk badges, avatars, or line numbers, and zero horizontal line clipping.
- Confirm `WordSyncedCaptions` never overlap diff lines or file headers.
- Confirm `out/pr-comment.md` matches every real stat shown on screen.
- Export `out/prwalk-16x9.mp4` (`1920x1080`, 30fps) and optional `out/prwalk-9x16.mp4` (`1080x1920`).
