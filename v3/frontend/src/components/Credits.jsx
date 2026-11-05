// Credits (CC BY needs a visible credit): the five car models, the sound and the fonts. Opened from the
// version tag at the foot of the icon rail. The full list is frontend/CREDITS.md.
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

const CARS = [
  ['Sedan', 'Generic Sedan Car', 'https://sketchfab.com/3d-models/58c33766470d46e7b2aed542650494e5', 'MMC Works'],
  ['SUV', 'MMC Generic Small SUV Car', 'https://sketchfab.com/3d-models/5db696c6ed5d4bdc87905c1040fa072a', 'MMC Works'],
  ['Coupe', 'Generic Sport Coupé Car', 'https://sketchfab.com/3d-models/820a13c4831c41959ce75e6c2014e882', 'MMC Works'],
  ['Pickup', "Lightbody Lifted '85", 'https://sketchfab.com/3d-models/67beae18c3d24be68f9c8f0ec382d8e3', 'Daniel Zhabotinsky'],
  ['Hatchback', 'Generic passenger car pack', 'https://sketchfab.com/3d-models/20f9af9b8a404d5cb022ac6fe87f21f5', 'Comrade1280'],
];

export default function Credits({ onClose }) {
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {                                        // a modal dialog: focus moves in, Escape closes, focus goes back
    const prev = document.activeElement;
    closeRef.current?.focus();
    const esc = (e) => e.key === 'Escape' && onCloseRef.current();
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); prev?.focus?.(); };
  }, []);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer credits" role="dialog" aria-modal="true" aria-labelledby="credits-title">
        <div className="row">
          <h2 id="credits-title" style={{ margin: 0, font: '500 20px var(--sans)', letterSpacing: '-.02em' }}>Credits</h2>
          <span className="spacer" />
          <button ref={closeRef} className="ask-trigger" onClick={onClose} aria-label="Close credits"><X size={16} aria-hidden /></button>
        </div>
        <section>
          <div className="label" style={{ marginBottom: 6 }}>Car models · CC BY 4.0</div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
            {CARS.map(([car, name, url, by]) => (
              <li key={car}>{car}: <a href={url} target="_blank" rel="noreferrer">{name}</a> by {by}</li>
            ))}
          </ul>
          <p className="note" style={{ marginTop: 8 }}>
            Licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">Creative Commons Attribution 4.0</a>.
            Re-oriented and scaled; drawn as x-ray line art, and painted for the launch intro.
          </p>
        </section>
        <section>
          <div className="label" style={{ marginBottom: 6 }}>Sound</div>
          <p className="note" style={{ margin: 0 }}>The starter and idle are synthesized for this project (CC0).</p>
        </section>
        <section>
          <div className="label" style={{ marginBottom: 6 }}>Fonts</div>
          <p className="note" style={{ margin: 0 }}>Geist and Geist Mono (Vercel), SIL Open Font License 1.1.</p>
        </section>
      </div>
    </>
  );
}
