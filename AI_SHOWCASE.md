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
- Verified with `10` built-in `node:test` unit tests covering every combat interaction, win condition, determinism, AI move validity, and bounds safety before building a single line of HTML.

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
- Served locally over HTTP and captured automated screenshots via headless Google Chrome across:
  - Desktop `1440×900` title screen
  - Active mid-duel combat state (core displacement, sparks/callouts, Overdrive gauges)
  - Match-end Clutch Frame replay & Champion Card export state
  - Mobile `390×844` touch-control layout
- Asserted zero console errors, zero page exceptions, zero horizontal overflow, and crisp `hero-arena.jpg` (`naturalWidth === 1600`) loading.

## Authentic JetBrains IDE / Junie Follow-Up (Human Step)

- Before final submission, Godric will open `/home/factory/Godric/skybreaker` in a real JetBrains IDE (e.g., WebStorm) to review, playtest, and run any final Junie-assisted polish notes, adding real screenshots/observations from that session here.
