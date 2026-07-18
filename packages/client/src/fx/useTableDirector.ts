import { gsap } from 'gsap';
import { useEffect, useRef } from 'react';
import type { GameEvent, GameView, PlayerId } from '@shellshock/shared';
import { useStore } from '../store';
import { runEventBatch, type FxContext } from './director';

export interface TableDirectorRefs {
  rootRef: React.RefObject<HTMLElement>;
  fxLayerRef: React.RefObject<HTMLElement>;
  flashRef: React.RefObject<HTMLElement>;
  vignetteRef: React.RefObject<HTMLElement>;
  dimRef: React.RefObject<HTMLElement>;
}

/**
 * Wires the store's event stream into the GSAP director.
 *
 * Subscribes directly via `useStore.subscribe` (not a React effect
 * dependency) so every `applyUpdate()` call is caught in order, even if
 * several land inside the same React batch — a render-driven effect could
 * otherwise coalesce two updates and silently drop the first batch's
 * animations. Views/ids needed mid-animation are read from refs kept in
 * sync with props so the queue never closes over stale data.
 *
 * A persistent gsap.context() scoped to the root element tracks every
 * animation created through the director so ctx.revert() on unmount (or
 * React StrictMode's dev double-invoke) kills everything cleanly.
 */
export function useTableDirector(refs: TableDirectorRefs, view: GameView | null, myId: PlayerId): void {
  const ctxRef = useRef<gsap.Context | null>(null);
  const aliveRef = useRef(true);
  const reducedRef = useRef(false);
  const queueRef = useRef<{ events: GameEvent[]; view: GameView; seq: number }[]>([]);
  const enqueuedSeqRef = useRef(0);
  const drainingRef = useRef(false);
  const viewRef = useRef<GameView | null>(view);
  const myIdRef = useRef(myId);

  viewRef.current = view;
  myIdRef.current = myId;

  useEffect(() => {
    aliveRef.current = true;
    const root = refs.rootRef.current;
    if (root) {
      ctxRef.current = gsap.context(() => {}, root);
    }
    // StrictMode (dev) runs this effect mount→cleanup→remount. The first mount
    // may have appended an fx overlay (e.g. the opening magazine reveal) whose
    // animation was then reverted, orphaning the DOM node. Clear any such
    // leftovers so the surviving mount starts from a clean fx layer.
    refs.fxLayerRef.current?.replaceChildren();

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: reduce)', () => {
      reducedRef.current = true;
      return () => {
        reducedRef.current = false;
      };
    });

    const drain = async (): Promise<void> => {
      // Self-guard: StrictMode can schedule two drains against the same queue.
      // Only one may run, or directorBusy would toggle mid-animation.
      if (drainingRef.current) return;
      drainingRef.current = true;
      useStore.getState().setDirectorBusy(true);
      while (queueRef.current.length > 0) {
        if (!aliveRef.current) break;
        const batch = queueRef.current.shift();
        if (!batch) continue;
        const rootEl = refs.rootRef.current;
        const fxLayer = refs.fxLayerRef.current;
        const flashEl = refs.flashRef.current;
        const vignetteEl = refs.vignetteRef.current;
        const dimEl = refs.dimRef.current;
        // Hidden tab (rAF throttled → timelines never complete) or refs not
        // mounted yet: skip the animation but STILL commit the presentation
        // view, or displayView would freeze and diverge from the game.
        const canAnimate =
          !document.hidden && rootEl && fxLayer && flashEl && vignetteEl && dimEl && ctxRef.current;
        // Reveal this batch's resulting state (hearts, eliminations, win screen).
        // A shot fires this mid-animation at its impact beat; everything else
        // relies on the fallback call once the batch's animation completes.
        const commit = (): void => useStore.getState().commitView(batch.view, batch.seq);
        if (canAnimate) {
          const ctx: FxContext = {
            root: rootEl,
            fxLayer,
            flashEl,
            vignetteEl,
            dimEl,
            gctx: ctxRef.current!,
            reducedRef,
            aliveRef,
            myId: myIdRef.current,
            commit,
          };
          try {
            await runEventBatch(ctx, batch.events, batch.view);
          } catch (err) {
            // never let an animation glitch break gameplay — but do say why
            console.warn('[fx] event batch failed:', err);
          }
        }
        // Fallback / skipped-tab: make sure the state is revealed even if no
        // shot committed it mid-animation (idempotent — guarded by seq).
        commit();
      }
      drainingRef.current = false;
      useStore.getState().setDirectorBusy(false);
    };

    const enqueue = (): void => {
      const state = useStore.getState();
      if (state.lastSeq === 0 || state.lastSeq <= enqueuedSeqRef.current) return;
      if (!state.view || !state.lastEvents.length) return;
      enqueuedSeqRef.current = state.lastSeq;
      queueRef.current.push({ events: state.lastEvents, view: state.view, seq: state.lastSeq });
      void drain(); // drain self-guards against concurrent runs
    };

    const unsubscribe = useStore.subscribe(() => enqueue());
    // Catch up on the FIRST update, which lands before this effect subscribes
    // (game start): otherwise the opening reveal + deal never animate and the
    // whole first magazine renders authoritative state with no deferral.
    enqueue();

    return () => {
      aliveRef.current = false;
      unsubscribe();
      mm.revert();
      ctxRef.current?.revert();
      ctxRef.current = null;
      queueRef.current = [];
      drainingRef.current = false;
      // Reset the dedup cursor so the surviving StrictMode remount re-enqueues
      // (and thus re-animates) the pending batch instead of skipping it.
      enqueuedSeqRef.current = 0;
      // Drop any fx overlay this mount left mid-animation before it reverts.
      refs.fxLayerRef.current?.replaceChildren();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
