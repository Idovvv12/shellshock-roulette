import { describe, expect, it } from 'vitest';
import { applyAction } from '../src';
import { eventTypes, getP, makeGame, must, mustFail, play, rig, shoot } from './helpers';

describe('turn resolution table (design §1)', () => {
  it('self + blank: shooter goes again', () => {
    const state = makeGame(3);
    rig(state, { shells: ['blank', 'live', 'live'], turn: 'p1', clearItems: true });
    const events = must(shoot(state, 'p1', 'p1'));
    expect(state.turnPlayer).toBe('p1');
    expect(events).toContainEqual({ type: 'GUN_PASSED', from: 'p1', to: 'p1', reason: 'go_again' });
    expect(getP(state, 'p1').lives).toBe(4);
  });

  it('self + live: shooter loses a life, gun passes to next seat', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true });
    must(shoot(state, 'p1', 'p1'));
    expect(getP(state, 'p1').lives).toBe(3);
    expect(state.turnPlayer).toBe('p2');
  });

  it('other + blank: gun passes to the target', () => {
    const state = makeGame(3);
    rig(state, { shells: ['blank', 'live', 'live'], turn: 'p1', clearItems: true });
    must(shoot(state, 'p1', 'p3'));
    expect(state.turnPlayer).toBe('p3');
    expect(getP(state, 'p3').lives).toBe(4);
  });

  it('other + live: target loses a life, gun passes to next seat (NOT back to shooter)', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true });
    must(shoot(state, 'p1', 'p3'));
    expect(getP(state, 'p3').lives).toBe(3);
    expect(state.turnPlayer).toBe('p2');
  });

  it('rejects shooting out of turn and shooting the dead', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank'], turn: 'p1', clearItems: true });
    expect(mustFail(shoot(state, 'p2', 'p1'))).toMatch(/not your turn/);
    getP(state, 'p3').eliminated = true;
    expect(mustFail(shoot(state, 'p1', 'p3'))).toMatch(/invalid target/);
  });

  it('elimination ends the game and crowns the last player standing', () => {
    const state = makeGame(2);
    rig(state, { shells: ['live', 'blank'], turn: 'p1', clearItems: true });
    getP(state, 'p2').lives = 1;
    const events = must(shoot(state, 'p1', 'p2'));
    expect(eventTypes(events)).toContain('PLAYER_ELIMINATED');
    expect(state.phase).toBe('game_over');
    expect(state.winner).toBe('p1');
    expect(mustFail(shoot(state, 'p1', 'p1'))).toMatch(/game is over/);
  });

  it('empty magazine reloads automatically and keeps the flow going', () => {
    const state = makeGame(2);
    rig(state, { shells: ['blank'], turn: 'p1', clearItems: true });
    const events = must(shoot(state, 'p1', 'p1'));
    expect(eventTypes(events)).toContain('MAGAZINE_LOADED');
    expect(state.magazineNumber).toBe(2);
    expect(state.shells.length).toBeGreaterThan(0);
    expect(state.turnPlayer).toBe('p1'); // go-again survives the reload
  });

  it('handcuffed player is skipped when the gun passes to them', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['handcuffs'] } });
    must(play(state, 'p1', 'handcuffs', 'p2'));
    const events = must(shoot(state, 'p1', 'p3')); // live -> next seat would be p2
    expect(events).toContainEqual({ type: 'TURN_SKIPPED', playerId: 'p2' });
    expect(state.turnPlayer).toBe('p3');
    expect(getP(state, 'p2').handcuffed).toBe(false); // consumed
  });

  it('turn timeout forces a self-shot', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true });
    must(applyAction(state, { type: 'TURN_TIMEOUT' }));
    expect(getP(state, 'p1').lives).toBe(3);
    expect(state.turnPlayer).toBe('p2');
  });
});

describe('grudge system', () => {
  function marked(state: ReturnType<typeof makeGame>): void {
    // p1 shoots p2 with a blank -> gun to p2, mark p1 -> p2
    rig(state, { shells: ['blank', 'live', 'blank', 'blank'], turn: 'p1', clearItems: true });
    must(shoot(state, 'p1', 'p2'));
  }

  it('shooting another player plants a grudge mark', () => {
    const state = makeGame(3);
    marked(state);
    expect(state.grudgeMarks).toContainEqual({ from: 'p1', to: 'p2' });
    expect(state.turnPlayer).toBe('p2');
  });

  it('reflex shot straight back is FLAT: saw suppressed, draw penalty applied', () => {
    const state = makeGame(3);
    marked(state);
    rig(state, { items: { p2: ['saw'] } });
    must(play(state, 'p2', 'saw'));
    const events = must(shoot(state, 'p2', 'p1')); // live shell, straight back
    const shot = events.find((e) => e.type === 'SHOT_FIRED');
    expect(shot && shot.type === 'SHOT_FIRED' && shot.flat).toBe(true);
    expect(shot && shot.type === 'SHOT_FIRED' && shot.damagePerTarget).toBe(1); // saw suppressed
    expect(getP(state, 'p1').lives).toBe(3);
    expect(getP(state, 'p2').skipNextDraws).toBe(1);
    expect(eventTypes(events)).toContain('FLAT_SHOT');
  });

  it('shooting a third player instead banks a grudge token', () => {
    const state = makeGame(3);
    marked(state);
    const events = must(shoot(state, 'p2', 'p3'));
    expect(eventTypes(events)).toContain('GRUDGE_BANKED');
    expect(getP(state, 'p2').grudgeTokens).toBe(1);
    expect(state.grudgeMarks.some((m) => m.to === 'p2')).toBe(false);
  });

  it('shooting yourself also banks the token (risk rewarded)', () => {
    const state = makeGame(3);
    marked(state);
    must(shoot(state, 'p2', 'p2'));
    expect(getP(state, 'p2').grudgeTokens).toBe(1);
  });

  it('marks expire at reload without banking', () => {
    const state = makeGame(2);
    rig(state, { shells: ['blank', 'live'], turn: 'p1', clearItems: true });
    must(shoot(state, 'p1', 'p2')); // mark p1->p2, gun to p2
    must(shoot(state, 'p2', 'p2')); // live self -> banks token AND empties magazine -> reload
    expect(state.magazineNumber).toBe(2);
    expect(state.grudgeMarks).toHaveLength(0);
  });

  it('an active shield blocks a live shot and is consumed', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true });
    getP(state, 'p2').shieldActive = true;

    const events = must(shoot(state, 'p1', 'p2'));
    expect(eventTypes(events)).toContain('SHOT_BLOCKED');
    expect(getP(state, 'p2').lives).toBe(4);
    expect(getP(state, 'p2').shieldActive).toBe(false);
  });

  it('a blocked blank does NOT hand the gun to the target', () => {
    const state = makeGame(4);
    rig(state, { shells: ['blank', 'live', 'live', 'blank'], turn: 'p1', clearItems: true });
    getP(state, 'p3').grudgeTokens = 1;
    getP(state, 'p3').shieldActive = true;
    must(shoot(state, 'p1', 'p3'));
    expect(state.turnPlayer).toBe('p2'); // next seat, not p3
  });

  it('redeems 4 grudge tokens for a chosen card', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true });
    getP(state, 'p1').grudgeTokens = 4;
    const events = must(applyAction(state, { type: 'REDEEM_GRUDGE', actor: 'p1', item: 'saw' }));
    expect(events).toContainEqual({ type: 'GRUDGE_REDEEMED', playerId: 'p1', item: 'saw' });
    expect(getP(state, 'p1').items).toContain('saw');
    expect(getP(state, 'p1').grudgeTokens).toBe(0);
  });

  it('rejects redeeming with fewer than 4 grudge tokens', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true });
    getP(state, 'p1').grudgeTokens = 3;
    mustFail(applyAction(state, { type: 'REDEEM_GRUDGE', actor: 'p1', item: 'saw' }));
    expect(getP(state, 'p1').grudgeTokens).toBe(3);
  });
});
