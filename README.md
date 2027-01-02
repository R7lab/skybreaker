# SKYBREAKER

A 60-second competitive sky-bridge tug-of-war duel built for **Cloud9 x JetBrains: Sky's The Limit Hackathon** (Category 3: Event Mini-Game + Best AI-Powered Workflow Story).

100% original IP — zero third-party trademarks, characters, logos, or external CDN dependencies. Pure ES modules + Canvas 2D + synthesized Web Audio.

**Demo Video**: [Watch `skybreaker-demo.mp4` (1280×720 H.264/AAC)](https://r7ai.xyz/skybreaker/assets/skybreaker-demo.mp4) · **Live Game**: [r7ai.xyz/skybreaker](https://r7ai.xyz/skybreaker/) · **Instant Challenge**: [`?seed=4242&rival=closer`](https://r7ai.xyz/skybreaker/?seed=4242&rival=closer)

## Play in 5 Seconds

- **1-Player Instant Duel**: Pick an adaptive AI rival (*Trickster*, *Wall*, or *Closer*) and hit **PLAY**.
- **2-Player Booth Duel**: Two players share one keyboard side-by-side (or tap controls on mobile/tablet).
- **The 3-Move Mind-Game**:
  - **STRIKE** (`A` / `J`): Fast pulse pushing the Energy Core toward your opponent's edge. Loses to **PARRY**.
  - **PARRY** (`S` / `K`): Timed crystalline shield that reflects Strikes with hitstop freeze-frame and massive stagger. Loses to **FEINT**.
  - **FEINT** (`D` / `L`): Telegraphed bait that breaks held Parry, staggers the defender, and steals Overdrive charge. Loses to **STRIKE**.
- **Overdrive Surge**: Fill the gauge to `100` to unleash a 3-second crowd-roar surge with `2×` knockback and a golden shockwave.
- **Win Condition**: Collapse the 5-sector sky-bridge by knocking the core past your opponent's edge (`±100`) for a **BRIDGE KO**, or hold the lead when the 60-second clock hits zero.
- **Clutch Frame Replay & Champion Card**: The engine automatically buffers the highest-intensity 180-frame moment for a `0.25×` slow-motion replay and generates a downloadable `1200×630` **Booth Champion PNG Card**.

## Controls

| Action | Left Pilot | Right Pilot | Mobile / Touch |
| --- | --- | --- | --- |
| **STRIKE** | `A` | `J` | Tap Strike pad |
| **PARRY** | `S` | `K` | Tap Parry pad |
| **FEINT** | `D` | `L` | Tap Feint pad |
| **Mute Audio** | Top bar button | — | Tap Audio button |

## Run Locally

```bash
python3 -m http.server 8080
```

Open `http://127.0.0.1:8080/` in any modern browser.

## Run Engine Tests

```bash
node --test tests/engine.test.mjs
```

Uses Node's built-in `node:test` runner with zero npm dependencies (`18` deterministic simulation & QR encoding tests).

## Architecture

- [`engine.js`](./engine.js) — Zero-dependency deterministic 60 Hz simulation engine, Mulberry32 seeded PRNG, 3-personality adaptive AI, collapsing 5-sector bridge state, 180-frame Clutch Buffer, `1200×630` Canvas Champion Card renderer, and `SkybreakerAudio` Web Audio synthesizer.
- [`qr.js`](./qr.js) — Zero-dependency ISO/IEC 18004 byte-mode QR encoder (Versions 1–6, EC=M, multi-block Reed-Solomon interleaving) powering 1-scan rematch URLs and Champion Cards.
- [`index.html`](./index.html) — Standalone responsive frontend designed from a blank canvas with Open Graph / Twitter Card metadata, zero external CDNs, and zero unsafe DOM sinks (`innerHTML` / `outerHTML` / `document.write` / `insertAdjacentHTML`).
- [`assets/hero-arena.jpg`](./assets/hero-arena.jpg) — Original `1600×900` stylized sky-bridge arena illustration (`< 350 KB`, progressive JPEG).
- [`tests/engine.test.mjs`](./tests/engine.test.mjs) — Deterministic unit tests covering combat rock-paper-mindgame rules, Overdrive scaling, KO/time win conditions, replay determinism, AI validity, and bounds safety.
- [`AI_SHOWCASE.md`](./AI_SHOWCASE.md) — Transparent breakdown of the AI-powered workflow behind SKYBREAKER.

## Submission Checklist Note (JetBrains Tooling)

Before final hackathon submission, open this repository in your real **JetBrains IDE** (WebStorm / IntelliJ IDEA) and optionally run **Junie** for a final playtest/polish review or documentation pass — then document your real IDE/Junie workflow steps honestly in `AI_SHOWCASE.md`. No synthetic or spoofed `.idea/` files are committed here.

## License

MIT — see [`LICENSE`](./LICENSE).
