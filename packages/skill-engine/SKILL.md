---
name: cinema-studio-skill
description: Universal hardware-detecting studio video production and VibeStack formal-methods build skill. Probes host GPU, RAM, OS, toolchain, and agent host, captures real live screenshots, favicons, og:images, GitHub avatars, and API data, writes normie-clear plain-English storytelling, synthesizes WER-verified narration and procedural 48kHz SFX, enforces a strict anti-slop visual manifesto, and mandates an every-scene visual inspection gate before final 16:9 and 9:16 MP4 export.
version: 2.0.0
compatibility: Antigravity, Claude Code, Codex, Cursor, Windsurf, OpenClaw
---

# Universal Hardware-Detecting Cinema & VibeStack Agent Skill

You are executing the **Universal Cinema Studio** production pipeline. Every deliverable must meet studio editorial standards: grounded in real captured media and real data, written in plain English that a smart non-technical viewer gets immediately, voiced with crisp hardware-matched narration, free of AI-slop visual clutter, zero emojis anywhere, and visually inspected on **every distinct scene** before final MP4 delivery.

Bundled executable assets in `skills/`:
- `skills/probe.mjs` -- Zero-dependency OS/GPU/VRAM/toolchain/agent-host detector (`node skills/probe.mjs --json`).
- `skills/media-fetch.mjs` -- Zero-dependency real media and DPR=2 screenshot fetcher (`node skills/media-fetch.mjs --url <url> --out public/media` or `--github <owner/repo|user> --out public/media`). Downloads real favicons, `og:image`s, GitHub user/org avatars, repo social previews, and crisp headless Chromium `2880x1620` screenshots.
- `skills/voice-auto.py` -- Hardware-adaptive neural narration generator (Qwen3-TTS on NVIDIA GPU -> `mlx-audio` on Apple Silicon -> `kokoro-onnx` on CPU -> `edge-tts` MultilingualNeural (`en-US-AndrewMultilingualNeural` default; presets `andrew`, `brian`, `emma`, `ava`, `ryan`) -> opt-in OpenAI `gpt-4o-mini-tts` / ElevenLabs) with multi-take Whisper WER selection, BS.1770 `-16 LUFS` @ 48kHz normalization, and `lines.json` / `words.json` output. Robotic OS TTS (Windows SAPI, `espeak`, `pyttsx3`, macOS `say`) is strictly banned.
- `skills/sfx.mjs` -- Deterministic zero-dependency procedural 48kHz stereo WAV SFX + ambient music bed synthesizer (`boom`, `whoosh`, `whoosh2`, `key0..3`, `click`, `pop`, `send`, `tapestop`, `ding`, `bed`).
- `skills/stage-template.tsx` -- Reusable Remotion calm camera (`Stage`, `rectAt`, `CAMERA_EASE`), `RecFrame`, `FocusedCard`, `WordSyncedCaptions`, `pw`/`pwInv`, and `createDuckedBedVolume`.
- `skills/<recipe>.md` -- 10 dedicated per-tool production specifications.

---

## Step 1: Probe Hardware, Toolchain, and Agent Host

If `skills/probe.mjs` is not already in your working directory, download the bundled helpers from the same origin where you read this `SKILL.md` (`<origin>/skills/probe.mjs`, `<origin>/skills/media-fetch.mjs`, `<origin>/skills/voice-auto.py`, `<origin>/skills/sfx.mjs`, `<origin>/skills/stage-template.tsx`, and the matching `<origin>/skills/<recipe>.md`) into `./skills/` first.

Always run the environment probe first so every downstream step picks the right voice backend, encoder, concurrency, and minimal install path:

```bash
node skills/probe.mjs --json
```

Read `profile` and `missingDeps` from the JSON output and lock your execution plan:

| Priority | `profile.voiceTier` | Detected Hardware | Neural TTS Engine | ASR / Word Alignment |
| --- | --- | --- | --- | --- |
| 1 | `cuda-qwen3-tts` | NVIDIA CUDA GPU >= 8 GB VRAM | `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` (bf16, 4 takes) | `openai/whisper-large-v3-turbo` (fp16) |
| 2 | `mlx-kokoro` / `mlx-audio` | Apple Silicon (`darwin/arm64`) >= 16 GB RAM | `mlx-audio` (`Kokoro-82M-bf16` / Qwen3 MLX) | `mlx-whisper` (`whisper-large-v3-turbo`) |
| 3 | `cpu-kokoro` | CPU-only or < 8 GB VRAM | `kokoro-onnx` (CPU neural) -> `edge-tts` MultilingualNeural (`en-US-AndrewMultilingualNeural` default; `andrew`, `brian`, `emma`, `ava`, `ryan`) | `faster-whisper` (`base.en`, int8) |
| 4 | `cloud-api` | Explicit opt-in + API key set | OpenAI `gpt-4o-mini-tts` or ElevenLabs (`eleven_multilingual_v2`) | `faster-whisper` (`base.en`, int8) |

**Strict Neural Voice Quality Rule (Robotic OS TTS Banned):**
- **NEVER** use robotic operating-system TTS engines in rendered studio videos: **Windows SAPI (`System.Speech.Synthesis`, Microsoft David/Zira/Mark), `espeak` / `espeak-ng`, `pyttsx3`, and macOS `say` are strictly BANNED.**
- Every hardware tier MUST render narration through `skills/voice-auto.py` using neural speech (`Qwen3-TTS` -> `mlx-audio` -> `kokoro-onnx` -> `edge-tts` MultilingualNeural -> opt-in OpenAI `gpt-4o-mini-tts` / ElevenLabs), loudness-normalized to `-16 LUFS` @ 48kHz PCM.

Video encoding profile selected automatically by `probe.mjs`:
- NVIDIA GPU: `h264_nvenc`, Remotion `--gl=angle`, concurrency capped cleanly at `<= 6`.
- Apple Silicon / macOS: `h264_videotoolbox`, Remotion `--gl=angle`.
- Linux/Windows CPU-only: `libx264` (`-crf 18 -preset medium`), Remotion `--gl=swangle`.

Install ONLY what is actually listed in `missingDeps` for the chosen recipe. Do not reinstall tools already detected as `installed: true`, and never print secret values from `ELEVENLABS_API_KEY`, `OPENAI_API_KEY`, or `GITHUB_TOKEN`.

---

## Step 2: Select and Read the Recipe Spec

Match the user's request to one of the 10 recipes and read its full spec file before writing any capture or composition code:

| Recipe | Spec File | Input | Primary Data & Real Media Source | Default Aspect | Target Runtime |
| --- | --- | --- | --- | --- | --- |
| `vibedrop` | `skills/vibedrop.md` | 1-sentence app idea | VibeStack (`https://vibestack.fun/SKILL.md`) formal-methods build + real `pnpm check` & live app capture | 16:9 | Build + 35s promo |
| `shiplog` | `skills/shiplog.md` | GitHub `owner/repo` | `gh api` commits/PRs + `media-fetch.mjs --github` real avatars & repo preview | 16:9 | 45-60s |
| `launchcut` | `skills/launchcut.md` | Live app URL | `media-fetch.mjs --url` + Playwright DPR=2 real browser screencast | 16:9 + 9:16 | 30-40s |
| `prwalk` | `skills/prwalk.md` | GitHub PR URL | `gh api` real PR patch hunks + author/repo avatars + Reviewer/Author views | 16:9 | 60-90s + PR comment |
| `chalkboard` | `skills/chalkboard.md` | Topic, paper, or docs URL | Verified source facts -> clean animated SVG/Canvas diagrams | 16:9 | 60-120s |
| `roastpage` | `skills/roastpage.md` | Startup / landing page URL | `media-fetch.mjs --url --mobile` real DPR=2 screenshots + DOM/copy audit | 16:9 + 9:16 | 35-50s |
| `gitwrapped` | `skills/gitwrapped.md` | GitHub handle or `owner/repo` | `gh api` real commits & timestamps + real GitHub avatar -> thermal receipt | 9:16 + 16:9 | 25-30s |
| `releasecast` | `skills/releasecast.md` | GitHub repo or release tag | `gh api` real tag/release diff + real avatar/UI proof + GitHub Action YAML | 16:9 | 40-55s + workflow YAML |
| `repotour` | `skills/repotour.md` | GitHub `owner/repo` | Real git tree, entrypoints, avatars, "read these 5 files first" tour | 16:9 | 150-180s |
| `tldrreel` | `skills/tldrreel.md` | Article, docs, arXiv, Solana tx, or text | `media-fetch.mjs --url` favicon/og:image/screenshot + verified source facts | 9:16 + 16:9 | 45-60s |

---

## Step 3: Real Media & Visuals First (Zero Fake Wireframes)

Ground EVERY video in authentic pixels, icons, avatars, or domain-accurate vector geometry. Never draw fake placeholder dashboards, synthetic browser wireframes, or invented statistics.

1. **Fetch Real Static Media First (`skills/media-fetch.mjs`):**
   - For any live website or web app URL (`launchcut`, `roastpage`, `tldrreel`, `vibedrop` promo):
     ```bash
     node skills/media-fetch.mjs --url "<target-url>" --out public/media --mobile --json
     ```
     This downloads the real `favicon`, real `og:image`, and crisp DPR=2 desktop (`2880x1620`) and mobile (`780x1688`) screenshots into `public/media/` alongside `media-manifest.json`. Use `--allow-local` only when capturing a local dev server such as `http://127.0.0.1:<port>`.
   - For any GitHub user or repository (`shiplog`, `prwalk`, `gitwrapped`, `releasecast`, `repotour`):
     ```bash
     node skills/media-fetch.mjs --github "<owner/repo-or-user>" --out public/media --contributors --json
     ```
     This downloads the real user/org `avatar`, GitHub repo `repo-og.png`, and real contributor avatars into `public/media/`.
   - **Access Gate Rule:** If `media-manifest.json` reports `blockedByChallenge: true` (CAPTCHA, Cloudflare Turnstile, bot interstitial, or login wall), STOP immediately and report the block to the user. Never attempt to bypass anti-bot protections.

2. **Real Interactive Capture for Live Product Flows (`launchcut`, `vibedrop` promo):**
   - Launch Playwright Chromium at `viewport: { width: 1440, height: 810 }`, `deviceScaleFactor: 2` (`2880x1620`), `--hide-scrollbars`, `--force-device-scale-factor=2`.
   - Inject a clean visible cursor SVG + subtle click ripple overlay (headless Chromium hides the OS cursor).
   - Record JPEG frame sequences via CDP `Page.startScreencast({ format: 'jpeg', quality: 95, maxWidth: 2880, maxHeight: 1620, everyNthFrame: 1 })`.
   - Save `times[]`, named interaction `marks` (`typeStart`, `typeEnd`, `submit`, `resultReady`), and element `boundingBox()` rectangles to `public/rec/state.json`.
   - Play frames in Remotion with `RecFrame` and isolate focal UI cards cleanly via `FocusedCard` so noisy secondary buttons never leak into frame.

3. **Real Data Only (Zero Invented Numbers):**
   - Prefer authenticated `gh api`; fall back cleanly to public GitHub REST API (`https://api.github.com/...`) with a clean tool `User-Agent`.
   - Never fabricate `+24 -5` line-change deltas when a commit-list endpoint does not include line counts. Never draw giant empty cards for zero-value metrics (e.g. a huge `0 MERGED PRS` box); omit zero-value filler and feature what actually happened.

4. **Real Neural Narration & Procedural Audio (Zero Robotic OS TTS):**
   - Generate multi-take WER-verified neural narration at `-16 LUFS` @ 48kHz PCM + word-level timestamps (`lines.json` and `words.json`) using canonical studio voice presets (`andrew`, `brian`, `emma`, `ava`, `ryan`, defaulting to `en-US-AndrewMultilingualNeural` on `edge-tts`):
     ```bash
     python skills/voice-auto.py --script voice/script.json --voice andrew --out-dir voice --takes 4
     ```
   - Priority cascade is enforced automatically: `Qwen3-TTS` (NVIDIA GPU) -> `mlx-audio` (Apple Silicon) -> `kokoro-onnx` (CPU neural) -> `edge-tts` MultilingualNeural -> opt-in OpenAI `gpt-4o-mini-tts` / ElevenLabs. **NEVER substitute Windows SAPI, `espeak`, `pyttsx3`, or macOS `say`.**
   - Generate deterministic royalty-free 48kHz stereo SFX and ambient bed:
     ```bash
     node skills/sfx.mjs --out public/sfx --bpm 100 --bars 24
     ```

---

## Step 4: Normie-First Storytelling & Strict Anti-Slop Visual Manifesto

Every script and Remotion composition built with `skills/stage-template.tsx` must pass both editorial and visual discipline checks:

### A. Normie-First High-Level Storytelling
- **Write for a smart non-technical human, not a log parser.** Explain *what actually changed and why anyone should care* in crisp plain English.
- **BANNED robotic dev jargon & log dumps:**
  - NEVER write `"Primary focus areas: core (4), frontend (1), readme (1), ops/docs (1)"` or `"Activity clustered around core, frontend, led by..."`.
  - INSTEAD write `"Eight updates shipped this month -- faster UI, cleaner sharing, and sharper ChatGPT prompts."`
- **Spoken beat rhythm:** 8-14 words per spoken sentence. **One clear idea per shot.** Every sentence must sound effortless when read aloud by neural TTS.
- **Clean editorial kickers:** Use plain short labels like `THE RECAP`, `WHAT CHANGED`, `THE VERDICT`, `THE RECEIPT`. NEVER use noisy numeric prefixes like `01 / SHIP VELOCITY` or `// 01 /`.

### B. Strict Anti-Slop Visual Manifesto
- **BANNED AI-slop aesthetics:**
  - ZERO neon purple/cyan/magenta gradients, rainbow glow borders, or glassmorphism haze.
  - ZERO fake sci-fi HUD corner brackets, targeting reticles, fake status LEDs, or decorative `// 01 /` monospace noise.
  - ZERO random extra techy meters, filler sparklines, or zero-value stat boxes nobody asked for.
  - ZERO emojis anywhere in narration, captions, UI cards, code comments, filenames, or documentation.
- **Required visual craft:**
  - Disciplined monochrome or authentic native single-accent palette (obsidian `#0b0b0c` / `#141416`, warm paper `#f6f5f0`, 1px hairlines `rgba(255,255,255,0.10)`, and at most one intentional functional accent).
  - Generous breathing room: at least 30% clean negative space per frame.
  - Crisp, legible typography: minimum `24px` body copy and `48px+` headlines at `1920x1080`.
  - **Zero Overlap & Zero Clipping Geometry Law:** Every card must clip strictly inside its bounds (`overflow: hidden` / canvas `ctx.clip()`), explicitly set alignment before drawing text, measure pill/badge widths BEFORE computing adjacent text `x` (`textX = pillX + pillWidth + 14`), and truncate cleanly to available width (`ellipsis` / `truncateToWidth`) so text NEVER collides with a badge or clips off a frame edge.
- **Calm Cinema Motion & Audio Hierarchy:**
  - Camera uses `CAMERA_EASE = Easing.bezier(0.65, 0, 0.25, 1)` and `rectAt()` (center-lerp + log-size lerp). At most one gentle `1.08x-1.20x` push-in per scene (`0.9s-1.2s`), zero whip-zooms, zero screen shake.
  - Hold every cut and readable card `>= 1.5s` (`MIN_HOLD_SEC = 1.5`); remap slow typing to `1.45x-1.55x` under a steady camera via `pw()` / `pwInv()`.
  - Voice narration is master at `-16 LUFS`; ambient bed (`sfx/bed.wav`) ducks `-10dB` to `-14dB` under voice via `createDuckedBedVolume`; tasteful SFX sit cleanly underneath (`volume 0.22-0.48`).
  - `WordSyncedCaptions` from `voice/words.json` (<= 4 words/chunk or punctuation) stay strictly inside safe margins and never cover primary media or UI controls.

---

## Step 5: Mandatory Every-Scene Visual Inspection Gate

Do NOT render final MP4 deliverables blindly. Before running the full encode, render a PNG still for **EVERY distinct scene** in the composition (minimum 1 mid-scene still per scene, at least 6 stills across the timeline, for BOTH 16:9 and 9:16 when producing dual-aspect masters) using `@remotion/renderer` (`renderStill` at `scale: 0.5` or `1.0`).

Visually inspect **EVERY single rendered scene PNG** against this zero-tolerance checklist:
1. **Zero Text/Pill Overlap:** No headline, commit message, label, or caption collides with a SHA pill, avatar, button, border, or another line of text.
2. **Zero Edge Clipping:** No letter, kicker, card, or screenshot clips off the left, right, top, or bottom edge of the frame.
3. **Legible Text Scale & Contrast:** Every label is effortlessly readable at normal viewing size with crisp foreground/background contrast.
4. **Real Media Sharpness & Framing:** Captured screenshots, favicons, `og:image`s, and GitHub avatars are sharp (no blank boxes, no broken crops, no leaked secondary buttons in `FocusedCard`).
5. **Anti-Slop Check:** Zero emojis, zero `// 01 /` noise, zero neon rainbow slop, zero fake/empty filler boxes, generous breathing room.
6. **Caption Safety:** Word-synced captions never obscure the focal visual, diagram labels, or code highlights.

If **ANY** scene shows a single defect, fix the layout, crop, or copy and re-render that scene's still until 100% of scenes pass visual inspection cleanly.

### Final Dual-Aspect Export & Stream Check

Render both landscape (`1920x1080`, 30fps CFR) and vertical (`1080x1920`, 30fps CFR) masters using the concurrency and encoder reported by `probe.mjs`:

```bash
# Landscape 16:9 (1920x1080 @ 30fps)
npx remotion render src/index.ts MainLandscape out/video-16x9.mp4 --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=<probe.profile.remotionConcurrency> --gl=<probe.profile.remotionGl>

# Vertical 9:16 (1080x1920 @ 30fps)
npx remotion render src/index.ts MainVertical out/video-9x16.mp4 --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=<probe.profile.remotionConcurrency> --gl=<probe.profile.remotionGl>
```

Verify final outputs before handing off:
- Both MP4 files exist, are non-empty, and report exact `1920x1080` / `1080x1920`, `30 fps`, `yuv420p`, `48000 Hz` audio with audible narration and zero clipping.
- Report exact output paths, durations, hardware tier used, real media assets captured, and confirmation that every distinct scene passed visual inspection.
