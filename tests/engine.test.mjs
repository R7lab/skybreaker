import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG,
  MOVES,
  AI_PERSONALITIES,
  createMatchState,
  startMatch,
  submitMove,
  submitCrowdCheer,
  isSurgeActive,
  stepMatch,
  drainEvents,
  chooseAiMove,
  getSectorIndex,
  getClutchPlaybackFrame,
  getMatchSummary,
  buildChallengeUrl,
  parseChallengeParams,
  SkybreakerAudio,
} from '../engine.js';
import { encodeQrMatrix } from '../qr.js';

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
  audio.playEvent({ type: 'SURGE_START' });
  audio.playEvent({ type: 'CROWD_CHEER', surge: true });
  audio.updateCrowd(0.8);
});

test('?seed= challenge URL parsing & deterministic duel equivalence', () => {
  const url = buildChallengeUrl(4242, 'closer');
  assert.equal(url, 'https://r7ai.xyz/skybreaker/?seed=4242&rival=closer');

  const parsed = parseChallengeParams('?seed=4242&rival=closer');
  assert.deepEqual(parsed, { hasChallenge: true, seed: 4242, rival: 'closer' });

  const fallbackRival = parseChallengeParams('?seed=99&rival=invalid');
  assert.deepEqual(fallbackRival, { hasChallenge: true, seed: 99, rival: 'trickster' });

  const badSeed = parseChallengeParams('?seed=abc&rival=wall');
  assert.deepEqual(badSeed, { hasChallenge: false, seed: null, rival: 'wall' });

  function runFromUrl(search) {
    const p = parseChallengeParams(search);
    const s = createMatchState({ mode: '1p', aiPersonality: p.rival, seed: p.seed });
    startMatch(s, { skipCountdown: true });
    for (let i = 0; i < 120; i += 1) {
      if (i % 15 === 0) submitMove(s, 'left', MOVES[(i / 15) % 3]);
      stepMatch(s, CONFIG.FIXED_DT_MS);
    }
    return {
      corePos: s.corePos,
      rngState: s.rngState,
      leftOd: s.players.left.overdrive,
      rightOd: s.players.right.overdrive,
      crowdTug: s.crowdTug,
      winner: s.winner,
    };
  }
  assert.deepEqual(
    runFromUrl('?seed=4242&rival=closer'),
    runFromUrl('?seed=4242&rival=closer')
  );
  assert.notDeepEqual(
    runFromUrl('?seed=4242&rival=closer'),
    runFromUrl('?seed=4243&rival=closer')
  );
});

test('Crowd Hype strictly caps Overdrive drip at +12 per round per side', () => {
  const s = makeLive2P(515);
  assert.equal(isSurgeActive(s), false);

  let totalAdded = 0;
  for (let i = 0; i < 10; i += 1) {
    const res = submitCrowdCheer(s, 'left');
    assert.equal(res.applied, true);
    assert.equal(res.multiplier, 1);
    totalAdded += res.overdriveAdded;
    if (i < 6) {
      assert.equal(res.overdriveAdded, CONFIG.CROWD_BOOST_AMOUNT);
    } else {
      assert.equal(res.overdriveAdded, 0);
      assert.equal(res.capped, true);
    }
    advance(s, CONFIG.CROWD_COOLDOWN_MS + 20);
  }
  assert.equal(totalAdded, CONFIG.CROWD_OD_CAP_PER_ROUND);
  assert.equal(s.crowdGranted.left, 12);
  assert.equal(s.players.left.overdrive, 12);
  assert.ok(s.crowdTug < 0, 'left cheers should pull tug-of-war gauge left (< 0)');
  assert.equal(s.crowdGranted.right, 0, 'right cap must remain independent');

  // Cooldown check prevents same-tick spam
  const spam = submitCrowdCheer(s, 'right');
  assert.equal(spam.applied, true);
  const blocked = submitCrowdCheer(s, 'right');
  assert.equal(blocked.applied, false);
});

test('Final-15s Surge doubles Crowd Hype multiplier and emits SURGE_START once', () => {
  const s = makeLive2P(909);
  advance(s, CONFIG.MATCH_DURATION_MS - CONFIG.SURGE_THRESHOLD_MS - 200);
  assert.equal(isSurgeActive(s), false);

  const before = submitCrowdCheer(s, 'right');
  assert.equal(before.applied, true);
  assert.equal(before.multiplier, 1);
  assert.equal(before.overdriveAdded, 2);

  advance(s, 300);
  assert.equal(isSurgeActive(s), true);
  const surgeEvents = drainEvents(s).filter((e) => e.type === 'SURGE_START');
  assert.equal(surgeEvents.length, 1);

  const during = submitCrowdCheer(s, 'right');
  assert.equal(during.applied, true);
  assert.equal(during.surge, true);
  assert.equal(during.multiplier, 2);
  assert.equal(during.overdriveAdded, 4);

  // Advance further and confirm SURGE_START does not repeat
  advance(s, 500);
  assert.equal(drainEvents(s).filter((e) => e.type === 'SURGE_START').length, 0);

  // Cap of +12 still holds during surge
  for (let i = 0; i < 6; i += 1) {
    submitCrowdCheer(s, 'right');
    advance(s, CONFIG.CROWD_COOLDOWN_MS + 20);
  }
  assert.equal(s.crowdGranted.right, CONFIG.CROWD_OD_CAP_PER_ROUND);
  assert.equal(s.players.right.overdrive, CONFIG.CROWD_OD_CAP_PER_ROUND);
});

test('qr.js encodes valid ISO/IEC 18004 matrices across Versions 1-6 EC=M', () => {
  const cases = [
    ['hello', 21],                                 // V1 (14 max bytes)
    ['https://r7ai.xyz/s', 25],                    // V2 (26 max bytes)
    ['https://r7ai.xyz/skybreaker/?seed=42', 29],  // V3 (42 max bytes)
    ['https://r7ai.xyz/skybreaker/?seed=4294967295&rival=trickster', 33], // V4 (62 max bytes)
    ['a'.repeat(80), 37],                          // V5 (84 max bytes)
    ['a'.repeat(100), 41],                         // V6 (106 max bytes)
  ];

  for (const [text, expectedSize] of cases) {
    const mat = encodeQrMatrix(text);
    assert.equal(mat.length, expectedSize, `wrong size for "${text.slice(0, 20)}"`);
    for (const row of mat) {
      assert.equal(row.length, expectedSize);
      for (const cell of row) {
        assert.ok(cell === 0 || cell === 1);
      }
    }
    const n = expectedSize;
    // Verify 3 finder pattern centers are 3x3 dark squares
    for (const [top, left] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      for (let dr = 0; dr < 7; dr += 1) {
        assert.equal(mat[top + dr][left], 1);
        assert.equal(mat[top + dr][left + 6], 1);
      }
      for (let dc = 0; dc < 7; dc += 1) {
        assert.equal(mat[top][left + dc], 1);
        assert.equal(mat[top + 6][left + dc], 1);
      }
      assert.equal(mat[top + 3][left + 3], 1);
    }
    // Verify dark module at (n - 8, 8)
    assert.equal(mat[n - 8][8], 1);
    // Verify timing patterns alternate on row 6 and col 6
    for (let i = 8; i < n - 8; i += 1) {
      assert.equal(mat[6][i], i % 2 === 0 ? 1 : 0);
      assert.equal(mat[i][6], i % 2 === 0 ? 1 : 0);
    }
  }

  assert.throws(() => encodeQrMatrix('a'.repeat(120)), RangeError);
});

test('BRIDGE KO refreshes clutchFrames so replay matches final KO moment', () => {
  const s = makeLive2P(303);
  // First create an early PARRY REVERSAL peak at t ~ 0.2s
  assert.equal(submitMove(s, 'right', 'PARRY'), true);
  advance(s, 40);
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  advance(s, 1800);
  assert.equal(s.clutchLabel, 'PARRY REVERSAL');
  assert.ok(s.clutchFrames.length > 0);
  const earlyLastPos = s.clutchFrames[s.clutchFrames.length - 1].corePos;
  assert.ok(earlyLastPos < 0);

  // Move forward and land a BRIDGE KO at t > 5s
  advance(s, 3500);
  s.corePos = 90;
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  advance(s, 160);
  assert.equal(s.phase, 'ended');
  assert.equal(s.winReason, 'KO');
  assert.equal(s.clutchLabel, 'BRIDGE KO');
  const koLastFrame = s.clutchFrames[s.clutchFrames.length - 1];
  assert.equal(koLastFrame.corePos, 100, 'clutch replay must end on the KO frame, not stale earlier highlight');
});

test('PARRY enforces startupMs before reflecting STRIKE', () => {
  const s = makeLive2P(404);
  assert.equal(submitMove(s, 'left', 'STRIKE'), true);
  // Advance 4 exact fixed frames (66.67ms < STRIKE.startupMs = 70ms)
  advance(s, CONFIG.FIXED_DT_MS * 4);
  assert.equal(submitMove(s, 'right', 'PARRY'), true);
  // Advance 1 exact fixed frame: STRIKE hits at 83.33ms while PARRY is at 16.67ms (< startupMs = 20ms)
  advance(s, CONFIG.FIXED_DT_MS);
  assert.equal(s.players.right.stats.reflects, 0, 'frame-1 parry must not reflect before startupMs');
  assert.equal(s.corePos, CONFIG.STRIKE_PUSH, 'strike should land cleanly before parry startup finishes');
});

test('Crowd Hype ignores active Overdrive burn and startMatch resets names on mode switch', () => {
  const s = makeLive2P(606);
  s.players.left.overdrive = 100;
  s.players.left.overdriveMs = 2000;
  const duringOd = submitCrowdCheer(s, 'left');
  assert.equal(duringOd.applied, true);
  assert.equal(duringOd.overdriveAdded, 0);
  assert.equal(s.crowdGranted.left, 0, 'must not burn +12 round cap while already in Overdrive');

  // Switching 2p -> 1p resets left player name back to default YOU
  assert.equal(s.players.left.name, 'PILOT 1');
  startMatch(s, { mode: '1p', aiPersonality: 'wall', skipCountdown: true });
  assert.equal(s.players.left.name, 'YOU');
  assert.equal(s.players.right.name, 'AEGIS WALL');
});

test('AI controller tracks opponent moveSeq independently of its own moves', () => {
  const s = createMatchState({ mode: '1p', aiPersonality: 'trickster', seed: 808 });
  startMatch(s, { skipCountdown: true });
  assert.equal(s.oppMoveSeq, 0);
  assert.equal(submitMove(s, 'right', 'STRIKE'), true);
  assert.equal(s.moveSeq, 1);
  assert.equal(s.oppMoveSeq, 0, 'AI move must not bump oppMoveSeq');
  assert.equal(submitMove(s, 'left', 'PARRY'), true);
  assert.equal(s.oppMoveSeq, 1, 'left player move must bump oppMoveSeq');
});
