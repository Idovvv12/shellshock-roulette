import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import * as sfx from './audio/sfx';
import { useStore } from './store';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { Game } from './screens/Game';

export function App(): JSX.Element {
  const [muted, setMuted] = useState(sfx.isMuted());

  useEffect(() => {
    // Audio can only start from a user gesture (autoplay policy).
    const onGesture = (): void => sfx.unlock();
    window.addEventListener('pointerdown', onGesture);
    window.addEventListener('keydown', onGesture);
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);

  const room = useStore((s) => s.room);
  const view = useStore((s) => s.view);
  const error = useStore((s) => s.error);
  const connected = useStore((s) => s.connected);
  const setError = useStore((s) => s.setError);
  const toastRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3500);
    return () => clearTimeout(t);
  }, [error, setError]);

  useEffect(() => {
    const el = toastRef.current;
    if (!el || !error) return;
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.fromTo(el, { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.35, ease: 'back.out(2.2)' });
    });
    mm.add('(prefers-reduced-motion: reduce)', () => {
      gsap.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 });
    });
    return () => mm.revert();
  }, [error]);

  let screen: JSX.Element;
  if (!room) {
    screen = <Home />;
  } else if (room.status === 'lobby') {
    screen = <Lobby />;
  } else if (view) {
    screen = <Game />;
  } else {
    screen = <p className="dim">loading table…</p>;
  }

  return (
    <>
      {!connected && <p className="connecting">connecting to the table…</p>}
      {screen}
      {error && (
        <div className="error-toast" ref={toastRef}>
          {error}
        </div>
      )}
      <button
        className="ghost small mute-toggle"
        aria-label={muted ? 'unmute sound' : 'mute sound'}
        title={muted ? 'unmute sound' : 'mute sound'}
        onClick={() => {
          const next = !muted;
          sfx.setMuted(next);
          setMuted(next);
          if (!next) {
            sfx.unlock();
            sfx.play('ui');
          }
        }}
      >
        {muted ? '🔇' : '🔊'}
      </button>
    </>
  );
}
