import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { api } from '../socket';
import { useStore } from '../store';
import { GunSVG } from '../components/GunSVG';

const NAME_KEY = 'shellshock.name';

export function Home(): JSX.Element {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const setError = useStore((s) => s.setError);
  const gunRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = gunRef.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from(el, { autoAlpha: 0, y: -14, rotation: -6, duration: 0.8, ease: 'power3.out' });
    });
    mm.add('(prefers-reduced-motion: reduce)', () => {
      gsap.from(el, { autoAlpha: 0, duration: 0.4 });
    });
    return () => mm.revert();
  }, []);

  const remember = (): string => {
    const trimmed = name.trim();
    localStorage.setItem(NAME_KEY, trimmed);
    return trimmed;
  };

  const create = async (): Promise<void> => {
    const n = remember();
    if (!n) return setError('pick a name first');
    setBusy(true);
    const res = await api.createRoom(n);
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'could not create room');
  };

  const join = async (): Promise<void> => {
    const n = remember();
    if (!n) return setError('pick a name first');
    if (code.trim().length !== 4) return setError('room codes are 4 letters');
    setBusy(true);
    const res = await api.joinRoom(code.trim().toUpperCase(), n);
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'could not join room');
  };

  return (
    <div className="gate">
      <div className="gun-mount" ref={gunRef} style={{ width: 140, height: 60, margin: '0 auto 10px', transform: 'rotate(-6deg)' }}>
        <GunSVG />
      </div>
      <span className="eyebrow">2–5 players · one gun</span>
      <h1 className="stencil gate-title">Shellshock Roulette</h1>
      <p className="tagline">Live rounds and blanks, split between friends. Trust no one at this table.</p>
      <div className="stack" style={{ marginTop: 22 }}>
        <input
          placeholder="your name"
          maxLength={20}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void create();
          }}
        />
        <button className="primary" disabled={busy} onClick={() => void create()}>
          Create a table
        </button>
        <div className="row">
          <input
            placeholder="ROOM CODE"
            maxLength={4}
            className="mono"
            style={{ textTransform: 'uppercase', width: 130, flex: '0 0 auto' }}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void join();
            }}
          />
          <button disabled={busy} onClick={() => void join()} style={{ flex: 1 }}>
            Join table
          </button>
        </div>
      </div>
    </div>
  );
}
