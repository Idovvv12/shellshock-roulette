import { describe, expect, it } from 'vitest';
import {
  DDT_MATCH_CAP,
  MAX_SHELL_GAP,
  MIN_EACH_SHELL,
  RARE_PER_MAGAZINE_CAP,
  SCALING,
  type GameState,
  type ShellType,
} from '@shellshock/shared';
import { applyAction, buildView, createGame, drawItemsForPlayer, generateMagazine, redactEventFor } from '../src';
import { getP, makeGame, must, play, rig, shoot } from './helpers';

describe('magazine constraints', () => {
  it('every generated magazine respects range, gap and minimums (fuzz over 300 seeds x 4 sizes)', () => {
    for (const count of [2, 3, 4, 5] as const) {
      for (let seed = 1; seed <= 300; seed++) {
        const state = makeGame(count, seed);
        for (let i = 0; i < 5; i++) {
          const mag = generateMagazine(state);
          const total = mag.live + mag.blank;
          expect(total).toBeGreaterThanOrEqual(SCALING[count].shellsMin);
          expect(total).toBeLessThanOrEqual(SCALING[count].shellsMax);
          expect(Math.abs(mag.live - mag.blank)).toBeLessThanOrEqual(MAX_SHELL_GAP);
          expect(mag.live).toBeGreaterThanOrEqual(MIN_EACH_SHELL);
          expect(mag.blank).toBeGreaterThanOrEqual(MIN_EACH_SHELL);
        }
      }
    }
  });
});

describe('item draw caps', () => {
  it('never exceeds hand cap, rare-per-magazine caps, or the DDT match cap', () => {
    const state = makeGame(5, 123);
    const p = getP(state, 'p1');
    let shellSwaps = 0;
    let doubleBarrels = 0;
    let ddts = 0;
    for (let i = 0; i < 300; i++) {
      p.items = [];
      const drawn = drawItemsForPlayer(state, p);
      expect(p.items.length).toBeLessThanOrEqual(SCALING[5].handCap);
      shellSwaps += drawn.filter((d) => d === 'shell_swap').length;
      doubleBarrels += drawn.filter((d) => d === 'double_barrel').length;
      ddts += drawn.filter((d) => d === 'dont_do_that').length;
    }
    expect(shellSwaps).toBeLessThanOrEqual(RARE_PER_MAGAZINE_CAP);
    expect(doubleBarrels).toBeLessThanOrEqual(RARE_PER_MAGAZINE_CAP);
    expect(ddts).toBeLessThanOrEqual(DDT_MATCH_CAP);
  });

  it('flat-shot penalty skips one draw on the next reload', () => {
    const state = makeGame(3, 5);
    const p = getP(state, 'p1');
    p.items = [];
    p.skipNextDraws = 1;
    const drawn = drawItemsForPlayer(state, p);
    expect(drawn.length).toBeLessThanOrEqual(SCALING[3].itemsPerReload - 1);
    expect(p.skipNextDraws).toBe(0);
  });
});

describe('views and redaction (no info leaks)', () => {
  it('hands are public but the shell order never leaks to living players', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['saw'], p2: ['bandage'] } });
    const view = buildView(state, 'p1');
    expect(view.you?.items).toEqual(['saw']);
    expect(view.spectator).toBeNull();
    expect(JSON.stringify(view)).not.toContain('"shellOrder"');
    const p2Public = view.players.find((p) => p.id === 'p2');
    expect(p2Public?.itemCount).toBe(1);
    expect(p2Public?.items).toEqual(['bandage']);
  });

  it('eliminated players get the omniscient spectator view', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'live', 'blank'], turn: 'p1', clearItems: true, items: { p2: ['saw'] } });
    getP(state, 'p3').lives = 1;
    must(shoot(state, 'p1', 'p3'));
    const view = buildView(state, 'p3');
    expect(view.spectator).not.toBeNull();
    expect(view.spectator?.hands['p2']).toEqual(['saw']);
    expect(view.spectator?.shellOrder).toEqual(state.shells);
  });

  it('private peek events are stripped for other viewers', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['magnifying_glass'] } });
    const events = must(play(state, 'p1', 'magnifying_glass'));
    const peek = events.find((e) => e.type === 'CHAMBER_PEEKED');
    if (!peek) throw new Error('no peek event');
    const forOwner = redactEventFor(peek, 'p1', state);
    const forOther = redactEventFor(peek, 'p2', state);
    expect(forOwner).toHaveProperty('shell', 'live');
    expect(forOther).not.toHaveProperty('shell');
  });

  it('shell swap does not leak the chamber through the public odds readout', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['shell_swap'] } });
    const before = buildView(state, 'p2');
    must(play(state, 'p1', 'shell_swap'));
    const after = buildView(state, 'p2');
    expect(after.liveRemaining).toBe(before.liveRemaining);
    expect(after.blankRemaining).toBe(before.blankRemaining);
    // but the truth did change:
    expect(state.liveRemaining).toBe(0);
  });

  it('steal reveals the stolen item to everyone (hands are public)', () => {
    const state = makeGame(3);
    rig(state, { shells: ['blank', 'live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['steal'], p2: ['saw'] } });
    const events = must(play(state, 'p1', 'steal', 'p2'));
    const stolen = events.find((e) => e.type === 'ITEM_STOLEN');
    if (!stolen) throw new Error('no steal event');
    expect(redactEventFor(stolen, 'p1', state)).toHaveProperty('item', 'saw');
    expect(redactEventFor(stolen, 'p2', state)).toHaveProperty('item', 'saw');
    expect(redactEventFor(stolen, 'p3', state)).toHaveProperty('item', 'saw');
  });
});

describe('determinism', () => {
  function playScripted(seed: number): GameState {
    const players = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
    ];
    const { state } = createGame({ players, seed });
    for (let i = 0; i < 200 && state.phase !== 'game_over'; i++) {
      // deterministic policy: alternate self-shots and shots at the next seat
      const actor = state.turnPlayer;
      const others = state.players.filter((p) => !p.eliminated && p.id !== actor);
      const target = i % 3 === 0 && others[0] ? others[0].id : actor;
      const res = applyAction(state, { type: 'SHOOT', actor, target });
      if (!res.ok) throw new Error(res.error);
    }
    return state;
  }

  it('same seed + same actions = identical final state', () => {
    const a = playScripted(777);
    const b = playScripted(777);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('matches always terminate (fuzz: 100 seeds of scripted games)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const state = playScripted(seed);
      expect(state.phase).toBe('game_over');
      expect(state.winner).not.toBeNull();
    }
  });
});

describe('endgame pressure', () => {
  it('double barrel killing the last two others ends the game before self-damage', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['double_barrel', 'saw'] } });
    getP(state, 'p2').lives = 1;
    getP(state, 'p3').lives = 1;
    must(play(state, 'p1', 'double_barrel', undefined, ['p2', 'p3']));
    expect(state.phase).toBe('game_over');
    expect(state.winner).toBe('p1');
  });

  it('shells never go negative and counters stay consistent across a long game', () => {
    const state = makeGame(4, 99);
    for (let i = 0; i < 300 && state.phase !== 'game_over'; i++) {
      const live = state.shells.filter((s: ShellType) => s === 'live').length;
      expect(live).toBe(state.liveRemaining);
      expect(state.shells.length - live).toBe(state.blankRemaining);
      const res = applyAction(state, { type: 'SHOOT', actor: state.turnPlayer, target: state.turnPlayer });
      if (!res.ok) throw new Error(res.error);
    }
  });
});
