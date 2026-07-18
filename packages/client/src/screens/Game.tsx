import { useEffect, useMemo, useRef, useState } from 'react';
import {
  GRUDGE_CARD_COST,
  ITEM_DEFS,
  ITEM_TYPES,
  REACTION_WINDOW_MS,
  type GameView,
  type ItemType,
  type PlayerId,
  type PublicPlayerView,
} from '@shellshock/shared';
import { api } from '../socket';
import { useStore } from '../store';
import { PlayerPlaque } from '../components/PlayerPlaque';
import { ItemCard } from '../components/ItemCard';
import { HelpOverlay } from '../components/HelpOverlay';
import { CardInfoModal, RedeemModal } from '../components/CardModals';
import { GunSVG } from '../components/GunSVG';
import { FxLayer } from '../components/FxLayer';
import { GameOverOverlay } from '../components/GameOverOverlay';
import { MagnifyingGlassIcon, FlagIcon, CrosshairIcon, ShellCasingIcon } from '../components/icons';
import { useTableDirector } from '../fx/useTableDirector';
import * as sfx from '../audio/sfx';

type Targeting =
  | { kind: 'none' }
  | { kind: 'shoot' }
  | { kind: 'item1'; item: ItemType }
  | { kind: 'item2'; item: ItemType; first: PlayerId | null };

function needsTargets(item: ItemType): 0 | 1 | 2 {
  if (item === 'handcuffs' || item === 'steal') return 1;
  if (item === 'double_barrel') return 2;
  return 0;
}

function useCountdown(deadline: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, deadline - now);
}

function Countdown({ deadline }: { deadline: number | null }): JSX.Element | null {
  const remaining = useCountdown(deadline);
  if (remaining === null) return null;
  return <span className="badge mono">{Math.ceil(remaining / 1000)}s</span>;
}

function TradeModal({ view, myId, onClose }: { view: GameView; myId: PlayerId; onClose: () => void }): JSX.Element {
  const partners = view.players.filter((p) => !p.eliminated && p.id !== myId);
  const [to, setTo] = useState<PlayerId>(partners[0]?.id ?? '');
  const [offerItems, setOfferItems] = useState<ItemType[]>([]);
  const [requestItems, setRequestItems] = useState<ItemType[]>([]);
  const [offerTokens, setOfferTokens] = useState(0);
  const [requestTokens, setRequestTokens] = useState(0);
  const myItems = view.you?.items ?? [];
  const myTokens = view.you?.grudgeTokens ?? 0;

  const toggle = (list: ItemType[], setList: (v: ItemType[]) => void, item: ItemType, limit: number): void => {
    if (list.includes(item)) setList(list.filter((x) => x !== item));
    else if (list.length < limit) setList([...list, item]);
  };

  const send = async (): Promise<void> => {
    await api.action({ type: 'PROPOSE_TRADE', to, offerItems, offerTokens, requestItems, requestTokens });
    onClose();
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel stack" onClick={(e) => e.stopPropagation()}>
        <h3>Propose a trade</h3>
        <div className="row">
          <span className="dim">with</span>
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <p className="dim">You give:</p>
          <div className="row">
            {myItems.map((item, i) => (
              <button
                key={`${item}${i}`}
                className={offerItems.includes(item) ? 'primary small' : 'small'}
                onClick={() => toggle(offerItems, setOfferItems, item, 6)}
              >
                {ITEM_DEFS[item].name}
              </button>
            ))}
            {myTokens > 0 && (
              <label className="dim row">
                tokens:
                <input
                  type="number"
                  min={0}
                  max={myTokens}
                  value={offerTokens}
                  style={{ width: 60 }}
                  onChange={(e) => setOfferTokens(Math.max(0, Math.min(myTokens, Number(e.target.value))))}
                />
              </label>
            )}
          </div>
        </div>
        <div>
          <p className="dim">You want (they must actually hold these):</p>
          <div className="row">
            {ITEM_TYPES.map((item) => (
              <button
                key={item}
                className={requestItems.includes(item) ? 'primary small' : 'small'}
                onClick={() => toggle(requestItems, setRequestItems, item, 6)}
              >
                {ITEM_DEFS[item].name}
              </button>
            ))}
            <label className="dim row">
              tokens:
              <input
                type="number"
                min={0}
                max={10}
                value={requestTokens}
                style={{ width: 60 }}
                onChange={(e) => setRequestTokens(Math.max(0, Math.min(10, Number(e.target.value))))}
              />
            </label>
          </div>
        </div>
        <div className="row">
          <button className="primary" onClick={() => void send()}>
            propose
          </button>
          <button className="ghost" onClick={onClose}>
            never mind
          </button>
        </div>
      </div>
    </div>
  );
}

export function Game(): JSX.Element {
  const view = useStore((s) => s.view);
  const displayView = useStore((s) => s.displayView);
  const directorBusy = useStore((s) => s.directorBusy);
  const room = useStore((s) => s.room);
  const deadline = useStore((s) => s.deadline);
  const log = useStore((s) => s.log);
  const [targeting, setTargeting] = useState<Targeting>({ kind: 'none' });
  const [showTrade, setShowTrade] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showRedeem, setShowRedeem] = useState(false);
  const [cardInfo, setCardInfo] = useState<{ item: ItemType; ownerId: PlayerId } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const fxLayerRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const vignetteRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);

  const myId = room?.yourId ?? '';
  const phase = view?.phase;
  const turnPlayer = view?.turnPlayer;

  useEffect(() => {
    setTargeting({ kind: 'none' });
    setShowTrade(false);
    setShowRedeem(false);
  }, [turnPlayer, phase]);

  const me = useMemo(() => view?.players.find((p) => p.id === myId) ?? null, [view, myId]);
  const fuseRemaining = useCountdown(deadline);

  useTableDirector(
    { rootRef, fxLayerRef, flashRef, vignetteRef, dimRef },
    view,
    myId,
  );

  if (!view || !room || !me) {
    // Root + FxLayer must mount here too (not just in the full return below):
    // useTableDirector's effect only fires once, on this component's first
    // commit. If that first commit were this early-return branch, the
    // director's refs would capture null forever and the very first
    // magazine's reveal (which can arrive synchronously, before React
    // re-renders past this branch) would silently be skipped.
    return (
      <div className="game-shell" ref={rootRef}>
        <FxLayer flashRef={flashRef} vignetteRef={vignetteRef} dimRef={dimRef} layerRef={fxLayerRef} />
        <p className="dim">loading table…</p>
      </div>
    );
  }

  // The table + overlays render from the animation-synced view so results
  // (lost hearts, eliminations, the win screen) never appear before the
  // gunshot resolves. Controls keep using the authoritative `view`.
  const dview = displayView ?? view;

  const myTurn = view.phase === 'turn' && view.turnPlayer === myId && !me.eliminated;
  const nameOf = (id: PlayerId): string => view.players.find((p) => p.id === id)?.name ?? '???';

  const isTargetable = (p: PublicPlayerView): boolean => {
    if (!myTurn || targeting.kind === 'none' || p.eliminated) return false;
    if (targeting.kind === 'shoot') return true;
    if (targeting.kind === 'item1') return p.id !== myId;
    if (targeting.kind === 'item2') return targeting.first !== p.id;
    return false;
  };

  const clickPlayer = (p: PublicPlayerView): void => {
    if (!isTargetable(p)) return;
    if (targeting.kind === 'shoot') {
      void api.action({ type: 'SHOOT', target: p.id });
      setTargeting({ kind: 'none' });
    } else if (targeting.kind === 'item1') {
      void api.action({ type: 'PLAY_ITEM', item: targeting.item, target: p.id });
      setTargeting({ kind: 'none' });
    } else if (targeting.kind === 'item2') {
      if (targeting.first === null) {
        setTargeting({ ...targeting, first: p.id });
      } else {
        void api.action({ type: 'PLAY_ITEM', item: targeting.item, targets: [targeting.first, p.id] });
        setTargeting({ kind: 'none' });
      }
    }
  };

  const playItem = (item: ItemType): void => {
    const n = needsTargets(item);
    if (n === 0) void api.action({ type: 'PLAY_ITEM', item });
    else if (n === 1) setTargeting({ kind: 'item1', item });
    else setTargeting({ kind: 'item2', item, first: null });
  };

  // Tap any face-up card (yours or an opponent's) to read what it does.
  const openCardInfo = (item: ItemType, ownerId: PlayerId): void => setCardInfo({ item, ownerId });

  // Read peek knowledge from the animation-synced view so the badge appears
  // when the reveal animation lands, not the instant the server confirms it.
  const chamberKnown = dview.you?.knownShells.find((k) => k.index === dview.shellCursor);
  const futureKnown = (dview.you?.knownShells ?? []).filter((k) => k.index > dview.shellCursor);

  const targetingHint =
    targeting.kind === 'shoot'
      ? 'Pick who to shoot — any player, including yourself.'
      : targeting.kind === 'item1'
        ? `Pick a target for ${ITEM_DEFS[targeting.item].name}.`
        : targeting.kind === 'item2'
          ? targeting.first === null
            ? 'Double Barrel: pick the FIRST target.'
            : 'Double Barrel: pick the SECOND target.'
          : null;

  const iAmTradeTarget = view.pendingTrade?.to === myId && view.pendingTrade.detail;
  const iAmTradeProposer = view.pendingTrade?.from === myId;

  const fusePct = view.phase === 'reaction' ? Math.min(100, ((fuseRemaining ?? 0) / REACTION_WINDOW_MS) * 100) : 0;

  return (
    <div className="game-shell" ref={rootRef}>
      <FxLayer flashRef={flashRef} vignetteRef={vignetteRef} dimRef={dimRef} layerRef={fxLayerRef} />

      {/* Screen shake targets this frame, NOT .game-shell: a transform on the
          root would turn it into the containing block for the fixed-position
          fx layer and shift every effect by the page-centering offset. */}
      <div data-shake>

      {/* HUD */}
      <div className="hud">
        <h2 className="hud-title">
          Table <span className="mono lobby-code">{room.code}</span>
        </h2>
        <div className="row">
          <Countdown deadline={deadline} />
          <span className="badge">mag #{view.magazineNumber}</span>
          <button className="small ghost" onClick={() => setShowHelp(true)} aria-label="How to play">
            ? help
          </button>
        </div>
      </div>

      {/* the table */}
      <div className="table-wrap">
        <div className="table-stage">
          {dview.players.map((p) => {
            // `p` is the animation-synced (deferred) state; targeting/clicking
            // uses the authoritative view player so you never act on stale data.
            const vp = view.players.find((x) => x.id === p.id);
            return (
              <PlayerPlaque
                key={p.id}
                p={p}
                seatIndex={p.seat}
                playerCount={dview.players.length}
                anchorSeat={me.seat}
                isHolder={p.id === dview.turnPlayer && dview.phase !== 'game_over'}
                showTimer={p.id === dview.turnPlayer && dview.phase === 'turn'}
                isMe={p.id === myId}
                isTargetable={vp ? isTargetable(vp) : false}
                isSelected={targeting.kind === 'item2' && targeting.first === p.id}
                deadline={deadline}
                onClick={() => vp && clickPlayer(vp)}
                onCardClick={(item) => openCardInfo(item, p.id)}
              />
            );
          })}
          {/* no shell counts here on purpose — revealed once per magazine, then you count */}
          <div className="table-center" data-table-center>
            <div className="gun-mount" data-gun>
              <GunSVG />
            </div>
          </div>
        </div>
      </div>

      {/* chamber knowledge */}
      {(chamberKnown || futureKnown.length > 0) && (
        <div className="row" data-known-badges style={{ marginBottom: 10 }}>
          {chamberKnown && (
            <span
              className={`known-shell-badge chamber ${chamberKnown.shell}`}
              aria-label={`chamber: ${chamberKnown.shell}`}
              title={`chamber: ${chamberKnown.shell}`}
            >
              <MagnifyingGlassIcon style={{ width: 12, height: 12 }} />
              <ShellCasingIcon shell={chamberKnown.shell} className="shell-glyph" />
            </span>
          )}
          {futureKnown.map((k) => (
            <span
              key={k.index}
              className={`known-shell-badge ${k.shell}`}
              aria-label={`shell +${k.index - dview.shellCursor}: ${k.shell}`}
              title={`shell +${k.index - dview.shellCursor}: ${k.shell}`}
            >
              <span className="mono">+{k.index - dview.shellCursor}</span>
              <ShellCasingIcon shell={k.shell} className="shell-glyph" />
            </span>
          ))}
        </div>
      )}

      {/* grudges + saw */}
      {(view.grudgeMarks.length > 0 || view.sawActiveFor) && (
        <p className="dim">
          {view.sawActiveFor && <>⚙ saw active for {nameOf(view.sawActiveFor)} · </>}
          {view.grudgeMarks.length > 0 && (
            <>grudges: {view.grudgeMarks.map((m) => `${nameOf(m.from)} → ${nameOf(m.to)}`).join(', ')}</>
          )}
        </p>
      )}

      {/* my controls */}
      {!me.eliminated && view.phase !== 'game_over' && (
        <div className="panel stack" style={{ marginTop: 4 }}>
          <div className="row spread">
            <strong>{myTurn ? 'Your turn' : `${nameOf(view.turnPlayer)} is holding the gun…`}</strong>
            {view.you && view.you.grudgeTokens > 0 && (
              <span className="badge amber">
                <FlagIcon style={{ width: 10, height: 10 }} /> {view.you.grudgeTokens} tokens
              </span>
            )}
          </div>

          {targetingHint && (
            <div className="row">
              <span className="badge hot">{targetingHint}</span>
              <button className="small" onClick={() => setTargeting({ kind: 'none' })}>
                cancel
              </button>
            </div>
          )}

          <button
            className={`shoot-btn${targeting.kind === 'shoot' ? ' targeting' : ''}`}
            disabled={!myTurn}
            onClick={() => {
              sfx.play('cock');
              setTargeting({ kind: 'shoot' });
            }}
          >
            <span className="shoot-btn-shine" aria-hidden />
            <CrosshairIcon className="shoot-btn-icon" />
            <span className="shoot-btn-label">{targeting.kind === 'shoot' ? 'Pick a target' : 'Shoot'}</span>
          </button>

          {/* Hand renders from the animation-synced view so freshly dealt
              cards arrive WITH the deal animation, not the instant the server
              replies (which would pop them in before a shot even fires). */}
          <div className="hand">
            {(dview.you?.items ?? []).map((item, i) => (
              <ItemCard
                key={`${item}${i}`}
                item={item}
                index={i}
                disabled={false}
                onClick={() => openCardInfo(item, myId)}
              />
            ))}
          </div>

          <div className="row">
            <button className="small" disabled={!myTurn} onClick={() => setShowTrade(true)}>
              propose trade
            </button>
            <button
              className="small"
              disabled={
                !myTurn ||
                (view.you?.grudgeTokens ?? 0) < GRUDGE_CARD_COST ||
                (view.you?.items.length ?? 0) >= 8
              }
              title={`Spend ${GRUDGE_CARD_COST} grudge tokens for any card`}
              onClick={() => setShowRedeem(true)}
            >
              <FlagIcon style={{ width: 11, height: 11 }} /> redeem {GRUDGE_CARD_COST} tokens
            </button>
          </div>
        </div>
      )}

      {/* reaction window */}
      {view.phase === 'reaction' && view.pendingPlay && (
        <div
          className={`panel stack reaction-panel${view.pendingPlay.youCanCancel ? ' urgent' : ''}`}
          data-reaction-panel
          style={{ marginTop: 10 }}
        >
          {view.pendingPlay.youCanCancel && <p className="eyebrow reaction-eyebrow">You can stop this</p>}
          <strong>
            {nameOf(view.pendingPlay.actor)} plays {ITEM_DEFS[view.pendingPlay.item].name}
            {view.pendingPlay.target ? ` on ${nameOf(view.pendingPlay.target)}` : ''}
            {view.pendingPlay.targets ? ` on ${view.pendingPlay.targets.map(nameOf).join(' & ')}` : ''}…
          </strong>
          <div className="fuse-track">
            <div className="fuse-fill" style={{ width: `${fusePct}%` }} />
          </div>
          <div className="row spread">
            {view.pendingPlay.youCanCancel ? (
              <>
                <button className="primary ddt-btn" onClick={() => void api.action({ type: 'REACT_CANCEL' })}>
                  ✋ Don't do that
                </button>
                <button className="ghost" onClick={() => void api.action({ type: 'REACT_PASS' })}>
                  let it happen
                </button>
              </>
            ) : (
              <span className="dim">waiting to see if anyone objects…</span>
            )}
            <Countdown deadline={deadline} />
          </div>
        </div>
      )}

      {/* incoming trade */}
      {iAmTradeTarget && view.pendingTrade && view.pendingTrade.detail && (
        <div className="panel stack" style={{ borderColor: 'var(--brass-bright)', marginTop: 10 }}>
          <strong>{nameOf(view.pendingTrade.from)} offers you a trade:</strong>
          <p className="dim">
            they give: {view.pendingTrade.detail.offerItems.map((i) => ITEM_DEFS[i].name).join(', ') || '—'}
            {view.pendingTrade.detail.offerTokens > 0 && ` + ${view.pendingTrade.detail.offerTokens} tokens`}
            <br />
            they want: {view.pendingTrade.detail.requestItems.map((i) => ITEM_DEFS[i].name).join(', ') || '—'}
            {view.pendingTrade.detail.requestTokens > 0 && ` + ${view.pendingTrade.detail.requestTokens} tokens`}
          </p>
          <div className="row">
            <button className="primary" onClick={() => void api.action({ type: 'RESPOND_TRADE', accept: true })}>
              accept
            </button>
            <button className="ghost" onClick={() => void api.action({ type: 'RESPOND_TRADE', accept: false })}>
              decline
            </button>
          </div>
        </div>
      )}

      {/* outgoing trade */}
      {iAmTradeProposer && (
        <div className="panel row spread" style={{ marginTop: 10 }}>
          <span className="dim">trade offered to {nameOf(view.pendingTrade?.to ?? '')}…</span>
          <button className="small" onClick={() => void api.action({ type: 'CANCEL_TRADE' })}>
            withdraw
          </button>
        </div>
      )}

      {/* spectator reveal */}
      {view.spectator && view.phase !== 'game_over' && (
        <div className="panel stack" style={{ marginTop: 10 }}>
          <strong>👁 Spectator view — you see everything now</strong>
          <p className="dim mono">
            shells: {view.spectator.shellOrder.map((s) => (s === 'live' ? 'L' : 'b')).join(' ')}
          </p>
          {Object.entries(view.spectator.hands).map(([pid, items]) => (
            <p key={pid} className="dim">
              {nameOf(pid)}: {items.map((i) => ITEM_DEFS[i].name).join(', ') || 'no items'}
            </p>
          ))}
        </div>
      )}

      {/* log */}
      <div className="panel" style={{ marginTop: 10 }}>
        <button className="ghost log-toggle" onClick={() => setShowLog((v) => !v)}>
          <span>Table talk ({log.length})</span>
          <span>{showLog ? '▲' : '▼'}</span>
        </button>
        {showLog && (
          <div className="log" style={{ marginTop: 8 }}>
            {[...log].reverse().map((entry) => (
              <div key={entry.key}>{entry.text}</div>
            ))}
          </div>
        )}
      </div>

      </div>

      {/* dview + director idle, so the win screen waits for the killing
          animation (elimination stamp, grayscale) to finish playing */}
      {dview.phase === 'game_over' && !directorBusy && (
        <GameOverOverlay
          winnerName={dview.winner ? nameOf(dview.winner) : null}
          room={room}
          myId={myId}
          onRematch={() => void api.rematch()}
          onLeave={() => api.leave()}
        />
      )}

      {showTrade && view.you && <TradeModal view={view} myId={myId} onClose={() => setShowTrade(false)} />}
      {showHelp && <HelpOverlay onClose={() => setShowHelp(false)} />}
      {showRedeem && (
        <RedeemModal
          onPick={(item) => {
            void api.action({ type: 'REDEEM_GRUDGE', item });
            setShowRedeem(false);
          }}
          onClose={() => setShowRedeem(false)}
        />
      )}
      {cardInfo && (
        <CardInfoModal
          item={cardInfo.item}
          ownerName={cardInfo.ownerId === myId ? null : nameOf(cardInfo.ownerId)}
          canPlay={myTurn && cardInfo.ownerId === myId && cardInfo.item !== 'dont_do_that'}
          onPlay={() => {
            playItem(cardInfo.item);
            setCardInfo(null);
          }}
          onClose={() => setCardInfo(null)}
        />
      )}
    </div>
  );
}
