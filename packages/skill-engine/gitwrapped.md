---
name: gitwrapped
description: Fetch real GitHub commit history, timestamps, languages, commit-message habits, and real avatar via gh and media-fetch.mjs to cut a punchy 25-30 second thermal Commit Receipt / Roast video.
recipe: gitwrapped
parent: skills/general.md
default_aspect: 9:16
target_duration: 25-30s
---

# GitWrapped: Viral 25-Second Commit Receipt / Roast Video

GitWrapped turns any real GitHub username or `owner/repo` into an iconic monochrome thermal-paper Commit Receipt video (9:16 primary, 16:9 secondary) grounded 100% in real GitHub history, real avatar, real commit timestamps, and verbatim commit messages.

---

## Step 1: Probe Host, Fetch Real Avatar & Real GitHub Telemetry

1. Run `node skills/probe.mjs --json`.
2. Download the real GitHub user/org avatar (and repo preview if `owner/repo`) FIRST:
   ```bash
   node skills/media-fetch.mjs --github "<user-or-owner/repo>" --out public/media --json
   ```
3. Fetch real activity via `gh api` (or GitHub REST API with `User-Agent: GitWrapped/1.0`):
   - **User handle:**
     ```bash
     gh api "users/<user>"
     gh api "users/<user>/repos?sort=updated&per_page=30"
     gh api "users/<user>/events/public?per_page=100"
     ```
   - **Repository:**
     ```bash
     gh api "repos/<owner>/<repo>"
     gh api "repos/<owner>/<repo>/commits?per_page=100"
     gh api "repos/<owner>/<repo>/contributors?per_page=10"
     ```
4. Extract real, verifiable stats directly from the API payload:
   - Total stars across public repos, top 3 languages, flagship repository.
   - Late-night ("goblin hour") commit ratio (`00:00-05:00`), peak shipping hour, weekend commit percentage.
   - Verbatim commit-message habits: exact counts of real messages matching `fix`, `wip`, `update`, `final`, `typo`, `cleanup`, `oops`, plus the funniest/shortest real commit message quoted verbatim.
   - **Zero-Fabrication Rule:** NEVER invent commit quotes, fake line deltas, or inflated numbers. If public push events are sparse, analyze commits from the user's top updated public repo and state it honestly.

---

## Step 2: Punchy Normie-Readable 25-30 Second Receipt Script

Choose tone (`roast` default or `hype`) and write 5 crisp, funny, plain-English spoken lines in `voice/script.json` (8-14 words per beat, ~20-25s total audio, zero robotic telemetry jargon, zero emojis). Clean kickers only (`THE RECEIPT`, `NIGHT SHIFT`, `EXHIBIT A`, `THE STACK`, `THE VERDICT`) -- ZERO `01 /` prefixes:

1. **The Receipt (`0-5s`):** Handle/repo name with real monochrome-framed avatar and sharp one-line diagnosis.
2. **Night Shift (`5-11s`):** Real late-night commit ratio or weekend coding habit anyone immediately gets ("Four in ten commits landed after midnight").
3. **Exhibit A (`11-18s`):** Quote 1-2 real verbatim commit messages and real cliche count ("Twelve commits just named `fix`").
4. **The Stack (`18-23s`):** Top languages, real star total, and flagship project.
5. **The Verdict (`23-28s`):** Iconic single-stamp developer archetype printed at the bottom of the receipt.

Generate studio narration and procedural SFX:
```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 108 --bars 16
```

---

## Step 3: Anti-Slop Thermal Receipt Craft (`skills/stage-template.tsx`)

- **Palette:** Crisp warm thermal paper (`#f6f4ee` serrated-edge receipt card resting on a matte `#0b0b0c` desk surface, `#141416` jet-black monospace ink, crisp dashed dividers, single restrained crimson ink stamp `#c83232` for the final archetype). ZERO neon purple/cyan, ZERO fake HUD reticles, ZERO emojis.
- **Real Avatar Header:** Render the real circular GitHub avatar (`public/media/avatar.*`) cleanly in the receipt header above the `@handle`.
- **Strict Column Alignment Law:** Clip all text strictly inside the receipt paper margins (`padding: 36px`), measure right-aligned value widths first, and truncate left labels cleanly (`labelMaxW = innerW - valueW - 20`) so receipt items and numbers NEVER collide or wrap clumsily.
- **Calm Feed & Audio:** Advance the receipt smoothly with `CAMERA_EASE` (`0.65, 0, 0.25, 1`), hold every printed section `>= 1.6s`, fire tactile `key0..3` ticks on item print, `boom` (`vol: 0.44`) when the ink stamp hits, `ding` (`vol: 0.22`) on the total, `sfx/bed.wav` ducked `-12dB` via `createDuckedBedVolume`.

---

## Step 4: Mandatory Every-Scene Visual Inspection Gate & Export

Render and visually inspect a PNG still for **EVERY distinct scene** in BOTH 9:16 and 16:9:
- Confirm right-aligned receipt columns never overlap left labels and zero text clips past the paper border.
- Confirm real GitHub avatar and verbatim commit quotes are sharp and readable at mobile scale.
- Confirm `WordSyncedCaptions` sit safely below or beside the receipt without obscuring active print lines.
- Export `out/gitwrapped-9x16.mp4` (`1080x1920`, 30fps primary) and `out/gitwrapped-16x9.mp4` (`1920x1080`, 30fps).
