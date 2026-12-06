# Loomsday — It's like Doomsday for Loom.

An open-source, zero-dependency monorepo containing **10 completely independent 1:1 standalone web apps** (`apps/vibedrop` .. `apps/tldrreel`) plus a separate **11th Loomsday Directory app** (`apps/loomsday` on `:4180`), sharing four modular internal packages (`packages/core`, `packages/player`, `packages/ui`, and `packages/skill-engine`).

Live portal: [https://loomsday.nubs.site](https://loomsday.nubs.site) · Universal Agent Skill: [https://loomsday.nubs.site/SKILL.md](https://loomsday.nubs.site/SKILL.md)

Each of the 10 standalone apps boots directly at `/` as its own native 1:1 developer interface with ZERO directory/hub chrome, its own port, bespoke monochrome favicon & 1200x630 OpenGraph image, live data fetchers, real website screenshots & GitHub avatars, 60fps Canvas video preview with neural voiceover (`Andrew`, `Brian`, `Steffan`, `Emma`, `Guy`) + procedural Web Audio SFX, WebM video export (with baked voiceover + ducked bed), high-DPI PNG card/receipt exporter, persistent `/share/:id` links, and self-contained hardware-detecting `SKILL.md` agent skill.

---

## All 11 Apps in the Monorepo

### Directory Site (11th App)

| App | Directory | Local Port | Purpose |
| --- | --- | --- | --- |
| **Loomsday** | `apps/loomsday` | `4180` | Separate monochrome directory ("It's like Doomsday for Loom.") listing all 10 standalone studios with direct origin links (`APP_URL_<SLUG>` env-overridable in production), `/<slug>` `302` shortcut redirects (preserving query strings), an auto-detecting quick-launch bar, and a 4-tab Universal Agent Skill modal (`One-Line Command` \| `General SKILL.md` \| `probe.mjs` \| `media-fetch.mjs`). |

### 10 Independent Standalone Apps

| App | Directory | Local Port | 1:1 Native Interface | Input | Output |
| --- | --- | --- | --- | --- | --- |
| **VibeDrop** | `apps/vibedrop` | `4181` | VibeStack Studio | 1-sentence app idea | `spec/index.md` stories, Quint state machine, Dafny invariants, `create-vibestack` CLI, and in-app LaunchCut promo tab |
| **ShipLog** | `apps/shiplog` | `4182` | GitHub Dark | GitHub `owner/repo` | Daily/weekly team ship-log video with real GitHub avatars, repo preview, and contributor breakdown |
| **LaunchCut** | `apps/launchcut` | `4183` | Pro Dark NLE Studio | Live app URL | 35-second product launch video with real live screenshots and interactive 4-track (`VIDEO`, `VOICE`, `SFX`, `CAPTIONS`) timeline |
| **PRWalk** | `apps/prwalk` | `4184` | GitHub Pull Request | GitHub PR URL | Dual-perspective (`Reviewer View` / `Author View`) diff walkthrough video, risk hotspot analysis, and Markdown PR comment |
| **Chalkboard** | `apps/chalkboard` | `4185` | 3B1B Slate Blackboard | Topic, paper, or docs URL | Animated vector diagram explainer (`Fast 100s`, `Visual Intuition`, `Plain English`, `Deep Dive`) |
| **RoastPage** | `apps/roastpage` | `4186` | Chrome DevTools Audit | Startup / landing URL | Live screenshot DOM & copy teardown with Lighthouse-style score rings, annotated audit callouts, and headline/CTA rewrites |
| **GitWrapped** | `apps/gitwrapped` | `4187` | Monochrome Thermal Receipt | GitHub handle or `owner/repo` | Commit hour sparkline (highlighting late-night commits), real avatar, animated 9:16 reel, and `1080x1350` receipt PNG |
| **ReleaseCast** | `apps/releasecast` | `4188` | Linear Changelog | GitHub repo or release tag | Customer-facing `Added / Improved / Fixed` changelog video plus copyable GitHub Action workflow YAML |
| **RepoTour** | `apps/repotour` | `4189` | VS Code Dark Modern | GitHub `owner/repo` | Fetched file-tree explorer and 3-minute architecture onboarding tour spotlighting the first 5 files to read |
| **TLDRReel** | `apps/tldrreel` | `4191` | 9:16 Creator Reel Studio | Article, docs, arXiv URL, Solana address, or text | 60-second kinetic typography reel in `9:16` vertical or `16:9` widescreen |

> Note on ports: `TLDRReel` binds to `4191` rather than `4190` because port `4190` (ManageSieve) is restricted as an unsafe port by WHATWG Fetch and Chromium.

---

## Hardware-Detecting `SKILL.md` Engine

`packages/skill-engine/` ships both a standalone universal cinema skill (`packages/skill-engine/SKILL.md`, ready to copy straight into any coding agent's skills folder) and 10 per-app recipes (`packages/skill-engine/<slug>.md`).

Every standalone app serves a 4-tab **Agent Skill** modal (`One-Line Command` | `App SKILL.md` | `General SKILL.md` | `probe.mjs`), and `apps/loomsday` (`:4180`) serves the universal modal (`One-Line Command` | `General SKILL.md` | `probe.mjs` | `media-fetch.mjs`):

- `GET /SKILL.md` — Complete self-contained standalone skill for that specific app (or the universal master skill on `apps/loomsday`).
- `GET /skills/general.md` (and `/skills/master.md`) — The general universal hardware-detecting cinema skill.
- `GET /skills/<slug>.md` — Raw recipe specification for an app.
- `GET /skills/probe.mjs` — Zero-dependency OS/CPU/RAM/GPU/VRAM/toolchain/agent-host detector (`node packages/skill-engine/probe.mjs --json`).
- `GET /skills/media-fetch.mjs` — Zero-dependency real visual media collector (downloads real favicons, `og:image`s, GitHub avatars, repo social previews, and headless Chromium DPR=2 screenshots into `public/media/` with SSRF protection).
- `GET /skills/voice-auto.py` — Hardware-adaptive narration generator with multi-take Whisper WER selection, word timestamps (`lines.json`, `words.json`), and BS.1770 `-16 LUFS` @ 48 kHz PCM WAV normalization.
- `GET /skills/sfx.mjs` — Deterministic zero-dependency 48 kHz stereo WAV SFX + ambient bed synthesizer (`boom`, `whoosh`, `whoosh2`, `key0..3`, `click`, `pop`, `send`, `tapestop`, `ding`, `bed`).
- `GET /skills/stage-template.tsx` — Reusable Remotion calm camera (`Stage`, `rectAt`, `CAMERA_EASE`), `RecFrame`, `FocusedCard`, `WordSyncedCaptions`, and `createDuckedBedVolume`.

### Automatic Hardware Tiers (`probe.mjs`)

| `profile.voiceTier` | Detected Hardware | Voice Synthesis (`voice-auto.py`) | Alignment / ASR | Video Encoder |
| --- | --- | --- | --- | --- |
| `cuda-qwen3-tts` | NVIDIA CUDA GPU >= 8 GB VRAM | `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` (bf16, multi-take WER pick) | `openai/whisper-large-v3-turbo` (fp16) | `h264_nvenc` (`--gl=angle`) |
| `mlx-kokoro` | Apple Silicon (`darwin/arm64`) >= 16 GB unified RAM | `mlx-audio` (`Kokoro-82M-bf16` / Qwen3 MLX) | `mlx-whisper` (`whisper-large-v3-turbo`) | `h264_videotoolbox` (`--gl=angle`) |
| `cpu-kokoro` | CPU-only or < 8 GB VRAM | `kokoro-onnx` (automatic fallback to `edge-tts`) | `faster-whisper` (`base.en`, int8) | `libx264` (`--gl=swangle`) |
| `cloud-api` | Explicit `--prefer-cloud` with `ELEVENLABS_API_KEY` or `OPENAI_API_KEY` | ElevenLabs or OpenAI TTS API | `faster-whisper` (`base.en`, int8) | Hardware-matched above |

Run the hardware probe locally:

```bash
node packages/skill-engine/probe.mjs --json
```

---

## VibeStack Integration (`apps/vibedrop`)

`VibeDrop` integrates directly with [VibeStack](https://vibestack.fun) (`https://github.com/lalalune/vibestack`, spec at `https://vibestack.fun/SKILL.md`). Given a 1-sentence idea, VibeDrop generates starter `spec/index.md` stories, formal safety invariants, a starter Quint state machine (`module AppState`), Bombadil UI journeys, and exact bootstrap commands:

```bash
# Scaffold a new verified VibeStack project
pnpm dlx --package=https://github.com/lalalune/vibestack/releases/latest/download/create-vibestack.tgz create-vibestack <project-slug>

# Or adopt VibeStack into an existing repository
pnpm add -D https://github.com/lalalune/vibestack/releases/latest/download/vibestack.tgz && pnpm exec vibestack init

# Verify formal toolchain (Node 26+, pnpm, Dafny 4.11 + Z3, Quint, Effect 4, Bombadil)
pnpm exec vibestack doctor --install
pnpm check
pnpm dev
```

---

## Local Development

Zero external npm dependencies are required. Node 20+ (or Node 22/26) runs all 11 apps locally. For instant local neural voiceover in the browser player, ensure Python `edge-tts` is installed (`python -m pip install edge-tts`).

```bash
# Run ALL 11 apps simultaneously (Loomsday Directory :4180 + 10 standalone apps :4181-4189 & :4191)
npm run dev:all

# Or run a single app (e.g. Loomsday Directory on :4180 or ShipLog on :4182)
npm run dev:loomsday
npm run dev:shiplog

# Optional: pass GITHUB_TOKEN for higher GitHub REST API rate limits
GITHUB_TOKEN=ghp_... npm run dev:all

# Optional: run local offline GPU Qwen3-TTS daemon on http://127.0.0.1:4199
npm run voice:gpu

# Build self-contained dist/ bundles for ALL 11 apps
npm run build:all

# Or build a single app (e.g. apps/loomsday/dist/ or apps/vibedrop/dist/)
npm run build:loomsday
npm run build:vibedrop

# Syntax-check core, directory, and workspace scripts
npm run check

# Run full 11-app integration verification suite (starts & stops all 11 servers cleanly)
npm test
```

Local share links created via `POST /api/links` are persisted per app under `apps/<slug>/data/links.json`, and TTS/screenshot caches live under `.cache/` (all gitignored).

---

## Per-App API & Route Surface

Every standalone app (`apps/vibedrop` .. `apps/tldrreel`) shares full parity between its local Node server (`packages/core/create-server.mjs`) and its Cloudflare Worker (`packages/core/create-worker.mjs`):

- `GET /` — Standalone 1:1 app HTML with bespoke app OG/Twitter tags (`/og.png`, `/favicon.svg`) and `window.__APP_BOOT__`.
- `GET /share/:id` — Hydrates `#initial-payload` inline with app-branded stealth OG tags and `noindex, nofollow` (`X-Robots-Tag: noindex, nofollow`); increments `views` unless `?preview=1`.
- `GET /SKILL.md` — Combined standalone skill for this app.
- `GET /skills/:file` — Serves `general.md`, `master.md`, `<slug>.md`, `probe.mjs`, `media-fetch.mjs`, `voice-auto.py`, `sfx.mjs`, and `stage-template.tsx`.
- `GET /api/health` — Returns `{ ok: true, app, standalone: true, runtime }`.
- `POST /api/analyze` — Runs live GitHub, web, arXiv, Solana, VibeDrop, or Chalkboard analysis (defaulting `tool` to the standalone app's ID, with SSRF guard on private/loopback/metadata targets) and returns a `StoryboardPayload` with real `media` URLs.
- `POST /api/tts` and `GET /api/tts/status` — Local neural voiceover synthesis with SHA-256 disk cache (`.cache/tts/`), cascading local GPU Qwen3-TTS (`:4199`) -> Python `edge-tts` neural MP3 -> Windows SAPI WAV fallback (Cloudflare Workers returns `501 { ok: false, fallback: "browser-speech" }` cleanly so clients fall back to `window.speechSynthesis`).
- `GET /api/media?url=...` — SSRF-hardened CORS image proxy for real GitHub avatars, repo previews, and favicons (keeps `<canvas>` untainted for WebM & PNG exports).
- `GET /api/screenshot?url=...` — SSRF-hardened local headless Chromium live `1280x720` JPEG screenshot capture with 30-minute disk cache (`.cache/shots/`).
- `POST /api/links` and `GET /api/links/:id` — Persists `{ tool, input, options, storyboard }` under an 8-char Base62 ID.

---

## Deploying Any App to Cloudflare Workers + D1

Each of the 11 apps under `apps/<slug>/` is an independent Cloudflare Worker project with its own `wrangler.jsonc` and self-contained `dist/` asset bundle.

To deploy a standalone app (for example `apps/shiplog`):

1. Build its self-contained `dist/` bundle:

   ```bash
   npm run build:shiplog
   ```

2. Create a D1 database and apply `packages/core/schema.sql`:

   ```bash
   npx wrangler d1 create shiplog-db
   ```

   Create a gitignored `apps/shiplog/wrangler.local.jsonc` copied from `apps/shiplog/wrangler.jsonc` with your real `database_id` (and optional custom domain route), keeping the placeholder `REPLACE_WITH_D1_DATABASE_ID` untouched in tracked `wrangler.jsonc`. Then initialize D1:

   ```bash
   npx wrangler d1 execute shiplog-db --remote --file=packages/core/schema.sql --config apps/shiplog/wrangler.local.jsonc
   ```

3. (Optional) Configure a GitHub token secret for live repository analyzers:

   ```bash
   npx wrangler secret put GITHUB_TOKEN --config apps/shiplog/wrangler.local.jsonc
   ```

4. Deploy that standalone Worker:

   ```bash
   npx wrangler deploy --config apps/shiplog/wrangler.local.jsonc
   ```

For `apps/loomsday/` (the directory app), build via `npm run build:loomsday` and optionally set `APP_URL_SHIPLOG`, `APP_URL_VIBEDROP`, etc. in your local wrangler `vars` to point each card and `/<slug>` shortcut redirect at its deployed standalone domain.

---

## Monorepo Structure

```text
pnpm-workspace.yaml
package.json
packages/
  core/
    tools.js              10-app catalog, skins, APP_PORTS (4181-4189, 4191), AI deeplinks
    fetchers.js           Live GitHub, web, arXiv, Solana, VibeDrop & Chalkboard analyzers
    media.mjs             SSRF-safe CORS image proxy + headless Chromium live screenshot cache
    tts.mjs               SHA-256 cached neural TTS cascade (Qwen3 GPU -> edge-tts -> SAPI)
    skill-bundle.mjs      Per-app standalone SKILL.md composer + allowlisted skill file resolver
    create-server.mjs     Standalone Node ESM HTTP server factory
    create-worker.mjs     Standalone Cloudflare Worker + D1 + Assets factory
    build-app.mjs         Self-contained apps/<slug>/dist/ bundler
    schema.sql            Cloudflare D1 links table schema
  player/
    player.js             60fps Canvas cinema engine, neural voice sync & MediaRecorder WebM exporter
    audio.js              Procedural Web Audio SFX, voice gain routing & -10 dB ducked bed
    receipt.js            High-DPI 1200x760 share card & 1080x1350 thermal receipt exporter
  ui/
    app.js                Standalone 1:1 app controller, voice controls, 4-tab Skill modal & dialogs
    styles.css            Modern CSS (light-dark(), 10 native 1:1 skins, 390px responsive sheet)
    icons.js              10 distinct monochrome geometric app marks & Lucide stroke SVGs
  skill-engine/
    SKILL.md              Standalone universal hardware-detecting cinema skill
    probe.mjs             Cross-platform hardware/GPU/VRAM/toolchain/agent probe CLI
    media-fetch.mjs       Real favicon, og:image, GitHub avatar & DPR=2 screenshot collector
    voice-auto.py         Hardware-adaptive TTS + Whisper WER + -16 LUFS normalizer
    sfx.mjs               Procedural 48kHz stereo WAV SFX + ambient bed generator
    stage-template.tsx    Calm Remotion camera, RecFrame, and WordSyncedCaptions components
    *.md                  10 per-app production specs
apps/
  loomsday/               Separate 11th directory app (:4180), /<slug> redirects & universal SKILL.md modal
  <slug>/                 10 independent apps (vibedrop, shiplog, launchcut, prwalk, chalkboard,
    package.json          roastpage, gitwrapped, releasecast, repotour, tldrreel)
    server.mjs
    worker.js
    build.mjs
    wrangler.jsonc
    public/               index.html, bespoke favicon.svg + PNGs + 1200x630 og.png, webmanifest
scripts/
  dev-all.mjs             Starts all 11 apps (:4180 directory + :4181-4189 & :4191 standalone)
  build-all.mjs           Builds all 11 apps/*/dist/ bundles
  gen-assets.mjs          Generates 10 bespoke favicons, PNG icon sets, and 1200x630 og.png cards
  qwen-voice-server.py    Optional offline GPU Qwen3-TTS HTTP daemon on 127.0.0.1:4199
tests/
  verify.mjs              Automated build, static audit, TTS/media/screenshot & 11-app live suite
```
