# Loomsday — It's like Doomsday for Loom.

An open-source, zero-dependency monorepo containing **11 completely independent 1:1 standalone web apps** (`apps/vibedrop` .. `apps/dayrecap`) plus a separate **12th Loomsday Directory app** (`apps/loomsday` on `:4180`), sharing four modular internal packages (`packages/core`, `packages/player`, `packages/ui`, and `packages/skill-engine`).

Live portal: [https://loomsday.nubs.site](https://loomsday.nubs.site) · Universal Agent Skill: [https://loomsday.nubs.site/SKILL.md](https://loomsday.nubs.site/SKILL.md)

Each of the 11 standalone apps boots directly at `/` as its own native 1:1 developer interface with ZERO directory/hub chrome, its own port and Worker deployment, bespoke monochrome favicon & 1200x630 OpenGraph image, live data fetchers, real website screenshots & GitHub avatars, 60fps Canvas cinema playback with 11 iconic studio visual themes, neural voiceover (`Andrew`, `Brian`, `Emma`, `Ava`, `Ryan`) powered by Cloudflare Workers AI Deepgram Aura-2 at the edge and local neural TTS locally, broadcast Web Audio DSP + `-14 dB` ducked procedural SFX, WebM video export, high-DPI PNG card/receipt exporter, persistent `/share/:id` links, an Option B 2-step "Can't-Get-Lost" agent launcher wizard synced with Shaw's `agent-deeplinks` v0.1.103+, and self-contained hardware-detecting `SKILL.md` + `/.well-known/agent-skills/index.json` discovery.

---

## All 12 Apps in the Monorepo

### Directory Site (12th App)

| App | Directory | Local Port | Production Origin | Purpose |
| --- | --- | --- | --- | --- |
| **Loomsday** | `apps/loomsday` | `4180` | `https://loomsday.nubs.site` | Separate monochrome directory ("It's like Doomsday for Loom.") listing all 11 standalone studios with direct origin links (`APP_URL_<SLUG>` env-overridable), `/<slug>` `302` shortcut redirects (preserving query strings), an auto-detecting quick-launch bar, the Option B 2-step Agent Launcher wizard, and a 4-tab Universal Agent Skill modal (`One-Line Command` \| `General SKILL.md` \| `probe.mjs` \| `media-fetch.mjs`). |

### 11 Independent Standalone Studios

| App | Directory | Local Port | Production Origin | 1:1 Native Interface | Input | Output |
| --- | --- | --- | --- | --- | --- | --- |
| **VibeDrop** | `apps/vibedrop` | `4181` | `https://vibedrop.nubs.site` | VibeStack Studio | 1-sentence app idea | `spec/index.md` stories, Quint state machine, Dafny invariants, `create-vibestack` CLI, and in-app LaunchCut promo tab |
| **ShipLog** | `apps/shiplog` | `4182` | `https://shiplog.nubs.site` | GitHub Dark | GitHub `owner/repo` | Daily/weekly team ship-log video with animated GitHub contribution heatmap, real avatars, commit SHAs, and `MERGED` stamp |
| **LaunchCut** | `apps/launchcut` | `4183` | `https://launchcut.nubs.site` | Pro Dark NLE Studio | Live app URL | 35-second Keynote-black product launch video with real live screenshots, glass bezel framing, and 4-track timeline |
| **PRWalk** | `apps/prwalk` | `4184` | `https://prwalk.nubs.site` | GitHub Pull Request | GitHub PR URL | Dual-perspective (`Reviewer View` / `Author View`) unified diff walkthrough video, risk hotspots, and `APPROVED // LGTM` badge |
| **Chalkboard** | `apps/chalkboard` | `4185` | `https://chalkboard.nubs.site` | 3B1B Slate Blackboard | Topic, paper, or docs URL | Animated vector diagram explainer (`Fast 100s`, `Visual Intuition`, `Plain English`, `Deep Dive`) with geometric callout arcs |
| **RoastPage** | `apps/roastpage` | `4186` | `https://roastpage.nubs.site` | Chrome DevTools Audit | Startup / landing URL | Live screenshot DOM & copy teardown with Lighthouse-style score rings, `COOKED` / `CRITICAL` stamps, and headline/CTA rewrites |
| **GitWrapped** | `apps/gitwrapped` | `4187` | `https://gitwrapped.nubs.site` | Monochrome Thermal Receipt | GitHub handle or `owner/repo` | Kinetic Wrapped poster reel, commit hour sparkline (highlighting late-night commits), real avatar, and `1080x1350` receipt PNG |
| **ReleaseCast** | `apps/releasecast` | `4188` | `https://releasecast.nubs.site` | Linear Changelog | GitHub repo or release tag | Broadcast-chyron `Added / Improved / Fixed` changelog video plus copyable GitHub Action workflow YAML |
| **RepoTour** | `apps/repotour` | `4189` | `https://repotour.nubs.site` | VS Code Dark Modern | GitHub `owner/repo` | Fetched file-tree explorer and 3-minute IDE walkthrough spotlighting the first 5 files to read |
| **TLDRReel** | `apps/tldrreel` | `4191` | `https://tldrreel.nubs.site` | 9:16 Creator Reel Studio | Article, docs, arXiv URL, Solana address, or text | 45-60s kinetic editorial summary reel with animated highlighter sweeps in `9:16` vertical or `16:9` widescreen |
| **DayRecap** | `apps/dayrecap` | `4192` | `https://dayrecap.nubs.site` | Editorial Timeline | GitHub handle, daily notes, or `dayrecap-scan.mjs --json` | 45-second daily standup recap reel with timestamped vertical timeline rail (`09:14 -> 14:32 -> 19:45`), commit/agent ticks, and `SHIPPED TODAY` stamp |

> Note on ports: `TLDRReel` binds to `4191` rather than `4190` because port `4190` (ManageSieve) is restricted as an unsafe port by WHATWG Fetch and Chromium. `DayRecap` binds to `4192`.

---

## Broadcast Neural Voice Cascade (Edge + Local)

All 11 standalone studios share 5 canonical studio voices (`andrew`, `brian`, `emma`, `ava`, `ryan`) with backward-compatible aliases (`guy -> andrew`, `steffan -> brian`):

| Voice ID | UI Label | Cloudflare Workers AI (`@cf/deepgram/aura-2-en`) | Local `edge-tts` Primary (MultilingualNeural) |
| --- | --- | --- | --- |
| `andrew` | `Andrew (Warm Studio)` | `apollo` | `en-US-AndrewMultilingualNeural` (fallback `en-US-AndrewNeural`) |
| `brian` | `Brian (Deep Narrator)` | `orion` | `en-US-BrianMultilingualNeural` (fallback `en-US-BrianNeural`) |
| `emma` | `Emma (Crisp Editorial)` | `thalia` | `en-US-EmmaMultilingualNeural` (fallback `en-US-EmmaNeural`) |
| `ava` | `Ava (Natural Expressive)` | `luna` | `en-US-AvaMultilingualNeural` (fallback `en-US-JennyNeural`) |
| `ryan` | `Ryan (British Studio)` | `arcas` | `en-GB-RyanNeural` (fallback `en-US-AndrewMultilingualNeural`) |

- **Cloudflare Workers Edge (`packages/core/create-worker.mjs`)**: When `"ai": { "binding": "AI" }` is bound, `POST /api/tts` synthesizes broadcast MP3 narration via `@cf/deepgram/aura-2-en` (falling back automatically to `@cf/deepgram/aura-1` on model error), caches audio for 24h in Cloudflare Cache API (`caches.default`) keyed by SHA-256 of `[voiceId, rate, text]`, and returns `X-TTS-Engine: cloudflare-aura-2` and `X-TTS-Cache: HIT|MISS`. Only when `env.AI` is absent does the Worker return `501 { ok: false, fallback: "browser-speech" }`.
- **Local Node Server (`packages/core/tts.mjs`)**: Cascades `Qwen3-TTS GPU daemon (:4199)` -> `Python edge-tts MultilingualNeural` -> optional `CPU kokoro-onnx` -> last-resort offline fallback, with SHA-256 disk caching (`.cache/tts/`) and strict MP3/WAV magic-byte validation.
- **Browser Web Audio Bus (`packages/player/audio.js`)**: Routes narration through an 80Hz high-pass filter, vocal presence EQ (`+2.4 dB @ 2.9 kHz`), air shelf, and dedicated `DynamicsCompressorNode`, while smoothly ducking procedural SFX (`-14 dB`) and ambient bed (`-12 dB`) whenever voice plays. If offline browser speech is ever forced, `pickBrowserVoice()` prioritizes Natural/Online/Neural/Google/Microsoft Online voices over default OS voices.
- **Offline Remotion Skill (`packages/skill-engine/voice-auto.py` & `SKILL.md`)**: Cascades `Qwen3-TTS` (CUDA GPU) -> `mlx-audio` (Apple Silicon) -> `kokoro-onnx` (CPU neural) -> `edge-tts` MultilingualNeural -> opt-in OpenAI `gpt-4o-mini-tts` / ElevenLabs, and explicitly bans robotic OS TTS (`SAPI`, `espeak`, `pyttsx3`, macOS `say`).

---

## Option B 2-Step Wizard & Shaw v0.1.103+ Agent Deeplinks

`packages/core/agent-deeplinks.js` is synced directly with Shaw's `lalalune/agent-deeplinks` (v0.1.103+ / v0.1.104) and powers the **Option B 2-Step "Can't-Get-Lost" Agent Launcher Wizard** across `apps/loomsday` and all 11 standalone studios:

- **Step 1 (Pick how you want to run)**:
  1. **Desktop AI app (`1080p MP4`)** -> advances to Step 2.
  2. **Run in browser (`Zero install`)** -> launches Claude Code Cloud with repo context and command preloaded.
  3. **Skip AI — stay in browser (`Instant`)** -> preview and export WebM + high-DPI PNG directly in the tab.
- **Step 2 (Pick your agent)**:
  - Remembers your saved preferred agent with a subtle `Last used` pill tag, keyboard radiogroup arrow navigation, mode pills (`Cloud` / `Desktop` / `CLI`, `Codex` / `Work`), copy-and-launch recovery bar, and cross-browser `<dialog>` light-dismiss.
- **Primary Top-5 Execution Agents**: `Antigravity` (`https://antigravity.google/download/#antigravity-2`), `Claude Code`, `Codex / ChatGPT`, `Grok Bot`, `Grok Build` (fka Cursor).
- **Expanded Agent Catalog (`more`)**: `Hermes Agent` (`https://hermes-agent.nousresearch.com/desktop` + 1-click `hermes://skill/install?identifier=well-known:<origin>`), `OpenClaw`, `Kimi` (`kimi-work://` / `kimi.onelink.me`), `Meta Muse` (`agent.meta.ai/chat` / `applink.muse.ai`), `ZCode` (`zcode.z.ai`), `OpenCode` (`opencode://`), `T3 Code`, `GitHub Copilot`, `VS Code Agents`, and `Claude Cowork` — plus safe unsent web-chat drafts (`ChatGPT Web`, `Claude Web`, `Grok Web`).
- **Platform Auto-Detection (`detectPlatform`)**: Automatically serves `desktop`, `ios`, or `android` universal links, app handoffs, and App Store / Google Play fallbacks so mobile users never hit dead desktop URI schemes.

---

## Hardware-Detecting `SKILL.md` Engine & Well-Known Discovery

`packages/skill-engine/` ships both a standalone universal cinema skill (`packages/skill-engine/SKILL.md`) and 11 per-app recipes (`packages/skill-engine/<slug>.md`), plus `dayrecap-scan.mjs` for redacted local daily commit and AI session scanning.

Every app (all 11 studios + Loomsday) exposes Agent Skills v0.2.0 discovery and executable skill endpoints:

- `GET /.well-known/agent-skills/index.json` and `GET /.well-known/skills/index.json` — Agent Skills v0.2.0 discovery manifest with SHA-256 digest and `Access-Control-Allow-Origin: *` (routed through `assets.run_worker_first` on all 12 Cloudflare Workers).
- `GET /SKILL.md` — Complete self-contained standalone skill for that specific app (or the universal master skill on `apps/loomsday`).
- `GET /skills/general.md` (and `/skills/master.md`) — The general universal hardware-detecting cinema skill.
- `GET /skills/<slug>.md` — Raw recipe specification for an app.
- `GET /skills/probe.mjs` — Zero-dependency OS/CPU/RAM/GPU/VRAM/toolchain/agent-host detector (`node packages/skill-engine/probe.mjs --json`).
- `GET /skills/dayrecap-scan.mjs` — Zero-dependency local daily developer activity scanner for DayRecap (`node packages/skill-engine/dayrecap-scan.mjs --json`), inspecting today's local git commits, optional public GitHub events, and metadata-only AI agent session counts/titles (Antigravity, Claude Code, Codex, Cursor/Grok Build) with strict secret/token/email/IP/home-path redaction.
- `GET /skills/media-fetch.mjs` — Zero-dependency real visual media collector (favicons, `og:image`s, GitHub avatars, repo previews, headless Chromium DPR=2 screenshots with SSRF protection).
- `GET /skills/voice-auto.py` — Hardware-adaptive neural narration generator with multi-take Whisper WER selection, word timestamps (`lines.json`, `words.json`), and BS.1770 `-16 LUFS` @ 48 kHz PCM WAV normalization.
- `GET /skills/sfx.mjs` — Deterministic zero-dependency 48 kHz stereo WAV SFX + ambient bed synthesizer.
- `GET /skills/stage-template.tsx` — Reusable Remotion calm camera (`Stage`, `rectAt`, `CAMERA_EASE`), `RecFrame`, `FocusedCard`, `WordSyncedCaptions`, and `createDuckedBedVolume`.

### Automatic Hardware Tiers (`probe.mjs`)

| `profile.voiceTier` | Detected Hardware | Voice Synthesis (`voice-auto.py`) | Alignment / ASR | Video Encoder |
| --- | --- | --- | --- | --- |
| `cuda-qwen3-tts` | NVIDIA CUDA GPU >= 8 GB VRAM | `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` (bf16, multi-take WER pick) | `openai/whisper-large-v3-turbo` (fp16) | `h264_nvenc` (`--gl=angle`) |
| `mlx-kokoro` | Apple Silicon (`darwin/arm64`) >= 16 GB unified RAM | `mlx-audio` (`Kokoro-82M-bf16` / Qwen3 MLX) | `mlx-whisper` (`whisper-large-v3-turbo`) | `h264_videotoolbox` (`--gl=angle`) |
| `cpu-kokoro` | CPU-only or < 8 GB VRAM | `kokoro-onnx` (automatic fallback to `edge-tts` MultilingualNeural) | `faster-whisper` (`base.en`, int8) | `libx264` (`--gl=swangle`) |
| `cloud-api` | Explicit `--prefer-cloud` with `ELEVENLABS_API_KEY` or `OPENAI_API_KEY` | ElevenLabs or OpenAI `gpt-4o-mini-tts` | `faster-whisper` (`base.en`, int8) | Hardware-matched above |

Run the hardware probe or DayRecap local scanner directly:

```bash
node packages/skill-engine/probe.mjs --json
node packages/skill-engine/dayrecap-scan.mjs --json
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

Zero external npm dependencies are required. Node 20+ (or Node 22/26) runs all 12 apps locally. For instant local neural voiceover in the browser player, ensure Python `edge-tts` is installed (`python -m pip install edge-tts`).

```bash
# Run ALL 12 apps simultaneously (Loomsday Directory :4180 + 11 standalone studios :4181-4189, :4191, :4192)
npm run dev:all

# Or run a single app (e.g. Loomsday :4180, ShipLog :4182, or DayRecap :4192)
npm run dev:loomsday
npm run dev:shiplog
npm run dev:dayrecap

# Optional: pass GITHUB_TOKEN for higher GitHub REST API rate limits
GITHUB_TOKEN=ghp_... npm run dev:all

# Optional: run local offline GPU Qwen3-TTS daemon on http://127.0.0.1:4199
npm run voice:gpu

# Build self-contained dist/ bundles for ALL 12 apps
npm run build:all

# Or build a single app (e.g. apps/loomsday/dist/ or apps/dayrecap/dist/)
npm run build:loomsday
npm run build:dayrecap

# Syntax-check core, directory, DayRecap, and workspace scripts
npm run check

# Run full 12-app integration verification suite (starts & stops all 12 servers cleanly)
npm test
```

Local share links created via `POST /api/links` are persisted per app under `apps/<slug>/data/links.json`, and TTS/screenshot caches live under `.cache/` (all gitignored).

---

## Per-App API & Route Surface

Every standalone app (`apps/vibedrop` .. `apps/dayrecap`) shares full parity between its local Node server (`packages/core/create-server.mjs`) and its Cloudflare Worker (`packages/core/create-worker.mjs`):

- `GET /` — Standalone 1:1 app HTML with bespoke app OG/Twitter tags (`/og.png`, `/favicon.svg`) and `window.__APP_BOOT__`.
- `GET /share/:id` — Hydrates `#initial-payload` inline with app-branded stealth OG tags and `noindex, nofollow` (`X-Robots-Tag: noindex, nofollow`); increments `views` unless `?preview=1`.
- `GET /.well-known/agent-skills/index.json` & `GET /.well-known/skills/index.json` — Agent Skills v0.2.0 discovery manifest with CORS `*`.
- `GET /SKILL.md` — Combined standalone skill for this app.
- `GET /skills/:file` — Serves `general.md`, `master.md`, `<slug>.md`, `probe.mjs`, `media-fetch.mjs`, `voice-auto.py`, `sfx.mjs`, `stage-template.tsx` (plus `launchcut.md` on `vibedrop` and `dayrecap-scan.mjs` on `dayrecap` and `loomsday`).
- `GET /api/health` — Returns `{ ok: true, app, standalone: true, runtime }`.
- `POST /api/analyze` — Runs live GitHub, DayRecap, web, arXiv, Solana, VibeDrop, or Chalkboard analysis (with SSRF guard on private/loopback/metadata targets) and returns a `StoryboardPayload` with real `media` URLs.
- `POST /api/tts` and `GET /api/tts/status` — Neural voiceover synthesis: Cloudflare Workers AI Deepgram Aura-2 (`@cf/deepgram/aura-2-en` -> `@cf/deepgram/aura-1`) with 24h edge Cache API on Workers (`X-TTS-Engine: cloudflare-aura-2`), or SHA-256 disk-cached local cascade (`Qwen3 GPU` -> `edge-tts MultilingualNeural` -> `kokoro-onnx` -> offline fallback) in Node.
- `GET /api/media?url=...` — SSRF-hardened CORS image proxy for real GitHub avatars, repo previews, and favicons (keeps `<canvas>` untainted for WebM & PNG exports).
- `GET /api/screenshot?url=...` — SSRF-hardened `1280x720` live screenshot capture: local headless Chromium with 30-minute disk cache (`.cache/shots/`) in Node, and Microlink -> `image.thum.io` with 1-hour Cloudflare Cache API on Workers.
- `POST /api/links` and `GET /api/links/:id` — Persists `{ tool, input, options, storyboard }` under an 8-char Base62 ID.

---

## Deploying Any App to Cloudflare Workers + D1 + Workers AI

Each of the 12 apps under `apps/<slug>/` is an independent Cloudflare Worker project with its own `wrangler.jsonc` and self-contained `dist/` asset bundle. All 11 standalone studios declare `"ai": { "binding": "AI" }` for Workers AI Deepgram Aura-2 TTS, and all 12 apps include `"/.well-known/*"` in `assets.run_worker_first`.

To deploy a standalone studio (for example `apps/dayrecap`):

1. Build its self-contained `dist/` bundle:

   ```bash
   npm run build:dayrecap
   ```

2. Create a D1 database and apply `packages/core/schema.sql`:

   ```bash
   npx wrangler d1 create dayrecap-db
   ```

   Create a gitignored `apps/dayrecap/wrangler.local.jsonc` copied from `apps/dayrecap/wrangler.jsonc` with your real `database_id` (and optional custom domain route such as `dayrecap.nubs.site`), keeping the placeholder `REPLACE_WITH_D1_DATABASE_ID` untouched in tracked `wrangler.jsonc`. Then initialize D1:

   ```bash
   npx wrangler d1 execute dayrecap-db --remote --file=packages/core/schema.sql --config apps/dayrecap/wrangler.local.jsonc
   ```

3. (Optional) Configure a GitHub token secret for live repository and DayRecap analyzers:

   ```bash
   npx wrangler secret put GITHUB_TOKEN --config apps/dayrecap/wrangler.local.jsonc
   ```

4. Deploy that standalone Worker:

   ```bash
   npx wrangler deploy --config apps/dayrecap/wrangler.local.jsonc
   ```

For `apps/loomsday/` (the directory app), build via `npm run build:loomsday` and optionally set `APP_URL_SHIPLOG`, `APP_URL_DAYRECAP`, etc. in your local wrangler `vars` to point each card and `/<slug>` shortcut redirect at its deployed standalone domain.

---

## Monorepo Structure

```text
pnpm-workspace.yaml
package.json
packages/
  core/
    tools.js              11-studio catalog, skins, APP_PORTS (4181-4189, 4191, 4192), APP_URLS
    agent-deeplinks.js    Shaw v0.1.103+ universal deeplinks (desktop, ios, android, 18 agents)
    fetchers.js           Live GitHub, DayRecap, web, arXiv, Solana, VibeDrop & Chalkboard analyzers
    media.mjs             SSRF-safe CORS image proxy + headless Chromium live screenshot cache
    tts.mjs               SHA-256 cached local neural TTS cascade (Qwen3 -> edge-tts MultilingualNeural -> kokoro -> SAPI)
    skill-bundle.mjs      Per-app standalone SKILL.md composer, /.well-known/ manifest & allowlist resolver
    create-server.mjs     Standalone Node ESM HTTP server factory
    create-worker.mjs     Standalone Cloudflare Worker + D1 + Workers AI Aura-2 TTS + Edge Screenshots + Assets
    build-app.mjs         Self-contained apps/<slug>/dist/ bundler (incl. .well-known/ manifests)
    schema.sql            Cloudflare D1 links table schema
  player/
    player.js             60fps Canvas cinema engine (11 iconic studio themes), audio waveform, karaoke captions & WebM export
    audio.js              Broadcast vocal bus (EQ + compressor), -14 dB ducked SFX, -12 dB bed & smart voice fallback
    receipt.js            High-DPI 1200x760 share card & 1080x1350 thermal receipt exporter
  ui/
    app.js                Standalone 1:1 app controller, 5 studio voices, Option B 2-step wizard & 4-tab Skill modal
    styles.css            Modern CSS (light-dark(), 11 native 1:1 skins, 390px responsive sheet, wizard polish)
    icons.js              11 distinct monochrome geometric app marks & Lucide stroke SVGs
  skill-engine/
    SKILL.md              Standalone universal hardware-detecting cinema skill (bans robotic OS TTS)
    probe.mjs             Cross-platform hardware/GPU/VRAM/toolchain/agent probe CLI
    dayrecap-scan.mjs     Zero-dep local git + GitHub + redacted AI agent session scanner for DayRecap
    media-fetch.mjs       Real favicon, og:image, GitHub avatar & DPR=2 screenshot collector
    voice-auto.py         Hardware-adaptive neural TTS + Whisper WER + -16 LUFS normalizer
    sfx.mjs               Procedural 48kHz stereo WAV SFX + ambient bed generator
    stage-template.tsx    Calm Remotion camera, RecFrame, and WordSyncedCaptions components
    *.md                  11 per-app production specs (incl. dayrecap.md)
apps/
  loomsday/               Separate 12th directory app (:4180), /<slug> redirects, Option B wizard & universal SKILL.md modal
  <slug>/                 11 independent studios (vibedrop, shiplog, launchcut, prwalk, chalkboard,
    package.json          roastpage, gitwrapped, releasecast, repotour, tldrreel, dayrecap)
    server.mjs
    worker.js
    build.mjs
    wrangler.jsonc
    public/               index.html, bespoke favicon.svg + PNGs + 1200x630 og.png, webmanifest
scripts/
  dev-all.mjs             Starts all 12 apps (:4180 directory + :4181-4189, :4191, :4192 standalone)
  build-all.mjs           Builds all 12 apps/*/dist/ bundles
  gen-assets.mjs          Generates 11 bespoke favicons, PNG icon sets, and 1200x630 og.png cards
  qwen-voice-server.py    Optional offline GPU Qwen3-TTS HTTP daemon on 127.0.0.1:4199
tests/
  verify.mjs              Automated 12-app build, static/wrangler/scanner/worker-AI/deeplinks & live suite
```
