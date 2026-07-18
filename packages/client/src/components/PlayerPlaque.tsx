import { ITEM_DEFS, TURN_TIMEOUT_MS, type ItemType, type PublicPlayerView } from '@shellshock/shared';
import { useEffect, useState } from 'react';
import { HeartIcon, LockIcon, ShieldIcon, FlagIcon, ITEM_ICONS } from './icons';
import { seatPosition } from '../fx/geometry';

function TimerFill({ deadline, active }: { deadline: number | null; active: boolean }): JSX.Element | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active || !deadline) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [active, deadline]);
  if (!active || !deadline) return null;
  const remaining = Math.max(0, deadline - now);
  const pct = Math.min(100, (remaining / TURN_TIMEOUT_MS) * 100);
  return (
    <div className="plaque-timerbar">
      <div className={`plaque-timerbar-fill${pct < 25 ? ' urgent' : ''}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function Hearts({ p }: { p: PublicPlayerView }): JSX.Element {
  const pips = Array.from({ length: p.maxLives }, (_, i) => i < p.lives);
  return (
    <div className="hearts-row" data-hearts>
      {pips.map((filled, i) => (
        <span key={i} className="heart-pip" data-heart-index={i} data-filled={filled ? '1' : '0'}>
          <HeartIcon filled={filled} />
        </span>
      ))}
    </div>
  );
}

export function PlayerPlaque({
  p,
  seatIndex,
  playerCount,
  anchorSeat,
  isHolder,
  showTimer,
  isMe,
  isTargetable,
  isSelected,
  deadline,
  onClick,
  onCardClick,
}: {
  p: PublicPlayerView;
  seatIndex: number;
  playerCount: number;
  /** The viewing player's seat — anchored to the bottom of the table. */
  anchorSeat: number;
  /** Holds the gun right now (drives the hot rim light) — true through 'turn' and 'reaction'. */
  isHolder: boolean;
  /** Show the burning-down turn timer bar — only during the 'turn' phase. */
  showTimer: boolean;
  isMe: boolean;
  isTargetable: boolean;
  isSelected: boolean;
  deadline: number | null;
  onClick: () => void;
  /** Tap a face-up card to see what it does. */
  onCardClick: (item: ItemType) => void;
}): JSX.Element {
  const pos = seatPosition(seatIndex, playerCount, anchorSeat);
  return (
    <div
      className="seat"
      style={{ left: `${pos.leftPct}%`, top: `${pos.topPct}%` }}
      data-seat={seatIndex}
    >
      <div
        className={[
          'plaque',
          isHolder ? 'turn' : '',
          p.eliminated ? 'dead' : '',
          isTargetable ? 'targetable' : '',
          isSelected ? 'selected' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        data-player-id={p.id}
        data-plaque
        onClick={onClick}
        role={isTargetable ? 'button' : undefined}
        tabIndex={isTargetable ? 0 : undefined}
      >
        <div className="plaque-rim" data-rim />
        <TimerFill deadline={deadline} active={showTimer} />
        <div className="plaque-name">
          <span>{p.name}</span>
          {isMe && <span className="you-tag">YOU</span>}
        </div>
        {p.eliminated ? (
          <span className="eliminated-label">eliminated</span>
        ) : (
          <>
            <Hearts p={p} />
            {/* hands are fully public — everyone's cards face-up */}
            {p.items.length > 0 && (
              <div className="plaque-cards" data-plaque-cards>
                {p.items.map((item, i) => {
                  const Icon = ITEM_ICONS[item];
                  return (
                    <button
                      key={`${item}${i}`}
                      type="button"
                      className="mini-card"
                      data-tier={ITEM_DEFS[item].tier}
                      title={`${ITEM_DEFS[item].name} — tap to read`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCardClick(item);
                      }}
                    >
                      <Icon />
                    </button>
                  );
                })}
              </div>
            )}
            <div className="plaque-badges">
              {p.grudgeTokens > 0 && (
                <span className="badge amber">
                  <FlagIcon style={{ width: 9, height: 9 }} /> {p.grudgeTokens}
                </span>
              )}
              {p.shieldActive && (
                <span className="badge hot" data-shield-badge>
                  <ShieldIcon style={{ width: 9, height: 9 }} /> shield
                </span>
              )}
              {p.handcuffed && (
                <span className="badge">
                  <LockIcon style={{ width: 9, height: 9 }} /> cuffed
                </span>
              )}
              {!p.connected && <span className="badge">offline</span>}
            </div>
          </>
        )}
        <div className="plaque-crack" data-crack />
        <div className="elim-stamp" data-elim-stamp aria-hidden={!p.eliminated}>
          Eliminated
        </div>
      </div>
    </div>
  );
}
