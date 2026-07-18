import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { MIN_PLAYERS } from '@shellshock/shared';
import { api } from '../socket';
import { useStore } from '../store';

export function Lobby(): JSX.Element {
  const room = useStore((s) => s.room);
  const setError = useStore((s) => s.setError);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from(el.children, { autoAlpha: 0, x: -10, stagger: 0.06, duration: 0.35, ease: 'power2.out' });
    });
    return () => mm.revert();
  }, [room?.players.length]);

  if (!room) return <></>;

  const me = room.players.find((p) => p.id === room.yourId);
  const isHost = !!me?.isHost;
  const canStart = room.players.length >= MIN_PLAYERS;

  return (
    <div className="gate" style={{ textAlign: 'left' }}>
      <span className="eyebrow">Table open</span>
      <h1>
        <span className="mono lobby-code">{room.code}</span>
      </h1>
      <p className="tagline">
        Share this code with your friends. {room.players.length}/5 seated.
        <button className="small" style={{ marginLeft: 8 }} onClick={() => void navigator.clipboard?.writeText(room.code)}>
          copy
        </button>
      </p>
      <div className="panel stack" ref={listRef} style={{ marginTop: 14 }}>
        {room.players.map((p) => (
          <div key={p.id} className={`row spread lobby-seat${p.id === room.yourId ? ' you' : ''}`}>
            <strong>{p.name}</strong>
            <span className="row">
              {p.isHost && <span className="badge amber">host</span>}
              {p.id === room.yourId && <span className="badge hot">you</span>}
              {!p.connected && <span className="badge">disconnected</span>}
            </span>
          </div>
        ))}
      </div>
      <div className="stack" style={{ marginTop: 16 }}>
        {isHost ? (
          <button
            className="primary"
            disabled={!canStart}
            onClick={() =>
              void api.start().then((r) => {
                if (!r.ok) setError(r.error ?? 'could not start');
              })
            }
          >
            {canStart ? 'Start the game' : `Need ${MIN_PLAYERS}+ players`}
          </button>
        ) : (
          <p className="dim">waiting for the host to start…</p>
        )}
        <button className="ghost" onClick={() => api.leave()}>
          leave
        </button>
      </div>
    </div>
  );
}
