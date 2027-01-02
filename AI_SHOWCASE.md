# SKYBREAKER — AI-Powered Workflow Story

This document outlines the authentic, transparent multi-stage AI workflow used to build **SKYBREAKER** for the **Cloud9 x JetBrains: Sky's The Limit Hackathon** (`$1,000` Best AI-Powered Workflow Story track).

## Why This Workflow Exists

Most AI-generated mini-games fall into one of two traps:
1. **Pretty shell, broken physics**: impressive visuals hiding non-deterministic timers, unresponsive inputs, or edge-case NaN bugs.
2. **Functional logic, forgettable booth feel**: solid simulation buried inside generic patched CSS cards that look identical to every other demo.

We split SKYBREAKER across specialized stages with **mechanical guardrails** between each layer so simulation integrity, raster artwork, UI direction, and visual verification each reinforce the others.

## Stage-by-Stage Pipeline

### 1. Deterministic Simulation First (`engine.js` + `node:test`)
- Designed the 60-second tug-of-war duel as a **pure ES module** decoupled from the DOM.
- Fixed `60 Hz` accumulator timestep + seeded Mulberry32 PRNG ensures identical `(seed, inputLog)` replays produce bit-identical outcomes.
- Implemented all core esports booth hooks directly in state: 3-move rock-paper-mindgame (`STRIKE` / `PARRY` / `FEINT`), hitstop freeze-frames, Overdrive Surge (`2×` knockback + golden shockwave), 5 collapsing bridge sectors, 3 adaptive AI personalities (*Trickster*, *Wall*, *Closer*), 180-frame Clutch Buffer for `0.25×` slow-motion replay, `1200×630` Canvas Champion Card export, and a zero-key Web Audio API synthesizer with rising crowd noise bed.
- Verified with `18` built-in `node:test` unit tests covering every combat interaction, win condition, determinism, AI move validity, bounds safety, `?seed=` challenge parsing, Crowd Hype `+12` cap, Final-15s Surge, KO clutch-frame refresh, `PARRY` startup timing, and ISO/IEC 18004 QR matrix validity.

### 2. Original Stylized Arena Concept Art (`image-generator` + Pillow)
- Generated a bespoke `16:9` sky-bridge stadium illustration with strict negative constraints: **zero text, zero logos, zero foreground characters, zero UI**.
- Resized and optimized to `1600×900` progressive JPEG (`q86`, `300 KB`) using Pillow for fast booth and mobile loading.

### 3. Blank-Canvas Frontend Generation (`astra_blank_canvas.py` → `gpt-6.3-astra xhigh`)
- Instead of micromanaging colors or patching old HTML, the frontend brief was constrained to **`<= 28` non-empty lines** and mechanically enforced via `astra_blank_canvas.py`:
  - Blocks hardcoded CSS hex colors so the UI model owns the entire palette and visual hierarchy.
  - Blocks legacy DOM-patch phrases so it designs from a true blank canvas.
  - Blocks unsafe DOM sinks (`innerHTML`, `outerHTML`, `document.write`, `insertAdjacentHTML`) in the extracted HTML.
  - Verifies `reasoning effort: xhigh` in the execution log.
- Provided only the audience/feeling, `./assets/hero-arena.jpg`, and the exact exported API contract of `./engine.js`.

### 4. Headless Chrome Multi-Viewport QA
- Served locally and live over HTTP and captured automated screenshots via headless Google Chrome across:
  - Desktop `1440×900` title screen, active duel, and match-end results
  - Mobile `390×844` 1P/2P active duel and end screen
  - Landscape phone `844×390` active duel
  - Exported `1200×630` Booth Champion PNG Card verification
- Asserted zero console errors, zero page exceptions, zero failed network requests, zero horizontal overflow, and crisp `hero-arena.jpg` (`naturalWidth === 1600`) loading.

### 5. Wave 2 Booth Mechanics, QR Engine & Demo Reel
- Built [`qr.js`](./qr.js) — a pure zero-dependency ISO/IEC 18004 byte-mode QR encoder (Versions 1–6, EC=M) with multi-block Reed-Solomon interleaving, independently verified via RS syndrome checks and UTF-8 round-trip decoding across all 6 versions.
- Added spectator **Crowd Hype** (`Q`/`P`, strict `+12` Overdrive cap per round), **Final-15s `2×` Surge**, 15-second idle **Booth Attract Loop** (`0.25×` clutch preview), and persistent **Booth Crown** win-streak badge.
- Rendered `assets/skybreaker-demo.mp4` (`1280×720`, H.264 `yuv420p` + AAC stereo, `31.7s`, `faststart` MP4) with verified HTTP `200` and Range `206` byte-serving.

### 6. Adversarial Judge-Grade Red-Team Pass
- Audited every line of `engine.js`, `qr.js`, `index.html`, live deployed assets, and mobile/landscape bounding boxes — catching and fixing:
  - `?seed=` direct-launch audio autoplay lock (`unlockAudio()` now resumes `suspended` `AudioContext` on first user gesture).
  - Stale Clutch Frame replay on `BRIDGE KO` when an earlier highlight had already locked the buffer.
  - `PARRY` 20ms startup enforcement, AI self-`moveSeq` double-reaction, Crowd Hype Overdrive cap burn, and `2p → 1p` name reset.
  - Chromium `.winner-banner` `text-shadow` + `background-clip: text` dark-fill bug, countdown `800ms` visual/audio sync, `2P` QR `"VS TRICKSTER"` mislabeling, landscape `#impact` overlap, mobile `#rightName` truncation, and `CONFIG.MOVE_STATS` cooldown lookup.
  - Host-gated `/media/r7-feedback.js` so local GitHub clones log zero `404` errors while production keeps live feedback active.

## Authentic JetBrains IDE / Junie Follow-Up (Human Step)

- Before final submission, Godric will open `/home/factory/Godric/skybreaker` in a real JetBrains IDE (e.g., WebStorm) to review, playtest, and run any final Junie-assisted polish notes, adding real screenshots/observations from that session here. No synthetic or spoofed `.idea/` files are committed.
