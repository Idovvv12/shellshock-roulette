import { describe, expect, it } from 'vitest';
import { applyAction } from '../src';
import { eventTypes, getP, makeGame, must, mustFail, play, rig, shoot } from './helpers';

describe('items', () => {
  it('magnifying glass records the chamber for the peeker only', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['magnifying_glass'] } });
    const events = must(play(state, 'p1', 'magnifying_glass'));
    expect(events).toContainEqual({ type: 'CHAMBER_PEEKED', playerId: 'p1', shell: 'live' });
    expect(state.knownShells).toEqual([{ viewer: 'p1', index: 0, shell: 'live' }]);
    expect(getP(state, 'p1').items).toHaveLength(0);
  });

  it('bandage heals 1 and refuses at full health', () => {
    const state = makeGame(3);
    rig(state, { shells: ['blank', 'blank', 'live'], turn: 'p1', clearItems: true, items: { p1: ['bandage', 'bandage'] } });
    expect(mustFail(play(state, 'p1', 'bandage'))).toMatch(/full health/);
    getP(state, 'p1').lives = 2;
    must(play(state, 'p1', 'bandage'));
    expect(getP(state, 'p1').lives).toBe(3);
  });

  it('ejector discards + reveals the chamber and reloads if it was the last shell', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['ejector'] } });
    const events = must(play(state, 'p1', 'ejector'));
    expect(events).toContainEqual({ type: 'SHELL_EJECTED', playerId: 'p1', shell: 'live' });
    expect(state.shells).toHaveLength(1);

    rig(state, { shells: ['blank'], items: { p1: ['ejector'] } });
    const events2 = must(play(state, 'p1', 'ejector'));
    expect(eventTypes(events2)).toContain('MAGAZINE_LOADED');
    expect(state.shells.length).toBeGreaterThan(0);
  });

  it('handcuffs cannot target self, the cuffed, or the same player twice in a row', () => {
    const state = makeGame(4);
    rig(state, { shells: ['blank', 'blank', 'live', 'live'], turn: 'p1', clearItems: true, items: { p1: ['handcuffs', 'handcuffs', 'handcuffs'] } });
    expect(mustFail(play(state, 'p1', 'handcuffs', 'p1'))).toMatch(/yourself/);
    must(play(state, 'p1', 'handcuffs', 'p2'));
    expect(mustFail(play(state, 'p1', 'handcuffs', 'p2'))).toMatch(/already cuffed/);
    getP(state, 'p2').handcuffed = false; // pretend the cuff was consumed
    expect(mustFail(play(state, 'p1', 'handcuffs', 'p2'))).toMatch(/twice in a row/);
    must(play(state, 'p1', 'handcuffs', 'p3'));
  });

  it('saw doubles live damage and is consumed even on a blank', () => {
    const state = makeGame(4);
    rig(state, { shells: ['live', 'blank', 'blank', 'live'], turn: 'p1', clearItems: true, items: { p1: ['saw'] } });
    must(play(state, 'p1', 'saw'));
    must(shoot(state, 'p1', 'p3'));
    expect(getP(state, 'p3').lives).toBe(1); // 3 - 2
    expect(state.sawActiveFor).toBeNull();

    const state2 = makeGame(4, 7);
    rig(state2, { shells: ['blank', 'live', 'live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['saw'] } });
    must(play(state2, 'p1', 'saw'));
    must(shoot(state2, 'p1', 'p1')); // blank, go again
    expect(state2.sawActiveFor).toBeNull(); // still consumed
  });

  it('steal moves a random item and needs a non-empty target hand', () => {
    const state = makeGame(3);
    rig(state, { shells: ['blank', 'live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['steal'], p2: ['bandage'] } });
    const events = must(play(state, 'p1', 'steal', 'p2'));
    expect(events).toContainEqual({ type: 'ITEM_STOLEN', by: 'p1', from: 'p2', item: 'bandage' });
    expect(getP(state, 'p1').items).toEqual(['bandage']);
    expect(getP(state, 'p2').items).toHaveLength(0);

    rig(state, { items: { p1: ['steal'] } });
    expect(mustFail(play(state, 'p1', 'steal', 'p2'))).toMatch(/no items/);
  });

  it('phone reveals a random NON-chamber shell and needs 2+ shells', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank', 'blank', 'live'], turn: 'p1', clearItems: true, items: { p1: ['phone'] } });
    const events = must(play(state, 'p1', 'phone'));
    const peek = events.find((e) => e.type === 'PHONE_PEEKED');
    if (!peek || peek.type !== 'PHONE_PEEKED') throw new Error('no phone event');
    expect(peek.index).toBeGreaterThanOrEqual(1);
    expect(peek.index).toBeLessThan(4);
    expect(peek.shell).toBe(state.shells[peek.index as number]);

    rig(state, { shells: ['live'], items: { p1: ['phone'] } });
    expect(mustFail(play(state, 'p1', 'phone'))).toMatch(/no shells beyond/);
  });

  it('shell swap flips the chamber and updates everyone who knew it', () => {
    const state = makeGame(3);
    rig(state, {
      shells: ['live', 'blank', 'blank'],
      turn: 'p1',
      clearItems: true,
      items: { p1: ['magnifying_glass', 'shell_swap'] },
    });
    must(play(state, 'p1', 'magnifying_glass'));
    must(play(state, 'p1', 'shell_swap'));
    expect(state.shells[0]).toBe('blank');
    expect(state.liveRemaining).toBe(0);
    expect(state.blankRemaining).toBe(3);
    expect(state.knownShells).toEqual([{ viewer: 'p1', index: 0, shell: 'blank' }]);
  });

  it('double barrel hits two targets, and a blank passes to the next seat', () => {
    const state = makeGame(4);
    rig(state, { shells: ['live', 'blank', 'blank', 'live'], turn: 'p1', clearItems: true, items: { p1: ['double_barrel'] } });
    must(play(state, 'p1', 'double_barrel', undefined, ['p2', 'p3']));
    expect(getP(state, 'p2').lives).toBe(2);
    expect(getP(state, 'p3').lives).toBe(2);
    expect(state.turnPlayer).toBe('p2'); // next seat after p1

    const state2 = makeGame(4, 9);
    rig(state2, { shells: ['blank', 'live', 'live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['double_barrel'] } });
    must(play(state2, 'p1', 'double_barrel', undefined, ['p3', 'p4']));
    expect(getP(state2, 'p3').lives).toBe(3);
    expect(state2.turnPlayer).toBe('p2'); // blank DB never hands the gun to a target
  });

  it('double barrel validates two distinct living targets', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['double_barrel'] } });
    expect(mustFail(play(state, 'p1', 'double_barrel', undefined, ['p2', 'p2']))).toMatch(/different/);
  });
});

describe("reaction window / Don't Do That", () => {
  it('opens a window when someone else holds DDT, and cancel voids the card', () => {
    const state = makeGame(3);
    rig(state, {
      shells: ['live', 'blank', 'blank'],
      turn: 'p1',
      clearItems: true,
      items: { p1: ['magnifying_glass'], p2: ['dont_do_that'] },
    });
    const events = must(play(state, 'p1', 'magnifying_glass'));
    expect(eventTypes(events)).toContain('REACTION_OPENED');
    expect(state.phase).toBe('reaction');
    expect(eventTypes(events)).not.toContain('CHAMBER_PEEKED');

    const cancelEvents = must(applyAction(state, { type: 'REACT_CANCEL', actor: 'p2' }));
    expect(cancelEvents).toContainEqual({
      type: 'ITEM_CANCELED',
      playedBy: 'p1',
      item: 'magnifying_glass',
      canceledBy: 'p2',
    });
    expect(state.phase).toBe('turn');
    expect(state.turnPlayer).toBe('p1'); // turn continues
    expect(state.knownShells).toHaveLength(0); // effect never happened
    expect(getP(state, 'p1').items).toHaveLength(0); // card lost anyway
    expect(getP(state, 'p2').items).toHaveLength(0); // DDT consumed
  });

  it('resolves when every holder passes', () => {
    const state = makeGame(4);
    rig(state, {
      shells: ['live', 'blank', 'live', 'blank'],
      turn: 'p1',
      clearItems: true,
      items: { p1: ['magnifying_glass'], p2: ['dont_do_that'], p3: ['dont_do_that'] },
    });
    must(play(state, 'p1', 'magnifying_glass'));
    must(applyAction(state, { type: 'REACT_PASS', actor: 'p2' }));
    expect(state.phase).toBe('reaction'); // p3 still deciding
    const events = must(applyAction(state, { type: 'REACT_PASS', actor: 'p3' }));
    expect(eventTypes(events)).toContain('CHAMBER_PEEKED');
    expect(state.phase).toBe('turn');
  });

  it('resolves on timeout', () => {
    const state = makeGame(3);
    rig(state, {
      shells: ['blank', 'live', 'blank'],
      turn: 'p1',
      clearItems: true,
      items: { p1: ['saw'], p2: ['dont_do_that'] },
    });
    must(play(state, 'p1', 'saw'));
    const events = must(applyAction(state, { type: 'REACTION_TIMEOUT' }));
    expect(eventTypes(events)).toContain('SAW_ACTIVATED');
    expect(state.sawActiveFor).toBe('p1');
  });

  it('a canceled double barrel leaves the shooter their normal shot', () => {
    const state = makeGame(3);
    rig(state, {
      shells: ['live', 'blank', 'blank'],
      turn: 'p1',
      clearItems: true,
      items: { p1: ['double_barrel'], p3: ['dont_do_that'] },
    });
    must(play(state, 'p1', 'double_barrel', undefined, ['p2', 'p3']));
    must(applyAction(state, { type: 'REACT_CANCEL', actor: 'p3' }));
    expect(getP(state, 'p2').lives).toBe(4); // unharmed
    expect(state.turnPlayer).toBe('p1');
    must(shoot(state, 'p1', 'p2')); // normal shot still available
    expect(getP(state, 'p2').lives).toBe(3);
  });

  it('DDT cannot be played proactively and cannot cancel a shot', () => {
    const state = makeGame(3);
    rig(state, { shells: ['live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['dont_do_that'] } });
    expect(mustFail(play(state, 'p1', 'dont_do_that'))).toMatch(/reaction/);
    // Shots never open a reaction window:
    rig(state, { items: { p2: ['dont_do_that'] } });
    const events = must(shoot(state, 'p1', 'p2'));
    expect(eventTypes(events)).not.toContain('REACTION_OPENED');
  });

  it('no reaction window opens when nobody else holds DDT', () => {
    const state = makeGame(2);
    rig(state, { shells: ['live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['magnifying_glass'] } });
    const events = must(play(state, 'p1', 'magnifying_glass'));
    expect(eventTypes(events)).toContain('CHAMBER_PEEKED');
    expect(state.phase).toBe('turn');
  });
});

describe('trading', () => {
  it('full propose -> accept cycle moves items and tokens, one completed trade per turn', () => {
    const state = makeGame(3);
    rig(state, { shells: ['blank', 'live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['bandage'], p2: ['saw'] } });
    getP(state, 'p2').grudgeTokens = 1;

    must(
      applyAction(state, {
        type: 'PROPOSE_TRADE',
        actor: 'p1',
        to: 'p2',
        offerItems: ['bandage'],
        offerTokens: 0,
        requestItems: ['saw'],
        requestTokens: 1,
      }),
    );
    must(applyAction(state, { type: 'RESPOND_TRADE', actor: 'p2', accept: true }));

    expect(getP(state, 'p1').items).toEqual(['saw']);
    expect(getP(state, 'p2').items).toEqual(['bandage']);
    expect(getP(state, 'p1').grudgeTokens).toBe(1);
    expect(getP(state, 'p2').grudgeTokens).toBe(0);

    const again = applyAction(state, {
      type: 'PROPOSE_TRADE',
      actor: 'p1',
      to: 'p2',
      offerItems: ['saw'],
      offerTokens: 0,
      requestItems: [],
      requestTokens: 0,
    });
    expect(mustFail(again)).toMatch(/one completed trade/);
  });

  it('decline, cancel, and validation paths', () => {
    const state = makeGame(3);
    rig(state, { shells: ['blank', 'live'], turn: 'p1', clearItems: true, items: { p1: ['bandage'] } });

    expect(
      mustFail(
        applyAction(state, {
          type: 'PROPOSE_TRADE',
          actor: 'p2',
          to: 'p1',
          offerItems: [],
          offerTokens: 0,
          requestItems: [],
          requestTokens: 1,
        }),
      ),
    ).toMatch(/your turn/);

    must(
      applyAction(state, {
        type: 'PROPOSE_TRADE',
        actor: 'p1',
        to: 'p2',
        offerItems: ['bandage'],
        offerTokens: 0,
        requestItems: ['saw'],
        requestTokens: 0,
      }),
    );
    // p2 doesn't own a saw -> accept must fail, trade stays pending
    expect(mustFail(applyAction(state, { type: 'RESPOND_TRADE', actor: 'p2', accept: true }))).toMatch(/requested items/);
    must(applyAction(state, { type: 'RESPOND_TRADE', actor: 'p2', accept: false }));
    expect(state.pendingTrade).toBeNull();
    expect(getP(state, 'p1').items).toEqual(['bandage']); // nothing moved
  });

  it('shooting cancels a pending trade', () => {
    const state = makeGame(3);
    rig(state, { shells: ['blank', 'live', 'blank'], turn: 'p1', clearItems: true, items: { p1: ['bandage'] } });
    must(
      applyAction(state, {
        type: 'PROPOSE_TRADE',
        actor: 'p1',
        to: 'p2',
        offerItems: ['bandage'],
        offerTokens: 0,
        requestItems: [],
        requestTokens: 0,
      }),
    );
    const events = must(shoot(state, 'p1', 'p1'));
    expect(eventTypes(events)).toContain('TRADE_CANCELED');
    expect(state.pendingTrade).toBeNull();
  });
});
