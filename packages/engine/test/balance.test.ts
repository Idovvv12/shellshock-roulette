import { describe, expect, it } from 'vitest';
import { ITEM_DEFS, tierWeightsFor } from '@shellshock/shared';
import { drawItemsForPlayer } from '../src';
import { getP, makeGame } from './helpers';

describe('balance mechanics', () => {
  it('tier weights ramp up magazine by magazine and always sum to 1', () => {
    const m1 = tierWeightsFor(1);
    const m2 = tierWeightsFor(2);
    const m5 = tierWeightsFor(5);
    for (const w of [m1, m2, m5]) {
      expect(w.common + w.uncommon + w.rare).toBeCloseTo(1, 10);
    }
    // later magazines must never get stingier
    expect(m1.rare).toBeLessThan(m2.rare);
    expect(m2.rare).toBeLessThan(m5.rare);
    expect(m1.common).toBeGreaterThan(m5.common);
    // magazine 3+ is flat (no runaway scaling)
    expect(tierWeightsFor(3)).toEqual(tierWeightsFor(9));
  });

  it('desperation draw: a 1-life player never reloads into an all-common hand', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const state = makeGame(3, seed);
      const p = getP(state, 'p1');
      p.items = [];
      p.lives = 1;
      const drawn = drawItemsForPlayer(state, p);
      expect(drawn.length).toBeGreaterThan(0);
      const nonCommon = drawn.filter((i) => ITEM_DEFS[i].tier !== 'common');
      expect(nonCommon.length).toBeGreaterThan(0);
    }
  });

  it('desperation draw only triggers at exactly 1 life', () => {
    // any life total above 1 takes the plain path: identical seeds, identical draws
    const a = makeGame(3, 123);
    const pa = getP(a, 'p1');
    pa.items = [];
    pa.lives = pa.maxLives;
    const healthyDrawn = drawItemsForPlayer(a, pa);

    const b = makeGame(3, 123);
    const pb = getP(b, 'p1');
    pb.items = [];
    pb.lives = 2;
    const woundedDrawn = drawItemsForPlayer(b, pb);

    expect(woundedDrawn).toEqual(healthyDrawn);
  });
});
