---
name: dayrecap
description: Turn today's local git commits, GitHub pushes, and redacted AI agent sessions into a sharp 45-second daily developer recap reel with neural narration and real visuals.
recipe: dayrecap
parent: skills/general.md
default_aspect: 16:9
target_duration: 45s
---

# DayRecap: 45-Second "What I Did Today" Daily Recap Reel

DayRecap turns today's real work — local git commits across recent repositories, public GitHub pushes, and high-level AI agent session counts — into a crisp 45-second editorial daily recap video you can drop into standup, team chat, or a build-in-public post.

---

## Step 1: Probe Hardware, Scan Today's Activity & Fetch Real Media

1. Run `node skills/probe.mjs --json` to lock `voiceTier`, `videoEncoder`, and `remotionConcurrency`.
2. Scan today's real local commits and redacted AI agent sessions with the bundled zero-dependency scanner:
   ```bash
   node skills/dayrecap-scan.mjs --json
   ```
   Optional flags:
   - `--hours 24` (or `48`, `168` for weekly rollups)
   - `--github <username>` to include live public GitHub events and recently pushed repositories
   - `--roots <dir1,dir2>` to scan specific project directories
3. Download real visual media for the top pushed repository and GitHub handle FIRST:
   ```bash
   node skills/media-fetch.mjs --github "<owner>/<repo>" --out public/media --json
   ```
4. **Strict Privacy & Zero-Fabrication Rules:**
   - NEVER display API keys, tokens, `.env` entries, internal secrets, raw private agent prompts, customer PII, or local home directory paths on screen or in voiceover.
   - `dayrecap-scan.mjs` automatically redacts tokens, emails, IPs, credentials, and home paths — still verify every headline and commit label before rendering.
   - NEVER invent commit counts, session counts, or line deltas. If a source had zero activity today, omit that card instead of rendering an empty `0` box.

---

## Step 2: Write a Sharp, Conversational 45-Second Daily Script

Keep the script concrete, specific, and human — like a sharp 45-second update to a teammate, NEVER generic marketing copy:
- **BANNED buzzwords:** NEVER use "revolutionize", "seamless", "elevate", "unlock", "game-changer", "supercharge", or "synergy".
- **BANNED numeric kickers:** Use clean editorial kickers (`TODAY'S RECAP`, `TOP SHIP`, `ALSO LANDED`, `AGENT SESSIONS`, `BY THE NUMBERS`, `NEXT UP`) — ZERO `01 /` or `// 01 /` prefixes and ZERO emojis.

Write `voice/script.json` with 5-6 tight spoken beats (8-14 words per sentence, ~45s total):
1. **Today's Recap (`0-7s`):** Date, builder handle (with real GitHub avatar), total commits/repos pushed today, and the one-sentence headline win.
2. **Top Ship (`7-16s`):** The single most tangible thing shipped today, backed by the real repo preview card and top commit titles.
3. **Also Landed (`16-24s`):** Secondary fixes, refactors, or deploys across other touched repos today.
4. **Agent Assist (`24-32s`):** High-level summary of today's local AI agent sessions (Antigravity, Claude Code, Codex, Cursor) — counts and short safe task titles only.
5. **The Rhythm (`32-39s`):** Peak shipping window, active repos, and honest daily momentum stats.
6. **Tomorrow's First Move (`39-45s`):** One concrete next task and clean closing card.

---

## Step 3: Generate Broadcast Narration & Procedural SFX

```bash
python skills/voice-auto.py --script voice/script.json --out-dir voice --takes 4 --voice andrew
node skills/sfx.mjs --out public/sfx --bpm 104 --bars 24
```

Verify `voice/lines.json` (`-16 LUFS`, `48000 Hz`) and `voice/words.json` before wiring scene timing. NEVER use robotic OS TTS (SAPI, espeak, pyttsx3, macOS say).

---

## Step 4: Editorial Timeline Composition (`skills/stage-template.tsx`)

- **Palette:** Warm dark editorial obsidian (`#0c0d10` canvas, `#14161b` cards, `#272a33` 1px borders, `#f5f6f8` ink, `#949aa8` secondary ink, `#f59e0b` warm amber active-beat marker, `#3fb950` shipped indicator).
- **Real Media First:** Show the builder's real circular GitHub avatar (`public/media/avatar.*`) and the top pushed repo's real OpenGraph card (`public/media/og.*`) inside a crisp glass browser/terminal frame — zero placeholder shapes.
- **Strict Non-Overlap Layout Law:** Measure every SHA/repo pill before placing commit text (`textX = pillX + pillW + 14`), clip to card bounds, and truncate cleanly so zero text ever collides or clips at the edges.
- **Calm Camera & Audio:** Subtle `1.05x-1.10x` push-in via `Stage` + `CAMERA_EASE` (`0.65, 0, 0.25, 1`), hold cards `>= 1.8s`, duck `sfx/bed.wav` `-14 dB` under narration via `createDuckedBedVolume`, crisp `whoosh` on cuts and `ding` on the closer.

---

## Step 5: Mandatory Visual QA Gate & Export

Render and visually inspect a PNG keyframe for **every distinct scene** in the DayRecap timeline:
- Confirm ZERO leaked secrets, local paths, or raw private prompts anywhere on screen.
- Confirm ZERO text overlaps, edge clipping, or broken avatar/image frames.
- Confirm ZERO emojis, ZERO numeric kicker prefixes, and ZERO buzzword fluff.
- Export `out/dayrecap-16x9.mp4` (`1920x1080`, 30fps) and optional `out/dayrecap-9x16.mp4` (`1080x1920`, 30fps).
