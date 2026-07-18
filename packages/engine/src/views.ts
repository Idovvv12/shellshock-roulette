import type {
  GameEvent,
  GameState,
  GameView,
  ItemType,
  PlayerId,
} from '@shellshock/shared';

/**
 * Per-viewer redaction. Clients only ever receive the output of these two
 * functions, so hidden information (shell order, private peeks) can never
 * leak over the wire by construction. Hands are deliberately public.
 */

function isOmniscient(state: GameState, viewerId: PlayerId | null): boolean {
  if (state.phase === 'game_over') return true;
  if (!viewerId) return false;
  const viewer = state.players.find((p) => p.id === viewerId);
  return !!viewer && viewer.eliminated;
}

export function buildView(state: GameState, viewerId: PlayerId | null): GameView {
  const viewer = viewerId ? (state.players.find((p) => p.id === viewerId) ?? null) : null;
  const omniscient = isOmniscient(state, viewerId);

  const publicLive = Math.max(0, state.initialLive - state.publicLiveSpent);
  const publicBlank = Math.max(0, state.initialBlank - state.publicBlankSpent);

  const spectator = omniscient
    ? {
        hands: Object.fromEntries(
          state.players.filter((p) => !p.eliminated).map((p) => [p.id, [...p.items]]),
        ) as Record<PlayerId, ItemType[]>,
        shellOrder: [...state.shells],
      }
    : null;

  return {
    phase: state.phase,
    magazineNumber: state.magazineNumber,
    turnPlayer: state.turnPlayer,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      seat: p.seat,
      lives: p.lives,
      maxLives: p.maxLives,
      eliminated: p.eliminated,
      handcuffed: p.handcuffed,
      itemCount: p.items.length,
      items: [...p.items],
      grudgeTokens: p.grudgeTokens,
      shieldActive: p.shieldActive,
      connected: true, // server overlays real connectivity
    })),
    shellsRemaining: state.shells.length,
    liveRemaining: omniscient ? state.liveRemaining : publicLive,
    blankRemaining: omniscient ? state.blankRemaining : publicBlank,
    shellCursor: state.shellCursor,
    initialTotal: state.initialLive + state.initialBlank,
    initialLive: state.initialLive,
    initialBlank: state.initialBlank,
    grudgeMarks: state.grudgeMarks.map((m) => ({ ...m })),
    sawActiveFor: state.sawActiveFor,
    pendingPlay: state.pendingPlay
      ? {
          actor: state.pendingPlay.actor,
          item: state.pendingPlay.item,
          target: state.pendingPlay.target,
          targets: state.pendingPlay.targets,
          youCanCancel:
            state.phase === 'reaction' &&
            !!viewer &&
            !viewer.eliminated &&
            viewer.id !== state.pendingPlay.actor &&
            viewer.items.includes('dont_do_that') &&
            !state.pendingPlay.passed.includes(viewer.id),
        }
      : null,
    pendingTrade: state.pendingTrade
      ? {
          from: state.pendingTrade.from,
          to: state.pendingTrade.to,
          detail:
            omniscient ||
            (viewer && (viewer.id === state.pendingTrade.from || viewer.id === state.pendingTrade.to))
              ? {
                  offerItems: [...state.pendingTrade.offerItems],
                  offerTokens: state.pendingTrade.offerTokens,
                  requestItems: [...state.pendingTrade.requestItems],
                  requestTokens: state.pendingTrade.requestTokens,
                }
              : null,
        }
      : null,
    you:
      viewer && !viewer.eliminated
        ? {
            id: viewer.id,
            items: [...viewer.items],
            knownShells: state.knownShells
              .filter((k) => k.viewer === viewer.id && k.index >= state.shellCursor)
              .map((k) => ({ index: k.index, shell: k.shell })),
            grudgeTokens: viewer.grudgeTokens,
          }
        : null,
    spectator,
    winner: state.winner,
  };
}

/** Strip private payloads from an event for a given viewer. */
export function redactEventFor(event: GameEvent, viewerId: PlayerId | null, state: GameState): GameEvent {
  const omniscient = isOmniscient(state, viewerId);
  if (omniscient) return event;

  switch (event.type) {
    case 'CHAMBER_PEEKED':
      if (event.playerId !== viewerId) {
        return { type: 'CHAMBER_PEEKED', playerId: event.playerId };
      }
      return event;
    case 'PHONE_PEEKED':
      if (event.playerId !== viewerId) {
        return { type: 'PHONE_PEEKED', playerId: event.playerId };
      }
      return event;
    default:
      return event;
  }
}
