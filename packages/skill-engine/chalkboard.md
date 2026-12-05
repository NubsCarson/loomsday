---
name: chalkboard
description: Transform any topic, everyday question, algorithm, paper, or docs URL into a crystal-clear 3Blue1Brown / Fireship style animated SVG and Canvas visual explainer understandable by smart non-technical viewers.
recipe: chalkboard
parent: skills/general.md
default_aspect: 16:9
target_duration: 60-120s
---

# Chalkboard: Animated Visual Intuition & Concept Explainer

Chalkboard turns any concept — from everyday physics ("Why airplanes stay in the air", "How GPS finds you within 3 meters") to distributed systems ("How Bitcoin stops double-spending", "How Raft elects a leader") — into a calm, visually intuitive animated diagram explainer that anyone can understand on the first watch.

---

## Step 1: Probe Host and Ground the Real Facts

1. Run `node skills/probe.mjs --json`.
2. If the user passed a URL (article, docs, RFC, or arXiv paper), fetch the real source text (and run `node skills/media-fetch.mjs --url "<url>" --out public/media --skip-screenshot --json` for real source favicon/title if helpful). Verify every number, physical law, complexity bound, or definition against the real source. Never fabricate citations or statistics.
3. Match pacing to the viewer:
   - `3b1b` (default, 75-110s): Calm spatial transformations with 2-3s visual holds when an intuition clicks.
   - `fireship` (45-65s): Tight, punchy, zero-filler developer breakdown while still honoring `MIN_HOLD_SEC = 1.5` per diagram state.
   - `eli5` (60-85s): Everyday physical analogy built directly on screen with simple clean shapes.
   - `deepdive` (90-140s): Step-by-step protocol/math trace plus real tradeoff comparison.

---

## Step 2: Normie-First Visual Intuition Arc (1 Idea Per Shot)

Every scene MUST visually *show* the mechanism with purposeful animated SVG/Canvas diagrams — NEVER static walls of bullet text:

1. **The Question (`0-9s`):** Open with the concrete puzzle or everyday intuition ("How does a phone with no cell tower know your spot within three meters?").
2. **The Building Blocks (`9-22s`):** Introduce only 2-4 crisp labeled visual elements on a clean dark slate canvas (`#0e1116`, subtle 40px grid at 4% opacity). Generous breathing room -- at least 35% open negative space.
3. **How It Actually Works (`22-50s`):** Animate the core mechanism step-by-step (airfoil pressure/downwash vectors, overlapping GPS time-radius circles intersecting at one point, chained hash blocks, leader election votes) using smooth SVG `strokeDashoffset` paths and gentle state highlights.
4. **What Breaks It (`50-68s`):** Show the concrete failure mode (stall angle, clock drift, network split, double-spend fork) and visually show how the core rule solves it.
5. **The Mental Comparison (`68-86s`):** One crisp side-by-side comparison or scaled chart contrasting the naive guess vs. how reality works.
6. **The One-Line Takeaway (`86-98s`):** Restate the memorable plain-English intuition over the completed, uncluttered diagram.

Use clean kickers (`THE QUESTION`, `THE SETUP`, `HOW IT WORKS`, `THE CATCH`, `TAKEAWAY`) -- ZERO `01 /` or `// 01 /` prefixes.

---

## Step 3: Spoken-First Narration & Procedural Audio

Write `voice/script.json` with 8-14 word spoken sentences that sound like a great teacher talking to a smart friend — zero textbook stiffness, zero emojis. Spell out math or acronyms phonetically in `text` (`"O of N log N"`, `"three hundred thousand kilometers per second"`) while rendering crisp symbolic notation on the chalkboard.

```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4
node skills/sfx.mjs --out public/sfx --bpm 92 --bars 48
```

---

## Step 4: Anti-Slop Vector Craft (`skills/stage-template.tsx`)

- **Palette:** Matte chalkboard `#0e1116`, chalk white `#f2f2ee`, soft slate `#8b949e`, and at most 3 restrained instructional colors: chalk blue `#58a6ff`, warm amber `#e3b341`, sage `#56d364` (coral `#f85149` strictly for faults). ZERO neon glow halos, ZERO rainbow gradients, ZERO sci-fi HUD corner brackets, ZERO emojis.
- **Persistent Spatial Anchors:** Keep objects in steady screen coordinates across consecutive steps so the viewer's eye tracks motion and causality effortlessly.
- **Legible Labels:** Minimum `24px` label typography at 1080p, explicit bounding boxes so node titles never overlap connectors or sibling circles.
- **Calm Camera & Audio:** Gentle `1.08x-1.14x` framing drift via `Stage` + `CAMERA_EASE` (`0.65, 0, 0.25, 1`), `sfx/bed.wav` ducked `-12dB` via `createDuckedBedVolume`, subtle `pop` on new diagram elements, `click` on step ticks, `ding` on the insight moment.

---

## Step 5: Mandatory Every-Scene Visual Inspection Gate & Export

Render and visually inspect a PNG still for **EVERY distinct scene** in the explainer:
- Confirm every arrow/edge connects cleanly to node edges and zero labels overlap lines, circles, or adjacent text.
- Confirm zero edge clipping, >= 30% clean breathing room, and readable formulas/labels.
- Confirm `WordSyncedCaptions` sit safely below the diagram with zero collision against bottom nodes.
- Export `out/chalkboard-16x9.mp4` (`1920x1080`, 30fps) and optional `out/chalkboard-9x16.mp4` (`1080x1920`).
