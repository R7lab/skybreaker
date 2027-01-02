# SKYBREAKER — Devpost Submission Package

> **Hackathon**: Cloud9 × JetBrains: *Sky's The Limit* Hackathon (`$25,000` prize pool)  
> **Primary Category**: **Category 3: Event Mini-Game**  
> **Bonus Track**: **Best AI-Powered Workflow Story** (see [`AI_SHOWCASE.md`](./AI_SHOWCASE.md))  
> **Submission Deadline**: `2027-01-12 11:00 PST`  
> **License / IP**: MIT · 100% original IP — zero third-party trademarks, characters, logos, or external CDNs

---

## 15-Second Judge Snapshot

| Link | Verified Spec |
| --- | --- |
| **Play Live (Zero Install)** | https://r7ai.xyz/skybreaker/ (desktop + mobile touch, `0` console errors) |
| **1-Click Seed Challenge** | https://r7ai.xyz/skybreaker/?seed=4242&rival=closer (deterministic rematch) |
| **Demo Video (31.7s)** | https://r7ai.xyz/skybreaker/assets/skybreaker-demo.mp4 (`1280×720` H.264/AAC, `5.3 MiB`, `faststart`, HTTP `200`/`206`) |
| **Source Code (MIT)** | https://github.com/R7lab/skybreaker (`18/18` `node:test` passing, zero npm deps) |
| **AI Workflow Story** | https://github.com/R7lab/skybreaker/blob/main/AI_SHOWCASE.md |

### Official Rubric Alignment

| Official Judging Criterion | How SKYBREAKER Delivers |
| --- | --- |
| **Technological Implementation** | Pure DOM-free `60 Hz` deterministic simulation (`engine.js`, Mulberry32 PRNG), original zero-dependency ISO/IEC 18004 QR encoder (`qr.js`, V1–V6 EC=M, RS syndrome-verified), Web Audio API synth, `18/18` passing `node:test` checks, zero external CDNs, zero unsafe DOM sinks. *(Final authentic JetBrains IDE / Junie pass pending human step before submit.)* |
| **Design** | Cohesive broadcast-grade 5-second onboarding: bespoke `1600×900` sky-bridge arena art, hitstop freeze-frames, micro-shake, responsive 1P/2P desktop + portrait/landscape mobile touch UI, `0.25×` Clutch Frame replay, `1200×630` PNG Champion Card export, and full Open Graph / Twitter previews. |
| **Potential Impact** | Turns dead booth queue time into spectator theater: two fans share one keyboard or phone, crowds cheer with `Q`/`P` (capped `+12` OD/round, `2×` Final-15s Surge), idle screens auto-loop the last clutch highlight after `15s`, and the next fan in line scans the QR to rematch the exact duel seed with zero accounts or backend DB. |
| **Quality of the Idea** | Solves two real event-gaming problems at once — sub-10-second comprehension (`STRIKE` / `PARRY` / `FEINT` triangle) and zero-infrastructure viral rematchability (deterministic seed baked right inside an offline-generated QR code). |

---

## Ready-to-Paste Devpost Fields

### Project Name
**SKYBREAKER**

### Tagline (One-Liner)
A zero-dependency 60-second esports sky-bridge mind-game duel with Crowd Hype, `0.25×` clutch replay, and 1-scan QR rematch challenges.

### Elevator Pitch
Most hackathon booth mini-games take too long to explain and end on a forgettable score screen. **SKYBREAKER** puts two fans — or one challenger against three adaptive AI personalities (*Trickster*, *Wall*, *Closer*) — onto a collapsing 5-sector sky-bridge in **5 seconds flat**. Three moves (`STRIKE`, `PARRY`, `FEINT`) drive a razor-sharp rock-paper-mind-game with hitstop freeze-frames, Overdrive Surge (`2×` knockback), live spectator **Crowd Hype** (`Q`/`P`, capped `+12` Overdrive per round), and a **Final-15s `2×` Surge**. When the duel ends, the engine replays the peak moment at **`0.25×` slow motion**, exports a downloadable **`1200×630` Booth Champion PNG Card**, and renders an **offline ISO/IEC 18004 QR code** carrying the exact deterministic seed (`?seed=...&rival=...`) so the next person in line scans and rematches immediately — zero login, zero database, zero install.

### How We Built It
- **Deterministic 60 Hz Simulation (`engine.js`)**: Fully decoupled from the DOM so it runs identically in Node.js and browsers. Fixed `60 Hz` accumulator timestep + Mulberry32 PRNG guarantee bit-identical replays for any `(seed, inputLog)` pair.
- **Pure-JS ISO/IEC 18004 QR Encoder (`qr.js`)**: Byte-mode Versions 1–6 EC=M with multi-block Reed-Solomon interleaving — independently verified via GF(256) RS syndrome checks and UTF-8 round-trip decoding. Zero npm packages or CDN calls.
- **Frontend & Procedural Audio (`index.html`, `SkybreakerAudio`)**: Responsive 1P/2P desktop + mobile UI over bespoke `1600×900` arena art (`assets/hero-arena.jpg`) with synthesized Web Audio SFX (clash, crystalline parry clang, guard break, rising stadium crowd bed, surge swell, KO drop). Zero external CDNs and zero unsafe DOM sinks (`innerHTML` / `outerHTML` / `document.write` / `insertAdjacentHTML`).
- **Automated Testing (`tests/engine.test.mjs`)**: **`18/18` passing** built-in `node:test` tests covering combat rules, simultaneous clash, Overdrive scaling, Edge KO & 60s timer win conditions, replay determinism, all 3 AI personalities, `?seed=` URL parsing, Crowd Hype `+12` cap, Final-15s Surge, KO clutch-frame refresh, `PARRY` startup timing, AI move-sequence tracking, and QR matrix structure.
- **Transparent Multi-Stage AI Workflow (`AI_SHOWCASE.md`)**: Simulation & tests first → original arena art → blank-canvas UI (`gpt-6.3-astra xhigh` with mechanical guardrails) → headless Chrome multi-viewport QA → adversarial judge-grade red-team pass.

### Challenges We Ran Into
1. **Making spectator Crowd Hype electric without breaking fairness**: Enforced a strict per-round `+12` Overdrive drip cap per side (never burned while already in Overdrive) paired with a separate visual tug gauge that doubles during the Final-15s Surge.
2. **Instant booth rematch with zero backend database**: Seeded every match deterministically with Mulberry32 and built `qr.js` from scratch so 1P challenge state rides inside a compact scannable URL (`?seed=4242&rival=closer`).
3. **Keeping autoplay audio, countdown sync, and clutch replays bulletproof**: Caught and fixed direct-challenge `?seed=` autoplay suspension, `800ms` countdown beep/digit drift, and stale highlight buffers when a `BRIDGE KO` replaces an earlier reversal peak.

### What's Next
- **Live Venue Wallboard**: Optional read-only WebSocket leaderboard aggregating booth QR win streaks across an event day.
- **Tournament Bracket Mode**: Best-of-3 seeded brackets with instant shareable replay links.
- **WebRTC Remote Rematch**: Peer-to-peer input relay on top of the deterministic `engine.js` lockstep simulation.

### Built With
`javascript` · `es-modules` · `html5-canvas` · `web-audio-api` · `node-test` · `qr-iso-18004` · `python` · `ffmpeg`

---

## 3-Bullet Human Checklist for Godric (Before Jan 12, 11:00 PST)

- [ ] **1. Authentic JetBrains IDE + Junie Pass**: Open `/home/factory/Godric/skybreaker` in a real **JetBrains IDE** (WebStorm / IntelliJ IDEA), playtest or run one quick **Junie** review/polish pass, and append your genuine notes/screenshots to `AI_SHOWCASE.md` (do **not** commit spoofed `.idea/` files).
- [ ] **2. Verify Official Devpost Form**: Confirm team/region eligibility, select **Category 3: Event Mini-Game** + **Best AI-Powered Workflow Story**, and verify the preview plays `https://r7ai.xyz/skybreaker/assets/skybreaker-demo.mp4`.
- [ ] **3. Submit Before Deadline**: Paste the copy blocks above + live URL + `?seed=4242&rival=closer` + GitHub repo `https://github.com/R7lab/skybreaker`, then click **Submit** before `2027-01-12 11:00 PST`.
