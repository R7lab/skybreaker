import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG,
  MOVES,
  AI_PERSONALITIES,
  createMatchState,
  startMatch,
  submitMove,
  stepMatch,
  drainEvents,
  chooseAiMove,
  getSectorIndex,
  getClutchPlaybackFrame,
  getMatchSummary,
  SkybreakerAudio,
} from '../engine.js';

function advance(state, ms, chunk = CONFIG.FIXED_DT_MS) {
  let rem = ms;
  while (rem > 0) {
    const dt = Math.min(chunk, rem);
    stepMatch(state, dt);
    rem -= dt;
  }
}

function makeLive2P(seed = 101) {
  const state = createMatchState({ mode: '2p', seed });
  startMatch(state, { skipCountdown: true });
  drainEvents(state);
  return state;
}

test('STRIKE pushes the core toward the opponent and grants charge', () => {
  const s = makeLive2P();
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  advance(s, 140);
  assert.equal(s.corePos, CONFIG.STRIKE_PUSH);
  assert.equal(s.players.left.overdrive, CONFIG.STRIKE_CHARGE);
  assert.equal(s.players.right.overdrive, CONFIG.STRIKE_DEFENDER_CHARGE);
  const events = drainEvents(s);
  assert.ok(events.some((e) => e.type === 'STRIKE_HIT' && e.side === 'left'));
});

test('PARRY reflects STRIKE, staggers attacker, and captures a Clutch Frame peak', () => {
  const s = makeLive2P();
  assert.equal(submitMove(s, 'right', 'PARRY'), true);
  advance(s, 40);
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  advance(s, 200);
  assert.ok(s.corePos < -20, `expected core pushed left by reflect, got ${s.corePos}`);
  assert.ok(s.players.left.staggerMs > 200, 'attacker should be staggered after reflect');
  assert.equal(s.players.right.stats.reflects, 1);
  assert.equal(s.clutchLabel, 'PARRY REVERSAL');
  const events = drainEvents(s);
  assert.ok(events.some((e) => e.type === 'PARRY_REFLECT' && e.side === 'right'));

  // Finish collecting post frames
  advance(s, 1400);
  assert.ok(s.clutchFrames.length > 0, 'clutch buffer should contain replay frames');
  const snap = getClutchPlaybackFrame(s, 0.5);
  assert.ok(snap && Number.isFinite(snap.corePos));
});

test('FEINT breaks active PARRY, steals Overdrive charge, and staggers defender', () => {
  const s = makeLive2P();
  s.players.right.overdrive = 40;
  assert.equal(submitMove(s, 'right', 'PARRY'), true);
  advance(s, 30);
  assert.equal(submitMove(s, 'left', 'FEINT'), true);
  advance(s, 180);
  assert.equal(s.players.left.stats.guardBreaks, 1);
  assert.ok(s.players.right.staggerMs > 300, 'parrier should be staggered by guard break');
  assert.equal(s.players.right.overdrive, 40 - CONFIG.FEINT_STEAL_CHARGE);
  assert.equal(s.players.left.overdrive, CONFIG.FEINT_STEAL_CHARGE);
  assert.equal(s.corePos, CONFIG.FEINT_PUSH);
  const events = drainEvents(s);
  assert.ok(events.some((e) => e.type === 'GUARD_BREAK' && e.side === 'left'));
});

test('Simultaneous STRIKE creates CLASH with zero net push', () => {
  const s = makeLive2P();
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  assert.equal(submitMove(s, 'right', 'STRIKE'), true);
  advance(s, 120);
  assert.equal(s.corePos, 0);
  assert.equal(s.players.left.stats.clashes, 1);
  assert.equal(s.players.right.stats.clashes, 1);
  const events = drainEvents(s);
  assert.ok(events.some((e) => e.type === 'CLASH'));
});

test('Overdrive Surge triggers at 100 charge and doubles STRIKE knockback', () => {
  const s = makeLive2P();
  s.players.left.overdrive = 92;
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  advance(s, 120);
  assert.equal(s.players.left.stats.overdrives, 1);
  assert.ok(s.players.left.overdriveMs > 2000, 'overdrive should be active');

  advance(s, 600);
  const before = s.corePos;
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  advance(s, 160);
  assert.equal(
    s.corePos - before,
    CONFIG.STRIKE_PUSH * CONFIG.OVERDRIVE_PUSH_MULT,
    'Overdrive should double strike push'
  );
});

test('Edge KO ends match cleanly when core hits ±100', () => {
  const s = makeLive2P();
  s.corePos = 90;
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  advance(s, 150);
  assert.equal(s.phase, 'ended');
  assert.equal(s.winner, 'left');
  assert.equal(s.winReason, 'KO');
  assert.equal(s.corePos, 100);
  assert.equal(s.crackedSectors[4], 2);
});

test('60-second timer awards win to leading side (or draw if tied)', () => {
  const lead = makeLive2P();
  lead.corePos = 18;
  advance(lead, CONFIG.MATCH_DURATION_MS + 200);
  assert.equal(lead.phase, 'ended');
  assert.equal(lead.winner, 'left');
  assert.equal(lead.winReason, 'TIME');
  assert.equal(lead.remainingMs, 0);

  const tied = makeLive2P();
  advance(tied, CONFIG.MATCH_DURATION_MS + 200);
  assert.equal(tied.phase, 'ended');
  assert.equal(tied.winner, 'draw');
  assert.equal(tied.winReason, 'DRAW');
});

test('Deterministic replay: identical seed and inputs produce identical final state', () => {
  function runScript(seed) {
    const s = makeLive2P(seed);
    const script = [
      [0, 'left', 'STRIKE'],
      [20, 'right', 'PARRY'],
      [900, 'right', 'FEINT'],
      [950, 'left', 'PARRY'],
      [1900, 'left', 'STRIKE'],
      [1910, 'right', 'STRIKE'],
      [2600, 'left', 'FEINT'],
      [2650, 'right', 'PARRY'],
    ];
    let t = 0;
    for (const [at, side, move] of script) {
      if (at > t) {
        advance(s, at - t);
        t = at;
      }
      submitMove(s, side, move);
    }
    advance(s, 1000);
    return {
      corePos: s.corePos,
      rngState: s.rngState,
      leftOd: s.players.left.overdrive,
      rightOd: s.players.right.overdrive,
      summary: getMatchSummary(s),
    };
  }
  const a = runScript(777);
  const b = runScript(777);
  assert.deepEqual(a, b);
});

test('All 3 AI personalities return valid moves and stay NaN/bounds-safe over full match', () => {
  for (const personality of AI_PERSONALITIES) {
    const s = createMatchState({ mode: '1p', aiPersonality: personality, seed: 42 });
    startMatch(s, { skipCountdown: true });
    for (let i = 0; i < 600; i += 1) {
      const m = chooseAiMove(s, 'right');
      assert.ok(m === null || MOVES.includes(m), `invalid AI move ${m}`);
      if (i % 45 === 0) {
        submitMove(s, 'left', MOVES[i % 3]);
      }
      stepMatch(s, 50);
      assert.ok(Number.isFinite(s.corePos) && s.corePos >= -100 && s.corePos <= 100);
      assert.ok(Number.isFinite(s.coreDisplayPos));
      assert.ok(Number.isFinite(s.players.left.overdrive));
      assert.ok(Number.isFinite(s.players.right.overdrive));
      if (s.phase === 'ended') break;
    }
  }
});

test('Sector mapping and Node-safe SkybreakerAudio no-op cleanly', () => {
  assert.equal(getSectorIndex(-100), 0);
  assert.equal(getSectorIndex(-40), 1);
  assert.equal(getSectorIndex(0), 2);
  assert.equal(getSectorIndex(40), 3);
  assert.equal(getSectorIndex(100), 4);

  const audio = new SkybreakerAudio();
  assert.equal(audio.isMuted(), false);
  assert.equal(audio.toggleMute(), true);
  assert.equal(audio.unlock(), false);
  audio.playEvent({ type: 'PARRY_REFLECT' });
  audio.updateCrowd(0.8);
});
