import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import type { RoomStatePayload } from '@shellshock/shared';

export function GameOverOverlay({
  winnerName,
  room,
  myId,
  onRematch,
  onLeave,
}: {
  winnerName: string | null;
  room: RoomStatePayload;
  myId: string;
  onRematch: () => void;
  onLeave: () => void;
}): JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: reduce)', () => {
      gsap.from(el, { autoAlpha: 0, duration: 0.3 });
    });
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from(el, { autoAlpha: 0, scale: 0.86, y: 20, duration: 0.55, ease: 'back.out(1.5)' });
    });
    return () => mm.revert();
  }, []);

  const votes = room.players.filter((p) => p.rematchVote).length;
  const connectedCount = room.players.filter((p) => p.connected).length;
  const iVoted = room.players.find((p) => p.id === myId)?.rematchVote ?? false;

  return (
    <div className="overlay">
      <div className="panel gameover-overlay" ref={panelRef}>
        <span className="eyebrow">Table's closed</span>
        <h2 className="gameover-winner">{winnerName ? `${winnerName} wins` : 'Game over'}</h2>
        <p className="gameover-sub">
          {votes}/{connectedCount} at the table want to run it back
        </p>
        <div className="stack">
          <button className="primary gameover-cta" disabled={iVoted} onClick={onRematch}>
            {iVoted ? 'Waiting on the table…' : 'Play again'}
          </button>
          <button className="ghost" onClick={onLeave}>
            Leave table
          </button>
        </div>
      </div>
    </div>
  );
}
