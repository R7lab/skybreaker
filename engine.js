/**
 * SKYBREAKER — Pure zero-dependency deterministic duel engine & Web Audio synth.
 * Works identically in Node.js (ES modules) and modern browsers.
 */
import { drawQrOnContext } from './qr.js';

export const MOVES = Object.freeze(['STRIKE', 'PARRY', 'FEINT']);
export const AI_PERSONALITIES = Object.freeze(['trickster', 'wall', 'closer']);
export const SIDES = Object.freeze(['left', 'right']);
export const CHALLENGE_BASE_URL = 'https://r7ai.xyz/skybreaker/';

export const CONFIG = Object.freeze({
  MATCH_DURATION_MS: 60000,
  COUNTDOWN_MS: 2400,
  FIXED_DT_MS: 1000 / 60,
  MAX_STEP_DT_MS: 100,
  CORE_MIN: -100,
  CORE_MAX: 100,
  SECTOR_COUNT: 5,
  OVERDRIVE_MAX: 100,
  OVERDRIVE_DURATION_MS: 3000,
  OVERDRIVE_PUSH_MULT: 2.0,
  OVERDRIVE_PARRY_MULT: 1.6,
  STRIKE_PUSH: 16,
  STRIKE_COUNTER_BONUS: 4,
  PARRY_REFLECT_PUSH: 28,
  FEINT_PUSH: 18,
  FEINT_STEAL_CHARGE: 22,
  STRIKE_CHARGE: 14,
  STRIKE_DEFENDER_CHARGE: 6,
  PARRY_CHARGE: 26,
  CLASH_CHARGE: 8,
  FEINT_WHIFF_CHARGE: 4,
  STRIKE_STAGGER_MS: 620,
  GUARD_BREAK_STAGGER_MS: 680,
  CLUTCH_FRAMES_MAX: 180,
  CLUTCH_POST_FRAMES: 66,
  HISTORY_MAX: 8,
  DRAW_EPSILON: 0.5,
  CROWD_BOOST_AMOUNT: 2,
  CROWD_OD_CAP_PER_ROUND: 12,
  CROWD_TUG_STEP: 14,
  CROWD_COOLDOWN_MS: 180,
  CROWD_DECAY_PER_SEC: 7,
  SURGE_THRESHOLD_MS: 15000,
  SURGE_MULT: 2,
  MOVE_STATS: Object.freeze({
    STRIKE: Object.freeze({
      startupMs: 70,
      activeEndMs: 220,
      totalMs: 440,
      hitstopMs: 48,
    }),
    PARRY: Object.freeze({
      startupMs: 20,
      activeEndMs: 380,
      totalMs: 580,
      hitstopMs: 115,
      reflectCooldownMs: 110,
    }),
    FEINT: Object.freeze({
      startupMs: 90,
      activeEndMs: 340,
      totalMs: 590,
      hitstopMs: 96,
    }),
  }),
});

const MOVE_SET = new Set(MOVES);
const AI_SET = new Set(AI_PERSONALITIES);

function clamp(v, lo, hi) {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

/** Deterministic Mulberry32 PRNG step mutating state.rngState. */
export function nextRand(state) {
  let t = (state.rngState = (state.rngState + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function opposite(side) {
  return side === 'left' ? 'right' : 'left';
}

function sideDir(side) {
  return side === 'left' ? 1 : -1;
}

export function getSectorIndex(corePos) {
  const c = clamp(corePos, CONFIG.CORE_MIN, CONFIG.CORE_MAX);
  if (c < -60) return 0;
  if (c < -20) return 1;
  if (c <= 20) return 2;
  if (c <= 60) return 3;
  return 4;
}

export function buildChallengeUrl(seed, rival = 'trickster') {
  const safeSeed = Number.isFinite(Number(seed)) ? (Number(seed) >>> 0) : 20270112;
  const safeRival = AI_SET.has(rival) ? rival : 'trickster';
  return `${CHALLENGE_BASE_URL}?seed=${safeSeed}&rival=${safeRival}`;
}

export function parseChallengeParams(search = '') {
  const raw = String(search || '').trim();
  if (!raw) return { hasChallenge: false, seed: null, rival: null };
  const params = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw);
  const seedRaw = params.get('seed');
  const rivalRaw = (params.get('rival') || '').toLowerCase();
  const rival = AI_SET.has(rivalRaw) ? rivalRaw : null;
  if (seedRaw === null || seedRaw === '') {
    return { hasChallenge: false, seed: null, rival };
  }
  if (!/^\d+$/.test(seedRaw)) {
    return { hasChallenge: false, seed: null, rival };
  }
  const parsed = Number(seedRaw);
  if (!Number.isFinite(parsed)) {
    return { hasChallenge: false, seed: null, rival };
  }
  return {
    hasChallenge: true,
    seed: parsed >>> 0,
    rival: rival || 'trickster',
  };
}

export function isSurgeActive(state) {
  if (!state || state.phase !== 'playing') return false;
  return state.remainingMs <= CONFIG.SURGE_THRESHOLD_MS;
}

function makeFighter(side, name, isAi) {
  return {
    side,
    name: name || (side === 'left' ? 'VANGUARD' : isAi ? 'VALKYRIE AI' : 'CHALLENGER'),
    isAi: Boolean(isAi),
    move: null,
    moveElapsedMs: 0,
    moveResolved: false,
    cooldownMs: 0,
    staggerMs: 0,
    overdrive: 0,
    overdriveMs: 0,
    lastHitFlashMs: 0,
    moveHistory: [],
    stats: {
      strikes: 0,
      parries: 0,
      feints: 0,
      hits: 0,
      reflects: 0,
      guardBreaks: 0,
      clashes: 0,
      overdrives: 0,
      edgeSaves: 0,
      maxStreak: 0,
      streak: 0,
    },
  };
}

function makeAiController(personality) {
  const p = AI_SET.has(personality) ? personality : 'trickster';
  return {
    personality: p,
    thinkMs: 260,
    pendingMove: null,
    pendingDelayMs: 0,
    lastReactedMoveSeq: -1,
  };
}

function snapshotFrame(state) {
  const l = state.players.left;
  const r = state.players.right;
  return {
    t: Math.round(state.elapsedMs),
    rem: Math.round(state.remainingMs),
    corePos: Number(state.corePos.toFixed(2)),
    coreVel: Number(state.coreVel.toFixed(2)),
    sector: state.sectorIndex,
    shake: Number(state.screenShake.toFixed(3)),
    cracks: state.crackedSectors.slice(),
    left: {
      move: l.move,
      me: Math.round(l.moveElapsedMs),
      stg: Math.round(l.staggerMs),
      od: Math.round(l.overdrive),
      odOn: l.overdriveMs > 0,
      flash: l.lastHitFlashMs > 0 ? 1 : 0,
    },
    right: {
      move: r.move,
      me: Math.round(r.moveElapsedMs),
      stg: Math.round(r.staggerMs),
      od: Math.round(r.overdrive),
      odOn: r.overdriveMs > 0,
      flash: r.lastHitFlashMs > 0 ? 1 : 0,
    },
  };
}

export function createMatchState(options = {}) {
  const mode = options.mode === '2p' ? '2p' : '1p';
  const aiPersonality = AI_SET.has(options.aiPersonality)
    ? options.aiPersonality
    : 'trickster';
  const seed = Number.isFinite(options.seed) ? (options.seed >>> 0) : 20270112;
  const leftName = options.names?.left || (mode === '2p' ? 'PILOT 1' : 'YOU');
  const rightName =
    options.names?.right ||
    (mode === '2p'
      ? 'PILOT 2'
      : aiPersonality === 'wall'
        ? 'AEGIS WALL'
        : aiPersonality === 'closer'
          ? 'APEX CLOSER'
          : 'MIRAGE TRICKSTER');

  return {
    phase: 'title', // 'title' | 'countdown' | 'playing' | 'ended'
    mode,
    aiPersonality,
    seed,
    rngState: seed === 0 ? 1 : seed,
    elapsedMs: 0,
    countdownMs: CONFIG.COUNTDOWN_MS,
    lastCountdownStep: 4,
    remainingMs: CONFIG.MATCH_DURATION_MS,
    hitstopMs: 0,
    corePos: 0,
    coreDisplayPos: 0,
    coreVel: 0,
    peakAbsCore: 0,
    sectorIndex: 2,
    crackedSectors: [0, 0, 0, 0, 0], // 0 intact, 1 cracked, 2 critical/collapsed
    screenShake: 0,
    lastCallout: '',
    lastCalloutSide: null,
    lastCalloutMs: 0,
    winner: null, // 'left' | 'right' | 'draw' | null
    winReason: null, // 'KO' | 'TIME' | 'DRAW' | null
    moveSeq: 0,
    frameCount: 0,
    events: [],
    players: {
      left: makeFighter('left', leftName, false),
      right: makeFighter('right', rightName, mode === '1p'),
    },
    ai: {
      right: makeAiController(aiPersonality),
    },
    oppMoveSeq: 0,
    // Clutch Frame Buffer state
    ringBuffer: [],
    clutchFrames: [],
    clutchLabel: 'MATCH HIGHLIGHT',
    clutchSide: 'left',
    clutchPeakIntensity: 0,
    clutchPendingPost: 0,
    clutchCaptured: false,
    // Crowd Hype Tug-of-War & Final-15s Surge state
    crowdTug: 0, // -100 (left crowd lead) .. +100 (right crowd lead)
    crowdGranted: { left: 0, right: 0 },
    crowdCooldownMs: { left: 0, right: 0 },
    crowdCheers: { left: 0, right: 0 },
    surgeActive: false,
    surgeAnnounced: false,
    accumMs: 0,
    matchId: seed,
  };
}

function pushEvent(state, type, data = {}) {
  state.events.push({
    type,
    timeMs: Math.round(state.elapsedMs),
    ...data,
  });
}

export function drainEvents(state) {
  if (!state || !state.events.length) return [];
  const out = state.events.slice();
  state.events.length = 0;
  return out;
}

export function startMatch(state, opts = {}) {
  const skipCountdown = Boolean(opts.skipCountdown);
  const mode = opts.mode === '2p' || opts.mode === '1p' ? opts.mode : state.mode;
  const aiPersonality = AI_SET.has(opts.aiPersonality)
    ? opts.aiPersonality
    : state.aiPersonality;
  const seed = Number.isFinite(opts.seed) ? (opts.seed >>> 0) : state.seed;
  const names = opts.names || {
    left: opts.mode ? undefined : state.players.left.name,
    right:
      opts.mode || opts.aiPersonality
        ? undefined
        : state.players.right.name,
  };
  const fresh = createMatchState({ mode, aiPersonality, seed, names });
  Object.assign(state, fresh);
  if (skipCountdown) {
    state.phase = 'playing';
    state.countdownMs = 0;
    state.lastCountdownStep = 0;
    pushEvent(state, 'MATCH_START', { intensity: 0.5 });
  } else {
    state.phase = 'countdown';
    state.countdownMs = CONFIG.COUNTDOWN_MS;
    state.lastCountdownStep = 3;
    pushEvent(state, 'COUNTDOWN', { step: 3, intensity: 0.3 });
  }
  return state;
}

function addOverdrive(state, player, amount) {
  if (player.overdriveMs > 0) return false;
  player.overdrive = clamp(player.overdrive + amount, 0, CONFIG.OVERDRIVE_MAX);
  if (player.overdrive >= CONFIG.OVERDRIVE_MAX) {
    player.overdriveMs = CONFIG.OVERDRIVE_DURATION_MS;
    player.stats.overdrives += 1;
    state.screenShake = Math.max(state.screenShake, 0.85);
    setCallout(state, 'OVERDRIVE SURGE', player.side, 1200);
    pushEvent(state, 'OVERDRIVE', {
      side: player.side,
      intensity: 0.92,
      corePos: state.corePos,
    });
    maybeTriggerClutch(state, 0.92, 'OVERDRIVE SURGE', player.side);
    return true;
  }
  return false;
}

function setCallout(state, text, side, durationMs = 900) {
  state.lastCallout = text;
  state.lastCalloutSide = side;
  state.lastCalloutMs = durationMs;
}

function maybeTriggerClutch(state, intensity, label, side) {
  if (intensity >= state.clutchPeakIntensity && intensity >= 0.65) {
    state.clutchPeakIntensity = intensity;
    state.clutchLabel = label;
    state.clutchSide = side;
    state.clutchPendingPost = CONFIG.CLUTCH_POST_FRAMES;
    state.clutchCaptured = true;
    return true;
  }
  return false;
}

function updateCrackedSectors(state) {
  const abs = Math.abs(state.corePos);
  if (abs > state.peakAbsCore) state.peakAbsCore = abs;

  const prev = state.crackedSectors.slice();
  const c = state.crackedSectors;
  const stormTension = state.remainingMs <= 15000 ? 1 : 0;

  if (stormTension && c[0] < 1) c[0] = 1;
  if (stormTension && c[4] < 1) c[4] = 1;

  if (state.corePos <= -56 && c[1] < 1) c[1] = 1;
  if (state.corePos <= -82 && c[0] < 1) c[0] = 1;
  if (state.corePos <= -99) c[0] = 2;

  if (state.corePos >= 56 && c[3] < 1) c[3] = 1;
  if (state.corePos >= 82 && c[4] < 1) c[4] = 1;
  if (state.corePos >= 99) c[4] = 2;

  for (let i = 0; i < CONFIG.SECTOR_COUNT; i += 1) {
    if (c[i] > prev[i]) {
      pushEvent(state, 'SECTOR_CRACK', {
        sector: i,
        level: c[i],
        intensity: c[i] === 2 ? 0.95 : 0.45,
      });
    }
  }
}

function pushCore(state, delta, instigatorSide) {
  const prevPos = state.corePos;
  const safeDelta = finiteOr(delta, 0);
  state.corePos = clamp(prevPos + safeDelta, CONFIG.CORE_MIN, CONFIG.CORE_MAX);
  state.coreVel = clamp(safeDelta * 1.4, -65, 65);
  state.sectorIndex = getSectorIndex(state.corePos);
  updateCrackedSectors(state);

  // Detect dramatic edge save: instigator was pinned inside their outer sector and reversed toward center
  const wasInDanger =
    instigatorSide === 'left' ? prevPos <= -60 : prevPos >= 60;
  const savedTowardCenter =
    instigatorSide === 'left' ? state.corePos > prevPos + 12 : state.corePos < prevPos - 12;
  if (wasInDanger && savedTowardCenter) {
    state.players[instigatorSide].stats.edgeSaves += 1;
    maybeTriggerClutch(state, 0.96, 'EDGE SAVE', instigatorSide);
    setCallout(state, 'EDGE SAVE!', instigatorSide, 950);
    pushEvent(state, 'EDGE_SAVE', { side: instigatorSide, corePos: state.corePos, intensity: 0.96 });
  }
}

export function canAct(player) {
  return player.staggerMs <= 0 && player.cooldownMs <= 0;
}

/**
 * Spectator Crowd Hype tug-of-war cheer boost.
 * Strictly capped at CONFIG.CROWD_OD_CAP_PER_ROUND (+12 OD) per side per round.
 * Doubles during Final-15s Surge comeback window.
 */
export function submitCrowdCheer(state, side) {
  const noop = { applied: false, overdriveAdded: 0, multiplier: 1, capped: false, surge: false };
  if (!state || state.phase !== 'playing') return noop;
  if (side !== 'left' && side !== 'right') return noop;
  if ((state.crowdCooldownMs?.[side] || 0) > 0) return noop;

  const surge = isSurgeActive(state);
  const multiplier = surge ? CONFIG.SURGE_MULT : 1;
  state.crowdCooldownMs[side] = CONFIG.CROWD_COOLDOWN_MS;
  state.crowdCheers[side] += 1;

  const dir = side === 'left' ? -1 : 1;
  state.crowdTug = clamp(state.crowdTug + dir * CONFIG.CROWD_TUG_STEP * multiplier, -100, 100);

  const already = state.crowdGranted[side] || 0;
  const remainingCap = Math.max(0, CONFIG.CROWD_OD_CAP_PER_ROUND - already);
  const baseBoost = CONFIG.CROWD_BOOST_AMOUNT * multiplier;
  const player = state.players[side];
  const headroom = player.overdriveMs > 0 ? 0 : Math.max(0, CONFIG.OVERDRIVE_MAX - player.overdrive);
  const overdriveAdded = Math.min(baseBoost, remainingCap, headroom);
  if (overdriveAdded > 0) {
    state.crowdGranted[side] = already + overdriveAdded;
    addOverdrive(state, player, overdriveAdded);
  }
  const capped = state.crowdGranted[side] >= CONFIG.CROWD_OD_CAP_PER_ROUND;
  pushEvent(state, 'CROWD_CHEER', {
    side,
    multiplier,
    surge,
    overdriveAdded,
    capped,
    crowdTug: state.crowdTug,
    intensity: surge ? 0.55 : 0.3,
  });
  return { applied: true, overdriveAdded, multiplier, capped, surge };
}

export function submitMove(state, side, move) {
  if (!state || state.phase !== 'playing') return false;
  if (side !== 'left' && side !== 'right') return false;
  if (!MOVE_SET.has(move)) return false;

  const player = state.players[side];
  if (!canAct(player)) return false;

  const stats = CONFIG.MOVE_STATS[move];
  player.move = move;
  player.moveElapsedMs = 0;
  player.moveResolved = false;
  player.cooldownMs = stats.totalMs;

  if (move === 'STRIKE') player.stats.strikes += 1;
  else if (move === 'PARRY') player.stats.parries += 1;
  else if (move === 'FEINT') player.stats.feints += 1;

  player.moveHistory.push(move);
  if (player.moveHistory.length > CONFIG.HISTORY_MAX) {
    player.moveHistory.shift();
  }
  state.moveSeq += 1;
  if (side === 'left') state.oppMoveSeq = (state.oppMoveSeq || 0) + 1;

  pushEvent(state, 'MOVE_INPUT', {
    side,
    move,
    corePos: state.corePos,
    intensity: 0.15,
  });
  return true;
}

function getMoveRates(history) {
  const counts = { STRIKE: 0, PARRY: 0, FEINT: 0 };
  for (const m of history) counts[m] += 1;
  const total = history.length || 1;
  return {
    strikeRate: counts.STRIKE / total,
    parryRate: counts.PARRY / total,
    feintRate: counts.FEINT / total,
  };
}

/**
 * Adaptive 3-personality AI decision function.
 * Returns 'STRIKE' | 'PARRY' | 'FEINT' | null.
 */
export function chooseAiMove(state, side = 'right') {
  if (!state || state.phase !== 'playing') return null;
  const me = state.players[side];
  const opp = state.players[opposite(side)];
  if (!canAct(me)) return null;

  const personality = state.ai?.right?.personality || state.aiPersonality || 'trickster';
  const rates = getMoveRates(opp.moveHistory);
  const r = nextRand(state);

  // Reactive read if opponent is currently mid-move
  if (opp.move && opp.staggerMs <= 0) {
    if (opp.move === 'STRIKE' && opp.moveElapsedMs < 140) {
      const parryChance = personality === 'wall' ? 0.64 : personality === 'trickster' ? 0.34 : 0.28;
      if (r < parryChance) return 'PARRY';
      if (r < parryChance + 0.18) return 'STRIKE';
    }
    if (opp.move === 'PARRY' && opp.moveElapsedMs < 260) {
      const feintChance = personality === 'trickster' ? 0.72 : personality === 'closer' ? 0.45 : 0.35;
      if (r < feintChance) return 'FEINT';
    }
  }

  // Adaptive neutral tendencies by personality
  let wStrike = 0.4;
  let wParry = 0.3;
  let wFeint = 0.3;

  if (personality === 'trickster') {
    wStrike = 0.26;
    wParry = 0.26 + rates.strikeRate * 0.28;
    wFeint = 0.48 + rates.parryRate * 0.42;
  } else if (personality === 'wall') {
    wStrike = 0.24 + (me.overdriveMs > 0 ? 0.45 : 0);
    wParry = 0.56 + rates.strikeRate * 0.35;
    wFeint = 0.20 + rates.parryRate * 0.22;
  } else {
    // 'closer'
    wStrike = 0.58 + (Math.abs(state.corePos) > 40 ? 0.22 : 0) + (me.overdriveMs > 0 ? 0.3 : 0);
    wParry = 0.18 + rates.strikeRate * 0.25;
    wFeint = 0.24 + rates.parryRate * 0.3;
  }

  // Punish staggered opponent aggressively
  if (opp.staggerMs > 120) {
    return 'STRIKE';
  }

  const sum = wStrike + wParry + wFeint;
  const pick = nextRand(state) * sum;
  if (pick < wStrike) return 'STRIKE';
  if (pick < wStrike + wParry) return 'PARRY';
  return 'FEINT';
}

function updateAi(state, dtMs) {
  if (state.mode !== '1p' || state.phase !== 'playing') return;
  const ctrl = state.ai.right;
  const me = state.players.right;
  const opp = state.players.left;

  if (!canAct(me)) {
    ctrl.pendingMove = null;
    return;
  }

  // Execute queued reactive decision once human-fair delay completes
  if (ctrl.pendingMove) {
    ctrl.pendingDelayMs -= dtMs;
    if (ctrl.pendingDelayMs <= 0) {
      const m = ctrl.pendingMove;
      ctrl.pendingMove = null;
      submitMove(state, 'right', m);
      const baseGap = ctrl.personality === 'closer' ? 230 : ctrl.personality === 'wall' ? 310 : 280;
      ctrl.thinkMs = baseGap + nextRand(state) * 260;
    }
    return;
  }

  // Notice new opponent moves with human-readable reaction window (never re-trigger on AI's own moves)
  const oppSeq = state.oppMoveSeq || 0;
  if (opp.move && oppSeq !== ctrl.lastReactedMoveSeq) {
    ctrl.lastReactedMoveSeq = oppSeq;
    const m = chooseAiMove(state, 'right');
    if (m) {
      const reactMin = ctrl.personality === 'wall' ? 50 : 65;
      const reactSpan = ctrl.personality === 'wall' ? 110 : 155;
      ctrl.pendingMove = m;
      ctrl.pendingDelayMs = reactMin + nextRand(state) * reactSpan;
      return;
    }
  }

  ctrl.thinkMs -= dtMs;
  if (ctrl.thinkMs <= 0) {
    const m = chooseAiMove(state, 'right');
    if (m) {
      submitMove(state, 'right', m);
    }
    const baseGap = ctrl.personality === 'closer' ? 250 : ctrl.personality === 'wall' ? 360 : 310;
    ctrl.thinkMs = baseGap + nextRand(state) * 320;
  }
}

function isParryActive(player) {
  if (player.move !== 'PARRY' || player.staggerMs > 0) return false;
  return (
    player.moveElapsedMs >= CONFIG.MOVE_STATS.PARRY.startupMs &&
    player.moveElapsedMs <= CONFIG.MOVE_STATS.PARRY.activeEndMs
  );
}

function isStrikeReady(player) {
  if (player.move !== 'STRIKE' || player.moveResolved || player.staggerMs > 0) return false;
  return player.moveElapsedMs >= CONFIG.MOVE_STATS.STRIKE.startupMs;
}

function isFeintReady(player) {
  if (player.move !== 'FEINT' || player.moveResolved || player.staggerMs > 0) return false;
  return player.moveElapsedMs >= CONFIG.MOVE_STATS.FEINT.startupMs;
}

function resolveCombat(state) {
  const left = state.players.left;
  const right = state.players.right;

  // 1) Simultaneous STRIKE CLASH check
  if (isStrikeReady(left) && isStrikeReady(right)) {
    left.moveResolved = true;
    right.moveResolved = true;
    left.stats.clashes += 1;
    right.stats.clashes += 1;
    left.lastHitFlashMs = 180;
    right.lastHitFlashMs = 180;
    addOverdrive(state, left, CONFIG.CLASH_CHARGE);
    addOverdrive(state, right, CONFIG.CLASH_CHARGE);
    state.hitstopMs = 70;
    state.screenShake = Math.max(state.screenShake, 0.55);
    setCallout(state, 'CLASH!', null, 650);
    pushEvent(state, 'CLASH', { corePos: state.corePos, intensity: 0.68 });
    maybeTriggerClutch(state, 0.68, 'CORE CLASH', 'left');
    return;
  }

  // 2) Resolve each side's active moves in deterministic order
  for (const side of SIDES) {
    const atk = state.players[side];
    const def = state.players[opposite(side)];
    const dir = sideDir(side);

    if (isStrikeReady(atk)) {
      atk.moveResolved = true;
      if (isParryActive(def)) {
        // PARRY REFLECTS STRIKE
        def.moveResolved = true;
        def.cooldownMs = CONFIG.MOVE_STATS.PARRY.reflectCooldownMs;
        atk.move = null;
        atk.staggerMs = CONFIG.STRIKE_STAGGER_MS;
        atk.cooldownMs = Math.max(atk.cooldownMs, CONFIG.STRIKE_STAGGER_MS);
        atk.stats.streak = 0;
        def.stats.reflects += 1;
        def.stats.streak += 1;
        def.stats.maxStreak = Math.max(def.stats.maxStreak, def.stats.streak);
        def.lastHitFlashMs = 200;
        atk.lastHitFlashMs = 280;

        const mult = def.overdriveMs > 0 ? CONFIG.OVERDRIVE_PARRY_MULT : 1;
        const delta = sideDir(def.side) * CONFIG.PARRY_REFLECT_PUSH * mult;
        pushCore(state, delta, def.side);
        addOverdrive(state, def, CONFIG.PARRY_CHARGE);
        state.hitstopMs = CONFIG.MOVE_STATS.PARRY.hitstopMs;
        state.screenShake = Math.max(state.screenShake, 0.92);
        setCallout(state, 'PARRY REFLECT!', def.side, 950);
        pushEvent(state, 'PARRY_REFLECT', {
          side: def.side,
          attacker: atk.side,
          corePos: state.corePos,
          delta,
          intensity: 1.0,
        });
        maybeTriggerClutch(state, 1.0, 'PARRY REVERSAL', def.side);
      } else {
        // CLEAN STRIKE HIT
        const counter = def.move === 'FEINT' && !def.moveResolved;
        if (counter) {
          def.moveResolved = true;
          def.move = null;
        }
        const mult = atk.overdriveMs > 0 ? CONFIG.OVERDRIVE_PUSH_MULT : 1;
        const base = CONFIG.STRIKE_PUSH + (counter ? CONFIG.STRIKE_COUNTER_BONUS : 0);
        const delta = dir * base * mult;
        atk.stats.hits += 1;
        atk.stats.streak += 1;
        atk.stats.maxStreak = Math.max(atk.stats.maxStreak, atk.stats.streak);
        def.stats.streak = 0;
        def.lastHitFlashMs = 180;

        pushCore(state, delta, atk.side);
        addOverdrive(state, atk, CONFIG.STRIKE_CHARGE);
        addOverdrive(state, def, CONFIG.STRIKE_DEFENDER_CHARGE);
        state.hitstopMs = CONFIG.MOVE_STATS.STRIKE.hitstopMs;
        state.screenShake = Math.max(state.screenShake, atk.overdriveMs > 0 ? 0.72 : 0.38);
        const intensity = clamp(0.46 + (atk.overdriveMs > 0 ? 0.3 : 0) + (counter ? 0.14 : 0), 0, 0.9);
        if (counter) setCallout(state, 'COUNTER STRIKE', atk.side, 700);
        pushEvent(state, 'STRIKE_HIT', {
          side: atk.side,
          corePos: state.corePos,
          delta,
          overdrive: atk.overdriveMs > 0,
          counter,
          intensity,
        });
        if (atk.overdriveMs > 0) {
          maybeTriggerClutch(state, 0.82, 'OVERDRIVE STRIKE', atk.side);
        }
      }
      if (state.phase === 'ended') return;
    }

    if (isFeintReady(atk)) {
      if (
        def.move === 'PARRY' &&
        def.staggerMs <= 0 &&
        def.moveElapsedMs <= CONFIG.MOVE_STATS.PARRY.totalMs - 30
      ) {
        // GUARD BREAK!
        atk.moveResolved = true;
        def.move = null;
        def.moveResolved = true;
        def.staggerMs = CONFIG.GUARD_BREAK_STAGGER_MS;
        def.cooldownMs = Math.max(def.cooldownMs, CONFIG.GUARD_BREAK_STAGGER_MS);
        def.stats.streak = 0;
        atk.stats.guardBreaks += 1;
        atk.stats.streak += 1;
        atk.stats.maxStreak = Math.max(atk.stats.maxStreak, atk.stats.streak);
        def.lastHitFlashMs = 300;
        atk.lastHitFlashMs = 180;

        const stolen = Math.min(CONFIG.FEINT_STEAL_CHARGE, def.overdrive);
        def.overdrive = clamp(def.overdrive - stolen, 0, CONFIG.OVERDRIVE_MAX);
        addOverdrive(state, atk, Math.max(10, stolen));

        const mult = atk.overdriveMs > 0 ? CONFIG.OVERDRIVE_PUSH_MULT : 1;
        const delta = dir * CONFIG.FEINT_PUSH * mult;
        pushCore(state, delta, atk.side);
        state.hitstopMs = CONFIG.MOVE_STATS.FEINT.hitstopMs;
        state.screenShake = Math.max(state.screenShake, 0.86);
        setCallout(state, 'GUARD BREAK!', atk.side, 950);
        pushEvent(state, 'GUARD_BREAK', {
          side: atk.side,
          defender: def.side,
          stolen: Math.round(stolen),
          corePos: state.corePos,
          delta,
          intensity: 0.9,
        });
        maybeTriggerClutch(state, 0.9, 'GUARD BREAK', atk.side);
        if (state.phase === 'ended') return;
      } else if (atk.moveElapsedMs >= CONFIG.MOVE_STATS.FEINT.activeEndMs) {
        atk.moveResolved = true;
        addOverdrive(state, atk, CONFIG.FEINT_WHIFF_CHARGE);
        pushEvent(state, 'FEINT_WHIFF', {
          side: atk.side,
          corePos: state.corePos,
          intensity: 0.18,
        });
      }
    }
  }
}

function finalizeWinner(state, winner, winReason) {
  if (state.phase === 'ended') return;
  state.phase = 'ended';
  state.winner = winner;
  state.winReason = winReason;
  state.screenShake = winReason === 'KO' ? 1.0 : 0.6;
  const label = winReason === 'KO' ? 'BRIDGE KO' : winner === 'draw' ? 'DEADLOCK' : 'FINAL BELL';
  let updatedClutch = false;
  if (winner !== 'draw') {
    setCallout(state, winReason === 'KO' ? 'SKYBRIDGE KO!' : 'VICTORY!', winner, 3000);
    updatedClutch = maybeTriggerClutch(state, winReason === 'KO' ? 1.05 : 0.72, label, winner);
  } else {
    setCallout(state, 'DEADLOCK!', null, 3000);
  }
  pushEvent(state, winReason === 'KO' ? 'KO' : 'TIME_UP', {
    winner,
    winReason,
    corePos: state.corePos,
    intensity: 1.0,
  });
  // Snapshot immediately when final peak replaces an earlier highlight or when buffer is still empty
  if (updatedClutch || !state.clutchFrames.length) {
    state.clutchFrames = state.ringBuffer
      .concat([snapshotFrame(state)])
      .slice(-CONFIG.CLUTCH_FRAMES_MAX);
    state.clutchPendingPost = 0;
  }
}

function checkWinConditions(state) {
  if (state.corePos >= CONFIG.CORE_MAX) {
    finalizeWinner(state, 'left', 'KO');
    return true;
  }
  if (state.corePos <= CONFIG.CORE_MIN) {
    finalizeWinner(state, 'right', 'KO');
    return true;
  }
  if (state.remainingMs <= 0) {
    state.remainingMs = 0;
    if (state.corePos > CONFIG.DRAW_EPSILON) {
      finalizeWinner(state, 'left', 'TIME');
    } else if (state.corePos < -CONFIG.DRAW_EPSILON) {
      finalizeWinner(state, 'right', 'TIME');
    } else {
      finalizeWinner(state, 'draw', 'DRAW');
    }
    return true;
  }
  return false;
}

function stepFixed(state, dtMs) {
  // Smooth display decay runs in all phases
  state.coreDisplayPos += (state.corePos - state.coreDisplayPos) * Math.min(1, dtMs / 55);
  state.coreVel *= Math.pow(0.86, dtMs / 16.67);
  state.screenShake = Math.max(0, state.screenShake - dtMs / 420);
  if (state.lastCalloutMs > 0) {
    state.lastCalloutMs = Math.max(0, state.lastCalloutMs - dtMs);
  }

  if (state.phase === 'title' || state.phase === 'ended') {
    return;
  }

  if (state.phase === 'countdown') {
    state.countdownMs -= dtMs;
    const step = Math.ceil(state.countdownMs / 800);
    if (step > 0 && step < state.lastCountdownStep) {
      state.lastCountdownStep = step;
      pushEvent(state, 'COUNTDOWN', { step, intensity: 0.35 });
    }
    if (state.countdownMs <= 0) {
      state.countdownMs = 0;
      state.lastCountdownStep = 0;
      state.phase = 'playing';
      pushEvent(state, 'MATCH_START', { intensity: 0.65 });
      setCallout(state, 'BREAK!', null, 700);
    }
    return;
  }

  // Hitstop freeze frame (keeps timer crisp, lets sparks breathe)
  if (state.hitstopMs > 0) {
    state.hitstopMs = Math.max(0, state.hitstopMs - dtMs);
    return;
  }

  state.elapsedMs += dtMs;
  state.remainingMs = Math.max(0, state.remainingMs - dtMs);
  state.frameCount += 1;

  // Crowd hype cooldowns, smooth tug-of-war decay & Final-15s Surge trigger
  state.crowdCooldownMs.left = Math.max(0, (state.crowdCooldownMs.left || 0) - dtMs);
  state.crowdCooldownMs.right = Math.max(0, (state.crowdCooldownMs.right || 0) - dtMs);
  if (Math.abs(state.crowdTug) > 0.01) {
    const decay = (CONFIG.CROWD_DECAY_PER_SEC * dtMs) / 1000;
    state.crowdTug =
      Math.abs(state.crowdTug) <= decay
        ? 0
        : state.crowdTug - Math.sign(state.crowdTug) * decay;
  }
  if (!state.surgeAnnounced && state.remainingMs <= CONFIG.SURGE_THRESHOLD_MS) {
    state.surgeAnnounced = true;
    state.surgeActive = true;
    setCallout(state, '2× CROWD SURGE!', null, 1300);
    pushEvent(state, 'SURGE_START', { intensity: 0.9, remainingMs: state.remainingMs });
  } else {
    state.surgeActive = state.remainingMs <= CONFIG.SURGE_THRESHOLD_MS;
  }

  for (const side of SIDES) {
    const p = state.players[side];
    if (p.lastHitFlashMs > 0) p.lastHitFlashMs = Math.max(0, p.lastHitFlashMs - dtMs);
    if (p.cooldownMs > 0) p.cooldownMs = Math.max(0, p.cooldownMs - dtMs);
    if (p.staggerMs > 0) p.staggerMs = Math.max(0, p.staggerMs - dtMs);

    if (p.overdriveMs > 0) {
      p.overdriveMs = Math.max(0, p.overdriveMs - dtMs);
      p.overdrive = (p.overdriveMs / CONFIG.OVERDRIVE_DURATION_MS) * CONFIG.OVERDRIVE_MAX;
    }

    if (p.move) {
      p.moveElapsedMs += dtMs;
      const stats = CONFIG.MOVE_STATS[p.move];
      if (p.moveElapsedMs >= stats.totalMs) {
        p.move = null;
        p.moveElapsedMs = 0;
        p.moveResolved = false;
      }
    }
  }

  updateAi(state, dtMs);
  resolveCombat(state);
  updateCrackedSectors(state);
  checkWinConditions(state);

  // Record Clutch Frame Buffer snapshot
  const snap = snapshotFrame(state);
  state.ringBuffer.push(snap);
  if (state.ringBuffer.length > CONFIG.CLUTCH_FRAMES_MAX) {
    state.ringBuffer.shift();
  }
  if (state.clutchPendingPost > 0) {
    state.clutchPendingPost -= 1;
    if (state.clutchPendingPost === 0 || state.phase === 'ended') {
      state.clutchFrames = state.ringBuffer.slice();
    }
  } else if (state.phase === 'ended' && state.clutchFrames.length === 0) {
    state.clutchFrames = state.ringBuffer.slice();
  }
}

export function stepMatch(state, dtMs) {
  if (!state) return state;
  const clampedDt = clamp(finiteOr(dtMs, 0), 0, CONFIG.MAX_STEP_DT_MS);
  if (clampedDt <= 0) return state;

  state.accumMs += clampedDt;
  const fixed = CONFIG.FIXED_DT_MS;
  while (state.accumMs >= fixed - 0.0001) {
    stepFixed(state, fixed);
    state.accumMs = Math.max(0, state.accumMs - fixed);
  }
  return state;
}

export function getClutchPlaybackFrame(state, normalizedProgress) {
  const frames =
    state && state.clutchFrames && state.clutchFrames.length
      ? state.clutchFrames
      : state && state.ringBuffer && state.ringBuffer.length
        ? state.ringBuffer
        : [];
  if (!frames.length) return null;
  const p = clamp(normalizedProgress, 0, 1);
  const idx = Math.min(frames.length - 1, Math.floor(p * frames.length));
  return frames[idx];
}

export function getMatchSummary(state) {
  const winnerName =
    state.winner === 'left'
      ? state.players.left.name
      : state.winner === 'right'
        ? state.players.right.name
        : 'DEADLOCK';
  return {
    phase: state.phase,
    mode: state.mode,
    aiPersonality: state.aiPersonality,
    seed: state.seed,
    challengeUrl: buildChallengeUrl(state.seed, state.aiPersonality),
    winner: state.winner,
    winnerName,
    winReason: state.winReason,
    durationSec: Number((state.elapsedMs / 1000).toFixed(1)),
    remainingSec: Number((state.remainingMs / 1000).toFixed(1)),
    corePos: Number(state.corePos.toFixed(1)),
    sectorIndex: state.sectorIndex,
    clutchLabel: state.clutchLabel,
    clutchFrameCount: state.clutchFrames.length,
    crowdTug: Number((state.crowdTug || 0).toFixed(1)),
    crowdGranted: { left: state.crowdGranted?.left || 0, right: state.crowdGranted?.right || 0 },
    crowdCheers: { left: state.crowdCheers?.left || 0, right: state.crowdCheers?.right || 0 },
    surgeActive: Boolean(state.surgeActive),
    left: { name: state.players.left.name, ...state.players.left.stats },
    right: { name: state.players.right.name, ...state.players.right.stats },
  };
}

/**
 * Renders a crisp 1200x630 Booth Champion PNG Card on a Canvas 2D element.
 * Works purely offline in browser with zero external fonts/dependencies.
 */
export function drawChampionCard(canvas, state, bgImage = null) {
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const W = 1200;
  const H = 630;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const summary = getMatchSummary(state);
  const isLeftWin = summary.winner === 'left';
  const isDraw = summary.winner === 'draw';
  const accent = isDraw ? '#38bdf8' : isLeftWin ? '#22d3ee' : '#f59e0b';

  // Background hero artwork or dramatic sky gradient fallback
  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    const scale = Math.max(W / bgImage.naturalWidth, H / bgImage.naturalHeight);
    const dw = bgImage.naturalWidth * scale;
    const dh = bgImage.naturalHeight * scale;
    ctx.drawImage(bgImage, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#091a3a');
    g.addColorStop(0.55, '#0f2d5e');
    g.addColorStop(1, '#111827');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Atmospheric vignette & sleek esports diagonal overlay
  const shade = ctx.createLinearGradient(0, 0, W, H);
  shade.addColorStop(0, 'rgba(6, 16, 36, 0.88)');
  shade.addColorStop(0.52, 'rgba(9, 24, 52, 0.62)');
  shade.addColorStop(1, 'rgba(6, 12, 26, 0.90)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  // Outer crisp frame border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(26, 26, W - 52, H - 52);

  // Accent top-bar slash
  ctx.fillStyle = accent;
  ctx.fillRect(58, 60, 120, 6);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('SKYBREAKER  //  BOOTH CHAMPION CARD', 58, 102);

  ctx.fillStyle = accent;
  ctx.font = '900 32px system-ui, -apple-system, sans-serif';
  const badge = summary.winReason === 'KO' ? 'BRIDGE KO VICTORY' : isDraw ? 'DEADLOCK DRAW' : 'FINAL BELL VICTORY';
  ctx.fillText(badge, 58, 174);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 84px system-ui, -apple-system, sans-serif';
  ctx.fillText(summary.winnerName.slice(0, 16).toUpperCase(), 58, 268, 860);

  // Sub-header matchup line
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 26px system-ui, -apple-system, sans-serif';
  const modeText = summary.mode === '1p' ? `1P vs ${summary.aiPersonality.toUpperCase()} AI` : '2P LOCAL DUEL';
  ctx.fillText(
    `${summary.left.name}  vs  ${summary.right.name}   •   ${modeText}   •   ${summary.durationSec}s`,
    58,
    318,
    860
  );

  // Crisp pure-white-backed, integer-pixel pure-black scannable challenge QR (upper right)
  const isTwoPlayer = summary.mode === '2p';
  const challengeUrl = isTwoPlayer
    ? CHALLENGE_BASE_URL
    : buildChallengeUrl(state.seed, state.aiPersonality);
  const qrModulePx = 4;
  const qrQuiet = 4;
  const qrRightX = W - 58;
  const qrY = 58;
  const qrMeta = drawQrOnContext(ctx, qrRightX, qrY, challengeUrl, {
    modulePx: qrModulePx,
    quietModules: qrQuiet,
    bg: '#ffffff',
    fg: '#000000',
    rightAlign: true,
  });
  const qrCenterX = qrRightX - qrMeta.width / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = '900 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(isTwoPlayer ? 'SCAN TO PLAY' : 'SCAN TO DUEL', qrCenterX, qrY + qrMeta.height + 24);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(isTwoPlayer ? '2P LOCAL DUEL' : `VS ${summary.aiPersonality.toUpperCase()} AI`, qrCenterX, qrY + qrMeta.height + 44);
  ctx.textAlign = 'left';

  // Bridge gauge visualization
  const gx = 58;
  const gy = 368;
  const gw = W - 116;
  const gh = 22;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(gx, gy, gw, gh);
  for (let s = 0; s < 5; s += 1) {
    const sx = gx + (gw / 5) * s;
    const sw = gw / 5 - 4;
    const crack = state.crackedSectors[s] || 0;
    ctx.fillStyle =
      crack === 2
        ? 'rgba(239, 68, 68, 0.7)'
        : crack === 1
          ? 'rgba(245, 158, 11, 0.48)'
          : 'rgba(56, 189, 248, 0.25)';
    ctx.fillRect(sx + 2, gy + 2, sw, gh - 4);
  }
  const coreNorm = (summary.corePos + 100) / 200;
  const cx = gx + coreNorm * gw;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(cx, gy + gh / 2, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Stats strip
  const winnerStats = isLeftWin ? summary.left : summary.right;
  const cards = isDraw
    ? [
        { k: 'CLUTCH MOMENT', v: summary.clutchLabel },
        { k: 'CORE CLASHES', v: String(summary.left.clashes) },
        { k: 'REFLECTS (P1/P2)', v: `${summary.left.reflects} / ${summary.right.reflects}` },
        { k: 'BREAKS (P1/P2)', v: `${summary.left.guardBreaks} / ${summary.right.guardBreaks}` },
      ]
    : [
        { k: 'CLUTCH MOMENT', v: summary.clutchLabel },
        { k: 'PARRY REFLECTS', v: String(winnerStats.reflects) },
        { k: 'GUARD BREAKS', v: String(winnerStats.guardBreaks) },
        { k: 'MAX STREAK', v: String(winnerStats.maxStreak) },
      ];
  const cw = (W - 116 - 48) / 4;
  cards.forEach((item, i) => {
    const x = 58 + i * (cw + 16);
    const y = 430;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
    ctx.fillRect(x, y, cw, 108);
    ctx.fillStyle = accent;
    ctx.fillRect(x, y, 4, 108);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(item.k, x + 20, y + 36);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(item.v.slice(0, 14), x + 20, y + 80);
  });

  // Footer
  ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('SKYBREAKER  •  r7ai.xyz/skybreaker', 58, 578);
  const seedText = `SEED #${state.seed}`;
  const tw = ctx.measureText(seedText).width;
  ctx.fillText(seedText, W - 58 - tw, 578);

  return canvas;
}

/**
 * Zero-key Web Audio API synthesizer for SKYBREAKER SFX & crowd noise swell.
 * Safely no-ops in Node.js or muted/restricted browsers.
 */
export class SkybreakerAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.crowdFilter = null;
    this.muted = false;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }
    try {
      const AC =
        typeof window !== 'undefined'
          ? window.AudioContext || window.webkitAudioContext
          : null;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);
      this._initCrowdBed();
      this.unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  _initCrowdBed() {
    if (!this.ctx || !this.master) return;
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.35;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    this.crowdFilter = this.ctx.createBiquadFilter();
    this.crowdFilter.type = 'bandpass';
    this.crowdFilter.frequency.value = 520;
    this.crowdFilter.Q.value = 0.7;

    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.03;

    src.connect(this.crowdFilter);
    this.crowdFilter.connect(this.crowdGain);
    this.crowdGain.connect(this.master);
    src.start();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  isMuted() {
    return this.muted;
  }

  updateCrowd(intensity = 0) {
    if (!this.crowdGain || !this.crowdFilter || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const level = clamp(intensity, 0, 1);
    this.crowdGain.gain.setTargetAtTime(0.03 + level * 0.24, t, 0.14);
    this.crowdFilter.frequency.setTargetAtTime(480 + level * 950, t, 0.14);
  }

  _tone({ type = 'triangle', startFreq, endFreq, duration = 0.14, gain = 0.3, delay = 0 }) {
    if (!this.unlocked || !this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
    }
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  _noiseBurst(duration = 0.12, freq = 1400, gain = 0.22) {
    if (!this.unlocked || !this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freq, t);
    flt.frequency.exponentialRampToValueAtTime(freq * 0.4, t + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  playStrike(overdrive = false) {
    this._tone({
      type: 'sawtooth',
      startFreq: overdrive ? 240 : 190,
      endFreq: 55,
      duration: overdrive ? 0.2 : 0.13,
      gain: overdrive ? 0.34 : 0.26,
    });
    this._noiseBurst(0.08, overdrive ? 1900 : 1200, 0.18);
  }

  playParry() {
    // Crystalline double harmonic clang
    this._tone({ type: 'sine', startFreq: 980, endFreq: 1480, duration: 0.26, gain: 0.28 });
    this._tone({ type: 'triangle', startFreq: 1480, endFreq: 2120, duration: 0.32, gain: 0.2, delay: 0.015 });
    this._noiseBurst(0.09, 3200, 0.2);
  }

  playFeint() {
    this._noiseBurst(0.16, 2200, 0.16);
    this._tone({ type: 'sine', startFreq: 420, endFreq: 240, duration: 0.14, gain: 0.12 });
  }

  playGuardBreak() {
    this._tone({ type: 'square', startFreq: 310, endFreq: 72, duration: 0.28, gain: 0.3 });
    this._tone({ type: 'triangle', startFreq: 660, endFreq: 180, duration: 0.22, gain: 0.22, delay: 0.04 });
    this._noiseBurst(0.18, 900, 0.28);
  }

  playClash() {
    this._tone({ type: 'triangle', startFreq: 520, endFreq: 780, duration: 0.12, gain: 0.22 });
    this._noiseBurst(0.1, 2400, 0.22);
  }

  playOverdrive() {
    this._tone({ type: 'sawtooth', startFreq: 180, endFreq: 540, duration: 0.45, gain: 0.26 });
    this._tone({ type: 'triangle', startFreq: 360, endFreq: 720, duration: 0.5, gain: 0.22, delay: 0.08 });
    this.updateCrowd(1.0);
  }

  playCountdown(step) {
    const go = step <= 0;
    this._tone({
      type: go ? 'triangle' : 'sine',
      startFreq: go ? 880 : 440,
      endFreq: go ? 1175 : 440,
      duration: go ? 0.28 : 0.14,
      gain: 0.24,
    });
  }

  playKO() {
    this._tone({ type: 'sawtooth', startFreq: 160, endFreq: 38, duration: 0.55, gain: 0.38 });
    this._tone({ type: 'triangle', startFreq: 523, endFreq: 1046, duration: 0.4, gain: 0.2, delay: 0.12 });
    this._noiseBurst(0.35, 800, 0.3);
    this.updateCrowd(1.0);
  }

  playCheer(surge = false) {
    this._noiseBurst(surge ? 0.22 : 0.14, surge ? 1650 : 1100, surge ? 0.24 : 0.14);
    this._tone({
      type: 'triangle',
      startFreq: surge ? 587 : 440,
      endFreq: surge ? 880 : 587,
      duration: surge ? 0.18 : 0.11,
      gain: surge ? 0.16 : 0.1,
    });
  }

  playSurge() {
    // Synthesized golden crowd-roar swell for the Final-15s 2x Comeback Surge
    this._noiseBurst(0.85, 720, 0.32);
    this._tone({ type: 'sawtooth', startFreq: 146, endFreq: 440, duration: 0.65, gain: 0.22 });
    this._tone({ type: 'triangle', startFreq: 293, endFreq: 587, duration: 0.72, gain: 0.22, delay: 0.08 });
    this._tone({ type: 'sine', startFreq: 587, endFreq: 1175, duration: 0.55, gain: 0.18, delay: 0.22 });
    this.updateCrowd(1.0);
  }

  playEvent(ev) {
    if (!ev || this.muted) return;
    switch (ev.type) {
      case 'STRIKE_HIT':
        this.playStrike(Boolean(ev.overdrive));
        break;
      case 'PARRY_REFLECT':
        this.playParry();
        break;
      case 'FEINT_WHIFF':
        this.playFeint();
        break;
      case 'GUARD_BREAK':
        this.playGuardBreak();
        break;
      case 'CLASH':
        this.playClash();
        break;
      case 'OVERDRIVE':
        this.playOverdrive();
        break;
      case 'SURGE_START':
        this.playSurge();
        break;
      case 'CROWD_CHEER':
        this.playCheer(Boolean(ev.surge));
        break;
      case 'COUNTDOWN':
        this.playCountdown(ev.step);
        break;
      case 'MATCH_START':
        this.playCountdown(0);
        break;
      case 'KO':
      case 'TIME_UP':
        this.playKO();
        break;
      default:
        break;
    }
  }
}
