# SKYBREAKER — Devpost Submission Package

> **Hackathon**: Cloud9 × JetBrains: *Sky's The Limit* Hackathon (`$25,000` prize pool)  
> **Primary Category**: **Category 3: Event Mini-Game**  
> **Bonus Track**: **Best AI-Powered Workflow Story** (see [`AI_SHOWCASE.md`](./AI_SHOWCASE.md))  
> **Submission Deadline**: `2027-01-12 11:00 PST`  
> **License / IP**: MIT · 100% original IP — zero third-party trademarks, characters, logos, or external CDNs

---

## Live Links

- **Play Instantly (Zero Install)**: https://r7ai.xyz/skybreaker/
- **Instant Seed Rematch Challenge (`seed=4242` vs `Closer` AI)**: https://r7ai.xyz/skybreaker/?seed=4242&rival=closer
- **Demo Video (H.264/AAC MP4, 1280×720, 31.7s, 5.3 MB)**: https://r7ai.xyz/skybreaker/assets/skybreaker-demo.mp4
- **Source Code (GitHub)**: https://github.com/R7lab/skybreaker
- **AI Workflow Story**: https://github.com/R7lab/skybreaker/blob/main/AI_SHOWCASE.md

---

## Ready-to-Paste Devpost Fields

### Project Name
**SKYBREAKER**

### Tagline (One-Liner)
A zero-dependency 60-second esports sky-bridge mind-game duel with Crowd Hype, 0.25× clutch replay, and 1-scan QR rematch challenges.

### Elevator Pitch
Most hackathon booth mini-games take too long to explain and end in a forgettable score screen. **SKYBREAKER** puts two fans — or one challenger against three adaptive AI personalities — onto a collapsing 5-sector sky-bridge in **5 seconds flat**. Three moves (`STRIKE`, `PARRY`, `FEINT`) power an instant rock-paper-mind-game duel with hitstop freeze-frames, Overdrive Surge (`2×` knockback), live spectator Crowd Hype (`Q`/`P`, capped `+12` Overdrive per round), and a **Final-15s Surge** (`2×` hype multiplier). When the dust settles, the engine automatically plays back the highest-intensity moment at **`0.25×` slow motion**, renders a downloadable **`1200×630` Booth Champion Card**, and generates an **ISO/IEC 18004 QR code** encoding the exact deterministic duel seed (`?seed=...&rival=...`) so the next person in line can scan and rematch immediately.

### How We Built It
- **Pure Zero-Dependency 60 Hz Simulation (`engine.js`)**: Decoupled completely from the DOM so it runs identically in Node.js and modern browsers. Fixed `60 Hz` accumulator timestep + Mulberry32 seeded PRNG guarantee bit-identical replays for any `(seed, inputLog)` pair.
- **Original ISO/IEC 18004 QR Generator (`qr.js`)**: Pure JavaScript QR encoder supporting Versions 1–6 at EC=M with zero external packages or CDN calls — encodes live challenge URLs directly onto `<canvas>` and inside exported Champion Cards.
- **Interactive Frontend & Procedural Audio (`index.html`, `SkybreakerAudio`)**: Responsive 1P/2P desktop + mobile touch UI paired with bespoke `1600×900` sky-bridge arena art (`assets/hero-arena.jpg`) and synthesized Web Audio sound effects (clash, crystalline parry clang, guard break shatter, rising stadium crowd bed, overdrive roar, and KO drop). No external CDNs and zero unsafe DOM sinks (`innerHTML` / `outerHTML` / `document.write` / `insertAdjacentHTML`).
- **Deterministic Test Suite (`tests/engine.test.mjs`)**: **`14/14` passing** built-in `node:test` unit tests covering combat rules, simultaneous clash, Overdrive scaling, Edge KO & 60s timer win conditions, replay determinism, all 3 AI personalities (*Trickster*, *Wall*, *Closer*), `?seed=` challenge URL parsing, Crowd Hype `+12` cap, Final-15s Surge, and QR matrix validity.
- **Multi-Stage AI Workflow (`AI_SHOWCASE.md`)**: Split cleanly into deterministic simulation first → bespoke arena art → blank-canvas UI generation (`gpt-6.3-astra xhigh` with mechanical guardrails) → automated headless Chrome multi-viewport QA.

### Challenges We Ran Into
1. **Keeping Crowd Hype thrilling without breaking competitive integrity**: Spectators smashing `Q`/`P` should feel electric on a booth screen without letting crowds infinitely farm Overdrive. We solved this with a strict per-round `+12` Overdrive drip cap and a separate visual tug gauge that surges `2×` during the final 15 seconds.
2. **Instant booth rematch with zero backend database**: Instead of relying on cloud matchmaking or accounts, we made the entire match deterministic via Mulberry32 seeding and wrote a zero-dependency QR encoder (`qr.js`) so challenge state travels inside a compact shareable URL (`?seed=4242&rival=closer`).
3. **Zero-latency feedback under variable refresh rates**: Fixed `60 Hz` simulation stepping with hitstop freeze-frames (`48–115 ms`) and a rolling 180-frame Clutch Buffer keep `PARRY` reflects and `FEINT` guard breaks crisp on both 60 Hz laptops and 120 Hz phones.

### What's Next
- **Live Venue Leaderboard**: Optional read-only WebSocket wallboard aggregating booth QR streaks across an event day.
- **Tournament Bracket Mode**: Best-of-3 seeded brackets with automatic shareable replay links.
- **WebRTC Remote Rematch**: Direct peer-to-peer input relay on top of the already deterministic `engine.js` lockstep simulation.

### Built With
`javascript` · `es-modules` · `html5-canvas` · `web-audio-api` · `node-test` · `qr-iso-18004` · `python` · `ffmpeg`

---

## 1-Minute Human-Only Checklist for Godric (Before Jan 12, 11:00 PST)

- [ ] **1. Eyeball Official Devpost Rules**: Confirm team/region eligibility, Category 3 selection (*Event Mini-Game*), and bonus track (*Best AI-Powered Workflow Story*) on the official Devpost page.
- [ ] **2. Authentic JetBrains IDE / Junie Pass**: Open `/home/factory/Godric/skybreaker` in a real **JetBrains IDE** (WebStorm / IntelliJ IDEA), playtest or run a short **Junie** review/polish pass, and add your genuine observations/screenshots to `AI_SHOWCASE.md` (do **not** commit spoofed `.idea/` files).
- [ ] **3. Paste & Submit on Devpost**: Upload/link `https://r7ai.xyz/skybreaker/assets/skybreaker-demo.mp4` (and live URL + GitHub repo + copy blocks above), double-check the preview, and hit **Submit** before `2027-01-12 11:00 PST`.
