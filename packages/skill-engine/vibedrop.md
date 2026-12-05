---
name: vibedrop
description: Turn a one-sentence app idea into a formally verified VibeStack application (Dafny 4.11 + Z3, Quint, VibeLang/Effect 4, React + Tailwind + shadcn/ui, Bombadil) passing pnpm check, with an optional chained LaunchCut 35-second real-capture promo video.
recipe: vibedrop
parent: skills/general.md
default_aspect: 16:9
target_duration: build + optional 35s promo
---

# VibeDrop: Idea to Formally Verified VibeStack App (+ LaunchCut Promo)

VibeDrop chains the real **VibeStack** formal-methods engineering pipeline (`https://vibestack.fun/SKILL.md`) with **LaunchCut** (`skills/launchcut.md`) so an agent moves cleanly from a one-sentence app idea to proved, running software and a real-pixel launch video.

Verified VibeStack facts (do not invent package URLs or commands):
- Repository: `https://github.com/lalalune/vibestack`
- Website: `https://vibestack.fun`
- Canonical upstream skill: `https://vibestack.fun/SKILL.md`
- Toolchain: Node 26+, `pnpm`, Dafny 4.11 + Z3, Quint, VibeLang / Effect 4, React + Tailwind + shadcn/ui, Bombadil autonomous UI exploration.

---

## Step 1: Probe Host and Fetch Upstream VibeStack Skill

1. Run the environment probe:
   ```bash
   node skills/probe.mjs --json
   ```
   Check `tools.node.version` (Node 26+ recommended for VibeStack), `tools.pnpm.installed`, `tools.dafny.installed`, and `tools.quint.installed`.
2. Read the latest upstream VibeStack instructions directly from `https://vibestack.fun/SKILL.md` before scaffolding so every CLI flag, spec layout, and verification gate matches the current release.

---

## Step 2: Scaffold or Adopt VibeStack

- **New project (greenfield):**
  ```bash
  pnpm dlx --package=https://github.com/lalalune/vibestack/releases/latest/download/create-vibestack.tgz create-vibestack <app-slug>
  cd <app-slug>
  ```
- **Existing project (adopt):**
  ```bash
  pnpm add -D https://github.com/lalalune/vibestack/releases/latest/download/vibestack.tgz
  pnpm exec vibestack init
  ```
- **Install missing formal toolchain binaries (Dafny 4.11 + Z3, Quint, Bombadil):**
  ```bash
  pnpm exec vibestack doctor --install
  ```

---

## Step 3: Spec-First Formal Methods Build

Never skip directly to UI components. Follow the VibeStack specification-to-proof pipeline:

1. **Author `spec/index.md`:**
   - Translate the user's one-sentence idea into plain-English user stories, domain entities, and concrete failure states.
   - Define 3-5 hard safety invariants (for example: split totals always match the receipt cent-for-cent, balances never drop below zero, state transitions are idempotent).
2. **Model State Machine in Quint:**
   - Write the core state transitions in `spec/*.qnt` (`module AppState { ... }`) with explicit `init`, `step`, and state invariants verified by Quint simulation.
3. **Prove Critical Logic in Dafny 4.11 + Z3:**
   - Encode core conservation laws or transition lemmas in Dafny with `requires`, `ensures`, and `invariant` clauses verified by Z3.
4. **Implement Runtime in VibeLang / Effect 4 + React + Tailwind + shadcn/ui:**
   - Wire typed Effect 4 services and clean, minimal React + Tailwind + shadcn/ui screens (restrained monochrome + single functional accent, generous breathing room, zero emojis, zero neon AI slop).
5. **Run Full Verification Gate:**
   ```bash
   pnpm check
   ```
   - `pnpm check` MUST exit 0 across typecheck, Quint invariants, Dafny/Z3 proofs, tests, and Bombadil UI exploration. Never weaken or skip a proof to make a check pass.

---

## Step 4: Real Capture & Optional Chained LaunchCut Video

Once `pnpm check` passes, boot the verified app locally (`pnpm dev`) and — if a promo video is requested — chain into `skills/launchcut.md`:

1. **Capture Real Visuals First:**
   ```bash
   node skills/media-fetch.mjs --url "http://127.0.0.1:<port>" --out public/media --allow-local --mobile --json
   ```
   Plus capture a real Playwright DPR=2 interactive flow (`2880x1620`) showing the user triggering the app's core invariant-backed action, paired with a crisp real capture of `pnpm check` passing. Never mock the app UI or fake terminal checks.
2. **Normie-First Storytelling:**
   - Explain what the app does for a normal person in 8-14 word spoken beats, then show *in plain English* what the formal proof guarantees ("The math proves nobody can ever be double-charged") instead of dumping compiler jargon.
   - Clean kickers only (`THE IDEA`, `THE PROOF`, `LIVE APP`, `SHIPPED`) -- zero `01 /` prefixes, zero HUD corner brackets, zero emojis.
3. **Audio & Calm Camera:**
   - Generate narration via `skills/voice-auto.py` (`-16 LUFS` @ 48kHz) and SFX via `skills/sfx.mjs` with `createDuckedBedVolume`.
   - Use `Stage`, `RecFrame`, and `FocusedCard` from `skills/stage-template.tsx` with `CAMERA_EASE` (`0.65, 0, 0.25, 1`).

---

## Step 5: Mandatory Every-Scene Visual Inspection Gate

- Confirm `pnpm check` exits 0 with zero skipped proofs.
- If chained to LaunchCut: render and visually inspect a PNG still for **EVERY distinct scene** across 16:9 and 9:16 checking zero text/pill overlap, zero edge clipping, legible typography, sharp real app screenshots, zero AI slop, and zero emojis before final MP4 export.
