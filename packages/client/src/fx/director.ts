import { gsap } from 'gsap';
import { flushSync } from 'react-dom';
import { ITEM_DEFS, type GameEvent, type GameView, type PlayerId, type ShellType } from '@shellshock/shared';
import * as sfx from '../audio/sfx';
import { humanize } from '../store';
import { seatAngleDeg } from './geometry';

/**
 * Imperative animation engine. React owns persistent DOM (plaques, gun,
 * tray, hand); this module only ever *tweens* properties on that DOM
 * (transform/opacity/filter — compositor-friendly) or spawns short-lived
 * elements into a dedicated `fxLayer` that React never touches, so the
 * two systems never fight over reconciliation.
 */
export interface FxContext {
  root: HTMLElement;
  fxLayer: HTMLElement;
  flashEl: HTMLElement;
  vignetteEl: HTMLElement;
  dimEl: HTMLElement;
  gctx: gsap.Context;
  reducedRef: { current: boolean };
  aliveRef: { current: boolean };
  myId: PlayerId;
  /**
   * Reveal this batch's resulting state (hearts, eliminations, the win
   * screen). Called at the exact impact beat of a shot so hearts drop WITH
   * the shatter — not before it (authoritative jump) or long after it
   * (waiting for the trailing gun-pass animation). Idempotent per batch.
   */
  commit: () => void;
}

interface ShotFollow {
  lifeLost: Extract<GameEvent, { type: 'LIFE_LOST' }>[];
  eliminated: Extract<GameEvent, { type: 'PLAYER_ELIMINATED' }>[];
  blocked: Extract<GameEvent, { type: 'SHOT_BLOCKED' }>[];
}

function esc(id: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&');
}

function withCtx<T>(ctx: FxContext, build: () => T): T {
  return ctx.gctx.add(build);
}

function plaqueEl(ctx: FxContext, id: PlayerId): HTMLElement | null {
  return ctx.root.querySelector<HTMLElement>(`[data-player-id="${esc(id)}"]`);
}

function rectCenter(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function centerPoint(ctx: FxContext): { x: number; y: number } {
  const stage = ctx.root.querySelector('[data-table-center]');
  return stage ? rectCenter(stage) : rectCenter(ctx.root);
}

function playTl(tl: gsap.core.Timeline): Promise<void> {
  return new Promise((resolve) => {
    tl.eventCallback('onComplete', () => resolve());
  });
}

/** The viewer's seat — the layout anchor: their plaque always sits at the bottom. */
function anchorSeatOf(ctx: FxContext, view: GameView): number {
  return view.players.find((p) => p.id === ctx.myId)?.seat ?? 0;
}

type AnnounceTone = 'neutral' | 'hot' | 'good';

/**
 * Narration banner over the table — one line per event so nobody has to
 * guess what the Phone (or anything else) just did. Only one banner lives
 * at a time; a new one evicts the old.
 */
function announce(ctx: FxContext, text: string, tone: AnnounceTone = 'neutral', hold = 1.05): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    for (const old of Array.from(ctx.fxLayer.querySelectorAll('.fx-announce'))) {
      gsap.killTweensOf(old);
      old.remove();
    }
    const stage = ctx.root.querySelector('.table-stage');
    const rect = stage?.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = `fx-announce${tone !== 'neutral' ? ` ${tone}` : ''}`;
    el.textContent = text;
    el.style.left = rect ? `${rect.left + rect.width / 2}px` : '50%';
    el.style.top = rect ? `${rect.top + rect.height * 0.3}px` : '30%';
    ctx.fxLayer.appendChild(el);
    // centering lives in the tween (xPercent/yPercent), not CSS — GSAP owns
    // the whole transform, so a CSS translate would be overwritten
    if (ctx.reducedRef.current) {
      tl.fromTo(el, { xPercent: -50, yPercent: -50, autoAlpha: 0 }, { autoAlpha: 1, duration: 0.15 });
      tl.to(el, { autoAlpha: 0, duration: 0.2 }, `+=${hold + 0.4}`);
    } else {
      tl.fromTo(
        el,
        { xPercent: -50, yPercent: -50, autoAlpha: 0, y: 16, scale: 0.9 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.26, ease: 'back.out(2.2)' },
      );
      tl.to(el, { autoAlpha: 0, y: -12, duration: 0.3, ease: 'power1.in' }, `+=${hold}`);
    }
    tl.call(() => el.remove());
    return tl;
  });
}

function spawnShards(ctx: FxContext, sourceEl: Element): void {
  const { x: cx, y: cy } = rectCenter(sourceEl);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const shard = document.createElement('span');
    shard.className = 'fx-shard';
    shard.style.left = `${cx}px`;
    shard.style.top = `${cy}px`;
    ctx.fxLayer.appendChild(shard);
    const angle = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const dist = 18 + Math.random() * 22;
    gsap.fromTo(
      shard,
      { x: 0, y: 0, opacity: 1, scale: 1, rotation: 0 },
      {
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist - 6,
        opacity: 0,
        scale: 0.4,
        rotation: gsap.utils.random(-180, 180),
        duration: 0.55,
        ease: 'power2.out',
        onComplete: () => shard.remove(),
      },
    );
  }
}

function spawnSmoke(ctx: FxContext, atEl?: Element | null): void {
  const source = atEl ?? ctx.root.querySelector('[data-gun]') ?? ctx.root;
  const { x, y } = rectCenter(source);
  const puff = document.createElement('span');
  puff.className = 'fx-smoke';
  puff.style.left = `${x - 30}px`;
  puff.style.top = `${y - 30}px`;
  ctx.fxLayer.appendChild(puff);
  gsap.fromTo(
    puff,
    { opacity: 0.5, scale: 0.4 },
    { opacity: 0, scale: 1.8, duration: 0.9, ease: 'power1.out', onComplete: () => puff.remove() },
  );
}

// ---------------------------------------------------------------------------
// Individual event -> timeline builders
// ---------------------------------------------------------------------------

/**
 * The one moment shell counts are ever shown: a full-screen reveal —
 * every shell face-up with its identity — then the shells flip face-down
 * and the counts vanish for good. After this, players count in their heads.
 */
function magazineLoaded(ctx: FxContext, e: Extract<GameEvent, { type: 'MAGAZINE_LOADED' }>): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const overlay = document.createElement('div');
    overlay.className = 'fx-reveal';
    const shellSpans = [
      ...Array.from({ length: e.live }, () => '<span class="fx-reveal-shell live"><em>LIVE</em></span>'),
      ...Array.from({ length: e.blank }, () => '<span class="fx-reveal-shell blank"><em>BLANK</em></span>'),
    ].join('');
    overlay.innerHTML =
      `<div class="fx-reveal-title">Magazine ${e.magazineNumber}</div>` +
      `<div class="fx-reveal-shells">${shellSpans}</div>` +
      `<div class="fx-reveal-counts"><b class="live">${e.live} LIVE</b><span>·</span><b class="blank">${e.blank} BLANK</b></div>` +
      `<div class="fx-reveal-note">order unknown — count them in your head</div>`;
    ctx.fxLayer.appendChild(overlay);
    const shells = overlay.querySelectorAll<HTMLElement>('.fx-reveal-shell');
    const title = overlay.querySelector('.fx-reveal-title');
    const counts = overlay.querySelector('.fx-reveal-counts');
    const note = overlay.querySelector('.fx-reveal-note');
    tl.call(() => sfx.play('shells'), undefined, 0);

    if (ctx.reducedRef.current) {
      tl.fromTo(overlay, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 });
      tl.to(overlay, { autoAlpha: 0, duration: 0.3 }, '+=2.4');
      tl.call(() => overlay.remove());
      return tl;
    }

    tl.fromTo(overlay, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.22 });
    if (title) {
      tl.fromTo(title, { scale: 1.7, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.32, ease: 'back.out(2.4)' }, 0.05);
    }
    tl.fromTo(
      shells,
      { y: -70, autoAlpha: 0, rotation: () => gsap.utils.random(-160, 160), scale: 0.4 },
      { y: 0, autoAlpha: 1, rotation: 0, scale: 1, duration: 0.5, ease: 'back.out(1.7)', stagger: { each: 0.06, from: 'random' } },
      0.25,
    );
    if (counts) {
      tl.fromTo(counts, { scale: 1.6, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.34, ease: 'back.out(3)' }, '>-0.1');
    }
    if (note) tl.fromTo(note, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, '<0.1');

    // dramatic hold: burn the counts into their memory…
    // …then flip every shell face-down and take it all away
    tl.to(shells, { rotationY: 90, duration: 0.16, stagger: 0.035, ease: 'power2.in' }, '+=1.7');
    tl.call(() => {
      for (const s of Array.from(shells)) s.classList.add('hidden');
      sfx.play('cock');
    });
    tl.to(shells, { rotationY: 0, duration: 0.16, stagger: 0.035, ease: 'power2.out' }, '>');
    if (counts) tl.to(counts, { autoAlpha: 0, filter: 'blur(6px)', duration: 0.4 }, '<');
    tl.to(overlay, { autoAlpha: 0, duration: 0.45, ease: 'power1.in' }, '+=0.55');
    tl.call(() => overlay.remove());
    return tl;
  });
}

function handDealt(ctx: FxContext, e: Extract<GameEvent, { type: 'ITEMS_DEALT' }>): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const all = Array.from(ctx.root.querySelectorAll<HTMLElement>('[data-hand-card]'));
    if (all.length === 0) return tl;

    // Items are appended to the hand, so mid-game reloads only ceremonially
    // reveal the NEW arrivals; a fresh hand gets the full ceremony.
    const dealt = e.counts[ctx.myId] ?? 0;
    const cards = dealt > 0 && dealt < all.length ? all.slice(all.length - dealt) : all;

    // clearProps at the end is load-bearing: a `from`/`fromTo` that gets
    // interrupted (or that React re-renders over) used to leave cards frozen
    // mid-flip — the "cards just fall" bug. Wiping the inline transform after
    // the beat guarantees they settle flush in their real layout slot.
    if (ctx.reducedRef.current) {
      tl.call(() => sfx.play('deal'), undefined, 0);
      tl.fromTo(cards, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25, stagger: 0.04, clearProps: 'transform' });
      return tl;
    }

    const center = centerPoint(ctx);
    const glowOf = (el: HTMLElement): string => {
      const cs = getComputedStyle(el);
      return cs.getPropertyValue('--tier-color').trim() || cs.getPropertyValue('--tier-common').trim() || '#7d8890';
    };

    // Suspense in three acts: cards spin in FACE-DOWN from the table center,
    // hold while a rarity-colored glow builds (the tell), then flip face-up
    // one at a time — rares detonate.
    tl.set(cards, { transformPerspective: 700, transformOrigin: '50% 50%' });
    tl.fromTo(
      cards,
      {
        x: (_i: number, el: Element) => center.x - rectCenter(el).x,
        y: (_i: number, el: Element) => center.y - rectCenter(el).y,
        rotationY: 180,
        scale: 0.55,
        autoAlpha: 0,
      },
      {
        x: 0,
        y: 0,
        autoAlpha: 1,
        scale: 1,
        duration: 0.5,
        ease: 'power3.out',
        stagger: {
          each: 0.09,
          onStart() {
            sfx.play('deal');
          },
        },
      },
    );
    tl.to(cards, {
      boxShadow: (_i: number, el: Element) => `0 0 18px 4px ${glowOf(el as HTMLElement)}`,
      duration: 0.4,
      ease: 'power1.in',
    });
    tl.to({}, { duration: 0.25 }); // a held breath before the flips
    tl.to(cards, {
      rotationY: 0,
      duration: 0.42,
      ease: 'back.out(1.8)',
      stagger: {
        each: 0.18,
        onStart() {
          sfx.play('deal');
        },
        onComplete(this: gsap.core.Tween) {
          const el = this.targets()[0] as HTMLElement;
          const tier = el.dataset.tier;
          if (tier === 'rare') {
            spawnShards(ctx, el);
            sfx.play('shatter');
            gsap.fromTo(el, { filter: 'brightness(2.2)' }, { filter: 'brightness(1)', duration: 0.45, clearProps: 'filter' });
          } else if (tier === 'uncommon') {
            sfx.play('cock');
          } else {
            sfx.play('ui');
          }
        },
      },
    });
    // a final settle pop so the last card lands with weight, then wipe every
    // inline prop so layout owns the cards again
    tl.to(cards, { scale: 1.04, duration: 0.1, yoyo: true, repeat: 1, ease: 'power2.out', stagger: 0.04 }, '>-0.1');
    tl.set(cards, { clearProps: 'all' });
    return tl;
  });
}

function gunPassed(ctx: FxContext, e: Extract<GameEvent, { type: 'GUN_PASSED' }>, view: GameView): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const gun = ctx.root.querySelector('[data-gun]');
    const fromP = plaqueEl(ctx, e.from);
    const toP = plaqueEl(ctx, e.to);
    const toSeat = view.players.find((p) => p.id === e.to)?.seat ?? 0;
    const angle = seatAngleDeg(toSeat, view.players.length, anchorSeatOf(ctx, view));
    const reduced = ctx.reducedRef.current;

    if (e.from !== e.to) tl.call(() => sfx.play('whoosh'), undefined, 0);
    if (fromP && e.from !== e.to) {
      const rim = fromP.querySelector('[data-rim]');
      if (rim) tl.to(rim, { autoAlpha: 0, duration: reduced ? 0.2 : 0.35 }, 0);
    }
    if (gun) {
      if (reduced) {
        tl.to(gun, { rotation: angle, duration: 0.3, ease: 'power2.inOut' }, 0);
      } else {
        const rad = (angle * Math.PI) / 180;
        tl.to(gun, { rotation: `${angle}_short`, duration: 0.5, ease: 'power3.inOut', transformOrigin: '50% 50%' }, 0)
          .to(gun, { x: Math.cos(rad) * 20, y: Math.sin(rad) * 20, duration: 0.22, ease: 'power2.out' }, 0.05)
          .to(gun, { x: 0, y: 0, duration: 0.4, ease: 'power2.inOut' }, '>');
      }
    }
    if (toP) {
      tl.fromTo(
        toP,
        { scale: 1 },
        { scale: 1.06, duration: 0.18, ease: 'power2.out', yoyo: true, repeat: 1 },
        reduced ? 0 : 0.35,
      );
      const rim = toP.querySelector('[data-rim]');
      // Animate TOWARD lit (not from 0): after a shot commits the new holder at
      // its impact beat, CSS already lit this rim — a fromTo(0) would flicker.
      if (rim) tl.to(rim, { autoAlpha: 1, duration: 0.3, clearProps: 'opacity,visibility' }, '<');
    }
    return tl;
  });
}

function reactionOpened(ctx: FxContext, view: GameView): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const panel = ctx.root.querySelector('[data-reaction-panel]');
    if (!panel) return tl;
    const urgent = view.pendingPlay?.youCanCancel === true;
    tl.call(() => sfx.play('fuse'), undefined, 0);
    if (ctx.reducedRef.current) {
      tl.from(panel, { autoAlpha: 0, duration: 0.25 });
      return tl;
    }
    if (urgent) {
      // YOU hold the counter card — dim the room, slam the window in,
      // heartbeat. The timeline MUST hand the light back itself: nothing
      // downstream resets dimEl for reactions.
      tl.call(() => sfx.play('heartbeat'), undefined, 0.1);
      tl.call(() => sfx.play('heartbeat'), undefined, 0.55);
      tl.to(ctx.dimEl, { autoAlpha: 0.35, duration: 0.25, ease: 'power1.inOut' }, 0);
      tl.from(panel, { scale: 0.7, autoAlpha: 0, y: -24, duration: 0.38, ease: 'back.out(2.2)' }, 0.05);
      tl.add(announce(ctx, 'YOU CAN STOP THIS', 'hot', 0.7), 0.15);
      tl.fromTo(panel, { scale: 1 }, { scale: 1.03, duration: 0.16, yoyo: true, repeat: 1, ease: 'power2.out' }, '>-0.2');
      tl.to(ctx.dimEl, { autoAlpha: 0, duration: 0.45, ease: 'power1.out' }, '+=0.4');
    } else {
      tl.from(panel, { scale: 0.85, autoAlpha: 0, y: 12, duration: 0.35, ease: 'back.out(1.7)' });
    }
    return tl;
  });
}

function itemPlayed(ctx: FxContext, e: Extract<GameEvent, { type: 'ITEM_PLAYED' }>): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const def = ITEM_DEFS[e.item];
    const reduced = ctx.reducedRef.current;
    const isMine = e.playerId === ctx.myId;
    let sourceEl: Element | null = isMine
      ? ctx.root.querySelector(`[data-hand-card][data-card-item="${esc(e.item)}"]`)
      : null;
    if (!sourceEl) sourceEl = plaqueEl(ctx, e.playerId);
    const dest = centerPoint(ctx);
    const src = sourceEl ? rectCenter(sourceEl) : dest;

    const card = document.createElement('div');
    card.className = 'fx-flycard item-card';
    card.dataset.tier = def.tier;
    card.style.width = '92px';
    card.innerHTML = `<span class="item-card-name">${def.name}</span>`;
    ctx.fxLayer.appendChild(card);
    tl.call(() => sfx.play('whoosh'), undefined, 0);

    if (reduced) {
      tl.fromTo(card, { autoAlpha: 0, x: dest.x - 46, y: dest.y - 20 }, { autoAlpha: 1, duration: 0.2 });
      tl.to(card, { autoAlpha: 0, duration: 0.3 }, '+=0.4');
    } else {
      tl.fromTo(
        card,
        { x: src.x - 46, y: src.y - 20, scale: 0.7, rotation: -8, autoAlpha: 0 },
        { autoAlpha: 1, duration: 0.15 },
      ).to(
        card,
        { x: dest.x - 46, y: dest.y - 20, scale: 1, rotation: 0, duration: 0.45, ease: 'power3.out' },
        '<',
      );
    }
    tl.call(() => card.remove(), undefined, '+=0.05');
    return tl;
  });
}

function itemCanceled(ctx: FxContext): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const reduced = ctx.reducedRef.current;
    // Only ever fade the reaction panel itself. It used to fall back to
    // [data-table-center] — which holds the GUN — and fade it to autoAlpha 0
    // with nothing to bring it back, so the gun vanished after a cancel.
    const fadePanel = ctx.root.querySelector('[data-reaction-panel]');
    const posEl = fadePanel ?? ctx.root.querySelector('[data-table-center]');
    const rect = posEl
      ? posEl.getBoundingClientRect()
      : { left: window.innerWidth / 2 - 60, top: window.innerHeight / 2 - 20, width: 120, height: 40 };
    const stamp = document.createElement('div');
    stamp.className = 'fx-stamp';
    stamp.textContent = "DON'T.";
    stamp.style.left = `${rect.left + rect.width / 2 - 58}px`;
    stamp.style.top = `${rect.top + rect.height / 2 - 20}px`;
    ctx.fxLayer.appendChild(stamp);
    tl.set(ctx.dimEl, { autoAlpha: 0 }); // insurance: never leave the table dimmed after a cancel
    tl.call(() => sfx.play('cancel'), undefined, 0);

    if (reduced) {
      tl.fromTo(stamp, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 });
      if (fadePanel) tl.to(fadePanel, { autoAlpha: 0, duration: 0.3 }, '<');
    } else {
      tl.fromTo(stamp, { scale: 3.2, rotation: -18, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.28, ease: 'back.out(3)' });
      tl.to(stamp, { rotation: -6, duration: 0.08, yoyo: true, repeat: 1 }, '<0.05');
      if (fadePanel) {
        tl.to(fadePanel, { filter: 'saturate(0.2) brightness(0.6) sepia(0.4)', duration: 0.3 }, '<');
        tl.to(fadePanel, { autoAlpha: 0, y: 8, duration: 0.5, ease: 'power1.in' }, '+=0.35');
      }
    }
    tl.call(() => stamp.remove(), undefined, '+=0.6');
    return tl;
  });
}

function pulseElement(ctx: FxContext, el: Element | null, opts: { colorShadow?: string; scale?: number } = {}): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    if (!el) return tl;
    if (ctx.reducedRef.current) {
      tl.to(el, { autoAlpha: 0.55, duration: 0.15, yoyo: true, repeat: 1 });
      return tl;
    }
    tl.fromTo(el, { scale: 1 }, { scale: opts.scale ?? 1.08, duration: 0.16, ease: 'power2.out', yoyo: true, repeat: 1 });
    if (opts.colorShadow) {
      tl.fromTo(
        el,
        { boxShadow: '0 6px 16px rgba(0,0,0,0.5)' },
        { boxShadow: `0 0 0 2px ${opts.colorShadow}, 0 6px 16px rgba(0,0,0,0.5)`, duration: 0.15 },
        '<',
      ).to(el, { boxShadow: '0 6px 16px rgba(0,0,0,0.5)', duration: 0.5 }, '>');
    }
    return tl;
  });
}

function pulsePlaque(ctx: FxContext, id: PlayerId, opts: { colorShadow?: string; scale?: number } = {}): gsap.core.Timeline {
  return pulseElement(ctx, plaqueEl(ctx, id), opts);
}

/**
 * The payoff of every inspect item: one oversized shell card — the actual
 * bullet — pops in over the gun, holds, then shrinks away toward the
 * knowledge-badge row (when it exists). Appended into an existing timeline.
 */
function peekShellReveal(
  ctx: FxContext,
  tl: gsap.core.Timeline,
  shell: ShellType,
  opts: { at?: number | string; posLabel?: string; hold?: number } = {},
): void {
  const at = opts.at ?? '+=0';
  const hold = opts.hold ?? 1.0;
  const dest = centerPoint(ctx);
  const el = document.createElement('div');
  el.className = `fx-peek-shell ${shell}`;
  el.innerHTML = `${opts.posLabel ? `<span class="fx-peek-pos">${opts.posLabel}</span>` : ''}<em>${
    shell === 'live' ? 'LIVE' : 'BLANK'
  }</em>`;
  el.style.left = `${dest.x - 27}px`;
  el.style.top = `${dest.y - 52}px`;
  ctx.fxLayer.appendChild(el);

  if (ctx.reducedRef.current) {
    tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, at);
    tl.to(el, { autoAlpha: 0, duration: 0.25 }, `+=${hold}`);
    tl.call(() => el.remove());
    return;
  }

  tl.call(() => sfx.play(shell === 'live' ? 'stamp' : 'click'), undefined, at);
  tl.fromTo(
    el,
    { scale: 0.3, autoAlpha: 0, rotation: -14 },
    { scale: 1.35, autoAlpha: 1, rotation: 0, duration: 0.34, ease: 'back.out(2.4)' },
    at,
  );
  tl.to(el, { scale: 1.2, duration: 0.25, ease: 'power1.out' }, '>');
  const badges = ctx.root.querySelector('[data-known-badges]');
  if (badges) {
    const b = rectCenter(badges);
    tl.to(el, { x: b.x - dest.x, y: b.y - dest.y + 52, scale: 0.18, autoAlpha: 0, duration: 0.5, ease: 'power2.in' }, `+=${hold}`);
  } else {
    tl.to(el, { y: '+=34', scale: 0.25, autoAlpha: 0, duration: 0.45, ease: 'power2.in' }, `+=${hold}`);
  }
  tl.call(() => el.remove());
}

/** Private magnifier reveal — only ever built for the peeker (shell present). */
function chamberPeeked(ctx: FxContext, shell: ShellType): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    if (ctx.reducedRef.current) {
      peekShellReveal(ctx, tl, shell, { hold: 0.9 });
      return tl;
    }
    const gun = ctx.root.querySelector('[data-gun]');
    const g = gun ? rectCenter(gun) : centerPoint(ctx);
    tl.to(ctx.dimEl, { autoAlpha: 0.25, duration: 0.2, ease: 'power1.inOut' }, 0);
    const lens = document.createElement('div');
    lens.className = 'fx-inspect-lens';
    lens.style.left = `${g.x - 23}px`;
    lens.style.top = `${g.y - 23}px`;
    ctx.fxLayer.appendChild(lens);
    tl.call(() => sfx.play('fuse'), undefined, 0);
    tl.fromTo(lens, { x: -46, y: 10, autoAlpha: 0, scale: 0.7 }, { autoAlpha: 1, scale: 1, duration: 0.2 }, 0.05);
    tl.to(lens, { x: 34, y: -6, duration: 0.55, ease: 'sine.inOut' }, '>');
    tl.call(() => sfx.play('ui'), undefined, 0.45);
    tl.to(lens, { x: -6, y: 2, duration: 0.4, ease: 'sine.inOut' }, '>');
    tl.call(() => sfx.play('ui'), undefined, 0.95);
    tl.to(lens, { scale: 1.25, duration: 0.18, ease: 'power2.in' }, '>');
    tl.to(lens, { autoAlpha: 0, duration: 0.15 }, '>-0.05');
    tl.call(() => lens.remove());
    peekShellReveal(ctx, tl, shell, { at: '>', hold: 1.0 });
    tl.to(ctx.dimEl, { autoAlpha: 0, duration: 0.4, ease: 'power1.out' }, '>-0.3');
    return tl;
  });
}

/** Private phone reveal — only ever built for the peeker (shell present). */
function phonePeeked(ctx: FxContext, shell: ShellType, index: number): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    if (ctx.reducedRef.current) {
      peekShellReveal(ctx, tl, shell, { posLabel: `+${index}`, hold: 1.1 });
      return tl;
    }
    const me = plaqueEl(ctx, ctx.myId);
    const p = me ? rectCenter(me) : centerPoint(ctx);
    tl.to(ctx.dimEl, { autoAlpha: 0.25, duration: 0.2, ease: 'power1.inOut' }, 0);
    const phone = document.createElement('div');
    phone.className = 'fx-inspect-phone';
    phone.style.left = `${p.x - 15}px`;
    phone.style.top = `${p.y - 80}px`;
    ctx.fxLayer.appendChild(phone);
    tl.fromTo(phone, { autoAlpha: 0, y: 14, scale: 0.7 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.22, ease: 'back.out(1.8)' }, 0.05);
    for (let i = 0; i < 3; i++) {
      tl.call(() => sfx.play('ui'), undefined, 0.35 + i * 0.35);
      tl.to(phone, { x: '+=2', duration: 0.04, repeat: 5, yoyo: true, ease: 'none' }, 0.3 + i * 0.35);
    }
    tl.to(phone, { autoAlpha: 0, y: -8, duration: 0.2 }, 1.45);
    tl.call(() => phone.remove());
    peekShellReveal(ctx, tl, shell, { at: 1.6, posLabel: `+${index}`, hold: 1.1 });
    tl.to(ctx.dimEl, { autoAlpha: 0, duration: 0.4, ease: 'power1.out' }, '>-0.3');
    return tl;
  });
}

function shellEjected(ctx: FxContext, e: Extract<GameEvent, { type: 'SHELL_EJECTED' }>): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const gun = ctx.root.querySelector<HTMLElement>('[data-gun]');
    const tl = gsap.timeline();
    if (gun && !ctx.reducedRef.current) {
      const { x, y } = rectCenter(gun);
      const casing = document.createElement('span');
      casing.className = 'fx-flycard';
      Object.assign(casing.style, {
        width: '9px',
        height: '20px',
        borderRadius: '4px',
        background: e.shell === 'live' ? 'var(--blood-bright)' : 'var(--blank-bright)',
        left: `${x - 4}px`,
        top: `${y - 10}px`,
      });
      ctx.fxLayer.appendChild(casing);
      gsap.to(casing, {
        y: '-=50',
        x: `+=${gsap.utils.random(-30, 30)}`,
        rotation: gsap.utils.random(-120, 120),
        opacity: 0,
        duration: 0.6,
        ease: 'power2.out',
        onComplete: () => casing.remove(),
      });
    }
    if (gun) {
      tl.fromTo(gun, { scale: 1 }, { scale: ctx.reducedRef.current ? 1 : 1.06, duration: 0.15, yoyo: true, repeat: 1 });
    }
    // SHELL_EJECTED is public — everyone gets the big reveal of what came out
    peekShellReveal(ctx, tl, e.shell, { at: ctx.reducedRef.current ? 0 : 0.25, hold: 0.8 });
    return tl;
  });
}

function playerEliminatedStandalone(ctx: FxContext, id: PlayerId): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const plaque = plaqueEl(ctx, id);
    if (!plaque) return tl;
    tl.call(() => sfx.play('stamp'), undefined, 0);
    if (ctx.reducedRef.current) {
      tl.to(plaque, { autoAlpha: 0.6, duration: 0.3 });
      return tl;
    }
    tl.to(plaque, { filter: 'grayscale(1) brightness(0.55)', rotation: gsap.utils.random(-5, 5), y: '+=6', duration: 0.5, ease: 'power2.out' });
    const stamp = plaque.querySelector('[data-elim-stamp]');
    if (stamp) {
      tl.fromTo(stamp, { scale: 3, autoAlpha: 0, rotation: -11 }, { scale: 1, autoAlpha: 0.9, duration: 0.4, ease: 'back.out(2.4)' }, '-=0.2');
    }
    return tl;
  });
}

function gameOver(ctx: FxContext, e: Extract<GameEvent, { type: 'GAME_OVER' }>): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const reduced = ctx.reducedRef.current;
    const winnerEl = plaqueEl(ctx, e.winner);
    const others = Array.from(ctx.root.querySelectorAll('[data-plaque]')).filter(
      (el) => el.getAttribute('data-player-id') !== e.winner,
    );
    tl.call(() => sfx.play('win'), undefined, 0);
    if (reduced) {
      if (others.length) tl.to(others, { autoAlpha: 0.4, duration: 0.4 });
      return tl;
    }
    if (others.length) {
      tl.to(others, { filter: 'grayscale(0.9) brightness(0.35)', scale: 0.96, duration: 0.6, ease: 'power2.out', stagger: 0.03 });
    }
    if (winnerEl) {
      tl.to(winnerEl, { scale: 1.12, duration: 0.5, ease: 'back.out(2)' }, '<');
      const rim = winnerEl.querySelector('[data-rim]');
      if (rim) tl.to(rim, { autoAlpha: 1, duration: 0.4 }, '<');
    }
    return tl;
  });
}

function shotFired(
  ctx: FxContext,
  e: Extract<GameEvent, { type: 'SHOT_FIRED' }>,
  follow: ShotFollow,
  view: GameView,
  resultText: string | null,
): gsap.core.Timeline {
  return withCtx(ctx, () => {
    const tl = gsap.timeline();
    const reduced = ctx.reducedRef.current;
    const gun = ctx.root.querySelector('[data-gun]');
    const anchor = anchorSeatOf(ctx, view);
    const shooterSeat = view.players.find((p) => p.id === e.shooter)?.seat ?? 0;
    const targetSeats = e.targets
      .map((id) => view.players.find((p) => p.id === id)?.seat)
      .filter((s): s is number => s !== undefined);

    const avgAngle = (() => {
      if (targetSeats.length === 0) return seatAngleDeg(shooterSeat, view.players.length, anchor);
      let sx = 0;
      let sy = 0;
      for (const s of targetSeats) {
        const a = (seatAngleDeg(s, view.players.length, anchor) * Math.PI) / 180;
        sx += Math.cos(a);
        sy += Math.sin(a);
      }
      return (Math.atan2(sy, sx) * 180) / Math.PI;
    })();

    const isLive = e.shell === 'live';
    const dmgScale = Math.min(1, (e.damagePerTarget * Math.max(1, e.targets.length)) / 4);
    const blockedSet = new Set(e.blocked);

    if (reduced) {
      tl.call(() => sfx.play(isLive ? 'boom' : 'click'), undefined, 0.25);
      if (resultText) tl.call(() => void announce(ctx, resultText, isLive ? 'hot' : 'neutral', 1.3), undefined, 0.25);
      tl.call(() => ctx.commit(), undefined, 0.3); // drop hearts on impact
      if (blockedSet.size > 0) tl.call(() => sfx.play('shield'), undefined, 0.3);
      if (gun) tl.to(gun, { rotation: `${avgAngle}_short`, duration: 0.25 }, 0);
      for (const id of e.targets) {
        const el = plaqueEl(ctx, id);
        if (el && isLive && !blockedSet.has(id)) {
          tl.to(el, { autoAlpha: 0.5, duration: 0.15, yoyo: true, repeat: 1 }, '+=0.1');
        }
      }
      for (const el2 of follow.eliminated) {
        const plaque = plaqueEl(ctx, el2.playerId);
        if (plaque) tl.to(plaque, { autoAlpha: 0.55, duration: 0.3 });
      }
      return tl;
    }

    // -- AIM (~0.4s) --------------------------------------------------
    tl.call(() => sfx.play('cock'), undefined, 0);
    if (gun) {
      tl.to(gun, { rotation: `${avgAngle}_short`, duration: 0.4, ease: 'power3.inOut', transformOrigin: '50% 50%' }, 0);
      tl.to(gun, { scale: 1.05, duration: 0.4, ease: 'power2.out' }, 0);
    }

    // -- TENSION HOLD (~0.6s) ------------------------------------------
    tl.call(() => sfx.play('heartbeat'), undefined, 0.42);
    tl.call(() => sfx.play('heartbeat'), undefined, 0.74);
    tl.to(ctx.dimEl, { autoAlpha: 0.35, duration: 0.35, ease: 'power1.inOut' }, 0.3);
    if (gun) {
      tl.to(gun, { x: '+=1.5', duration: 0.05, repeat: 7, yoyo: true, ease: 'none' }, 0.45);
    }

    // -- RESOLVE --------------------------------------------------------
    const at = 1.0;
    tl.call(() => sfx.play(isLive ? 'boom' : 'click'), undefined, at);
    // Reveal the outcome exactly on impact: hearts shatter (at + 0.02) and the
    // pip actually vanishes here, instead of after the trailing gun-pass.
    tl.call(() => ctx.commit(), undefined, at + 0.14);
    // narrate the result only at the resolve beat — never spoil the tension hold
    if (resultText) {
      tl.call(() => void announce(ctx, resultText, isLive ? 'hot' : 'neutral', 1.4), undefined, at + 0.1);
    }
    if (blockedSet.size > 0) tl.call(() => sfx.play('shield'), undefined, at + 0.05);
    if (isLive) {
      tl.set(ctx.flashEl, { autoAlpha: 1 }, at);
      tl.to(ctx.flashEl, { autoAlpha: 0, duration: 0.22, ease: 'power2.out' }, at + 0.02);
      tl.fromTo(ctx.vignetteEl, { autoAlpha: 0 }, { autoAlpha: 0.9, duration: 0.12, ease: 'power2.out' }, at);
      tl.to(ctx.vignetteEl, { autoAlpha: 0, duration: 0.9, ease: 'power2.out' }, at + 0.15);

      // shake the inner frame, never ctx.root — a transform on the root would
      // make it the containing block for the fixed-position fx layer
      const shakeEl = ctx.root.querySelector('[data-shake]') ?? ctx.root;
      const shakeAmp = 6 + dmgScale * 14;
      const shakeSteps = 6;
      for (let i = 0; i < shakeSteps; i++) {
        tl.to(
          shakeEl,
          { x: gsap.utils.random(-shakeAmp, shakeAmp), y: gsap.utils.random(-shakeAmp / 2, shakeAmp / 2), duration: 0.045, ease: 'none' },
          at + i * 0.045,
        );
      }
      tl.to(shakeEl, { x: 0, y: 0, duration: 0.08, clearProps: 'transform' }, at + shakeSteps * 0.045);

      if (gun) {
        tl.to(gun, { x: '-=14', duration: 0.06, ease: 'power2.out' }, at);
        tl.to(gun, { x: 0, scale: 1, duration: 0.3, ease: 'power2.out' }, at + 0.1);
      }

      for (const id of e.targets) {
        const el = plaqueEl(ctx, id);
        if (!el) continue;
        if (blockedSet.has(id)) {
          const rim = el.querySelector('[data-rim]');
          tl.fromTo(el, { scale: 1 }, { scale: 1.05, duration: 0.12, yoyo: true, repeat: 1, ease: 'power2.out' }, at);
          if (rim) {
            tl.fromTo(rim, { autoAlpha: 0 }, { autoAlpha: 1, boxShadow: '0 0 0 2px var(--blank-bright), 0 0 18px 3px rgba(143,180,201,0.7)', duration: 0.15 }, at).to(
              rim,
              { autoAlpha: 0, duration: 0.5 },
              at + 0.4,
            );
          }
          continue;
        }
        tl.fromTo(
          el,
          { rotation: 0 },
          { rotation: gsap.utils.random(-4, 4), x: gsap.utils.random(-6, 6), duration: 0.08, ease: 'power2.out', yoyo: true, repeat: 3 },
          at,
        );
        tl.fromTo(el, { filter: 'brightness(1)' }, { filter: 'brightness(2.2)', duration: 0.1, yoyo: true, repeat: 1 }, at);
      }

      for (const ll of follow.lifeLost) {
        const el = plaqueEl(ctx, ll.playerId);
        if (!el) continue;
        const hearts = el.querySelectorAll('[data-heart-index]');
        for (let idx = ll.remaining; idx < ll.remaining + ll.amount; idx++) {
          const heart = hearts[idx] as HTMLElement | undefined;
          if (!heart) continue;
          tl.fromTo(heart, { scale: 1 }, { scale: 1.6, duration: 0.12, ease: 'power2.out' }, at + 0.02).to(
            heart,
            { scale: 1, duration: 0.25, ease: 'power2.in' },
            at + 0.14,
          );
          tl.call(
            () => {
              spawnShards(ctx, heart);
              sfx.play('shatter');
            },
            undefined,
            at + 0.02,
          );
        }
      }

      for (const el2 of follow.eliminated) {
        const plaque = plaqueEl(ctx, el2.playerId);
        if (!plaque) continue;
        tl.to(plaque, { filter: 'grayscale(1) brightness(0.55)', rotation: gsap.utils.random(-5, 5), y: '+=6', duration: 0.5, ease: 'power2.out' }, at + 0.3);
        const stamp = plaque.querySelector('[data-elim-stamp]');
        if (stamp) {
          tl.fromTo(stamp, { scale: 3, autoAlpha: 0, rotation: -11 }, { scale: 1, autoAlpha: 0.9, duration: 0.4, ease: 'back.out(2.4)' }, at + 0.5);
        }
        tl.call(() => sfx.play('stamp'), undefined, at + 0.5);
      }

      tl.to(ctx.dimEl, { autoAlpha: 0, duration: 0.4, ease: 'power1.out' }, at + 0.6);
    } else {
      if (gun) {
        tl.to(gun, { x: '-=6', duration: 0.05, ease: 'power2.out' }, at).to(
          gun,
          { x: 0, scale: 1, duration: 0.35, ease: 'power2.out' },
          at + 0.06,
        );
      }
      tl.call(() => spawnSmoke(ctx, gun), undefined, at);
      tl.to(ctx.dimEl, { autoAlpha: 0, duration: 0.5, ease: 'power1.out' }, at);
      tl.fromTo(ctx.flashEl, { autoAlpha: 0 }, { autoAlpha: 0.16, duration: 0.15, ease: 'power1.out' }, at).to(
        ctx.flashEl,
        { autoAlpha: 0, duration: 0.4 },
        at + 0.15,
      );
    }
    return tl;
  });
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

function buildTimeline(ctx: FxContext, e: GameEvent, view: GameView): gsap.core.Timeline | null {
  switch (e.type) {
    case 'MAGAZINE_LOADED':
      return magazineLoaded(ctx, e);
    case 'ITEMS_DEALT':
      return handDealt(ctx, e);
    case 'GUN_PASSED':
      return gunPassed(ctx, e, view);
    case 'ITEM_PLAYED':
      return itemPlayed(ctx, e);
    case 'REACTION_OPENED':
      return reactionOpened(ctx, view);
    case 'ITEM_CANCELED':
      return itemCanceled(ctx);
    case 'CHAMBER_PEEKED':
      // shell is redacted away for everyone but the peeker — never leak it
      return e.shell !== undefined
        ? chamberPeeked(ctx, e.shell)
        : pulsePlaque(ctx, e.playerId, { colorShadow: 'var(--brass-bright)' });
    case 'PHONE_PEEKED':
      return e.shell !== undefined && e.index !== undefined
        ? phonePeeked(ctx, e.shell, e.index)
        : pulsePlaque(ctx, e.playerId, { colorShadow: 'var(--brass-bright)' });
    case 'SHELL_EJECTED':
      return shellEjected(ctx, e);
    case 'SHELL_SWAPPED':
      return pulseElement(ctx, ctx.root.querySelector('[data-gun]'), { colorShadow: 'var(--brass-bright)' });
    case 'HEALED':
      return pulsePlaque(ctx, e.playerId, { colorShadow: 'var(--sick-green)' });
    case 'HANDCUFFED':
      return pulsePlaque(ctx, e.target, { colorShadow: 'var(--brass-bright)' });
    case 'SAW_ACTIVATED':
      return pulsePlaque(ctx, e.playerId, { colorShadow: 'var(--brass-bright)' });
    case 'GRUDGE_MARKED':
      return pulsePlaque(ctx, e.to, { colorShadow: 'var(--blood-bright)', scale: 1.04 });
    case 'GRUDGE_BANKED':
      return pulsePlaque(ctx, e.playerId, { colorShadow: 'var(--brass-bright)' });
    case 'GRUDGE_REDEEMED':
      return pulsePlaque(ctx, e.playerId, { colorShadow: 'var(--brass-bright)' });
    case 'SHOT_BLOCKED':
      return pulsePlaque(ctx, e.playerId, { colorShadow: 'var(--blank-bright)', scale: 1.1 });
    case 'PLAYER_ELIMINATED':
      return playerEliminatedStandalone(ctx, e.playerId);
    case 'GAME_OVER':
      return gameOver(ctx, e);
    default:
      return null;
  }
}

/** Events the banner stays quiet for — their visuals already say everything. */
const SILENT_EVENTS = new Set<GameEvent['type']>([
  'MAGAZINE_LOADED', // the reveal overlay IS the announcement
  'ITEMS_DEALT',
  'TURN_STARTED',
  'TRADE_PROPOSED', // the trade panels narrate themselves
  'TRADE_CANCELED',
  'GAME_OVER', // the game-over overlay owns this moment
]);

function toneFor(e: GameEvent): AnnounceTone {
  switch (e.type) {
    case 'ITEM_CANCELED':
    case 'PLAYER_ELIMINATED':
    case 'FLAT_SHOT':
    case 'GRUDGE_MARKED':
      return 'hot';
    case 'HEALED':
    case 'GRUDGE_BANKED':
    case 'GRUDGE_REDEEMED':
    case 'SHOT_BLOCKED':
    case 'CHAMBER_PEEKED':
    case 'PHONE_PEEKED':
      return 'good';
    default:
      return 'neutral';
  }
}

export async function runEventBatch(ctx: FxContext, events: GameEvent[], view: GameView): Promise<void> {
  const nameOf = (id: string): string => view.players.find((p) => p.id === id)?.name ?? '???';
  let i = 0;
  while (i < events.length) {
    if (!ctx.aliveRef.current) return;
    const e = events[i];
    if (!e) {
      i++;
      continue;
    }
    if (e.type === 'SHOT_FIRED') {
      const follow: ShotFollow = { lifeLost: [], eliminated: [], blocked: [] };
      let j = i + 1;
      while (j < events.length) {
        const ne = events[j];
        if (ne?.type === 'LIFE_LOST') follow.lifeLost.push(ne);
        else if (ne?.type === 'PLAYER_ELIMINATED') follow.eliminated.push(ne);
        else if (ne?.type === 'SHOT_BLOCKED') follow.blocked.push(ne);
        else break;
        j++;
      }
      await playTl(shotFired(ctx, e, follow, view, humanize(e, nameOf)));
      i = j;
      continue;
    }
    // The hand renders from the animation-synced (display) view, so the newly
    // dealt cards aren't in the DOM until this batch's view is committed. Do it
    // synchronously right before the deal — never earlier — so new cards can't
    // pop into the hand during a preceding shot, yet handDealt still finds real
    // DOM to animate. flushSync guarantees React has rendered them by the time
    // handDealt queries [data-hand-card].
    if (e.type === 'ITEMS_DEALT') flushSync(() => ctx.commit());
    const tl = buildTimeline(ctx, e, view);
    // When the peeker gets the big shell graphic, the graphic IS the
    // announcement; redacted viewers (no shell) keep the text line.
    const privatePeekShown =
      (e.type === 'CHAMBER_PEEKED' || e.type === 'PHONE_PEEKED') && e.shell !== undefined;
    const text = SILENT_EVENTS.has(e.type) || privatePeekShown ? null : humanize(e, nameOf);
    const waits: Promise<void>[] = [];
    if (tl) waits.push(playTl(tl));
    if (text) waits.push(playTl(announce(ctx, text, toneFor(e))));
    if (waits.length > 0) await Promise.all(waits);
    i++;
  }
}
