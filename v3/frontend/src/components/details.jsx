// The page's Details drawer (spec 5B B4): the full technical text that the cards and hover cards leave out. One
// provider per page (App.jsx); a card's Details button calls open('<section id>'), a hover card's "Details →" calls
// open('<term id>'), and the drawer scrolls to it. Live numbers in a detail come from useDetailVars() on the card.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { DETAILS } from '../copy/details.js';
import { glossaryText } from '../copy/glossary.js';
import { useLive } from '../live.jsx';
import { ModelSections } from '../pages/lab/ModelSections.jsx';

const Ctx = createContext(null);

/** { open(id), close(), has(id), isOpen } for the current page, or null outside a provider. */
export const useDetails = () => useContext(Ctx);

/** Live values for a term's detail text (e.g. the model names), refreshed on every render of the card. */
export function useDetailVars(id, vars) {
  const d = useContext(Ctx);
  if (d) d.vars.current[id] = vars;
}

/**
 * A card's long text that is not a glossary term (a data source, a method note), kept in the page's Details drawer
 * under its own heading. Registered on every render of the card, so it stays live.
 */
export function useDetailNote(id, title, text) {
  const d = useContext(Ctx);
  if (d && text) d.notes.current[id] = { title, text };
}

/** A quiet "Details" link that opens the drawer at a section, term or note. */
export function DetailsLink({ id, children = 'Details' }) {
  const d = useContext(Ctx);
  if (!d?.has(id)) return null;
  return <button type="button" className="link-btn details-link" onClick={() => d.open(id)}>{children}</button>;
}

/**
 * A caption at the glance level (spec 5B C1: 90 characters at most), with the long version in the Details drawer:
 * <Caption id="ins.baseline" title="Adaptive baseline" short="One simulated car over 240 days." long={…} />.
 */
export function Caption({ id, title, short, long, className = 'chart-caption' }) {
  useDetailNote(id, title, long);
  return <div className={className}>{short}{long && <> <DetailsLink id={id} /></>}</div>;
}

export function DetailsProvider({ page, children }) {
  const sections = DETAILS[page] ?? [];
  const [at, setAt] = useState(null);
  const vars = useRef({});
  const notes = useRef({});
  const value = useMemo(() => ({
    open: (id) => setAt({ id }),
    close: () => setAt(null),
    has: (id) => sections.some((s) => s.id === id || s.terms.includes(id)) || id in notes.current,
    isOpen: at != null,
    vars,
    notes,
  }), [sections, at]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {at && <DetailsDrawer sections={sections} notes={notes.current} at={at.id} vars={vars.current} onClose={value.close} />}
    </Ctx.Provider>
  );
}

function DetailsDrawer({ sections, notes, at, vars, onClose }) {
  const close = useRef(null);
  const body = useRef(null);
  const { latest } = useLive();                     // re-render every second: live numbers in the details stay live
  const engine = latest?.engine;

  useEffect(() => {
    const prev = document.activeElement;
    close.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  useEffect(() => {
    const el = body.current?.querySelector(`#details-${CSS.escape(at)}`);
    el?.scrollIntoView({ block: 'start' });
  }, [at]);

  // on <body>: the page (.main) is its own stacking context, under the top bar; the drawer belongs over everything
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer lab-drawer" role="dialog" aria-modal="true" aria-labelledby="details-title" ref={body}>
        <div className="row">
          <h2 className="lab-drawer__title" id="details-title">Details</h2>
          <div className="spacer" />
          <button ref={close} className="btn ghost" onClick={onClose} aria-label="Close details"><X size={15} /></button>
        </div>
        {sections.map((s) => (
          <section key={s.id} id={`details-${s.id}`} className={s.id === at ? 'details-on' : undefined} aria-labelledby={`details-h-${s.id}`}>
            <h3 className="details-h" id={`details-h-${s.id}`}>{s.title}</h3>
            {s.terms.map((t) => {
              const g = glossaryText(t, vars[t]);
              if (!g?.detail) return null;
              return (
                <div key={t} id={`details-${t}`} className={`details-term ${t === at ? 'details-on' : ''}`}>
                  <b>{g.label}</b>
                  <p className="lab-drawer__note">{g.detail}</p>
                </div>
              );
            })}
            {s.render === 'models' && engine?.votes && <ModelSections engine={engine} />}
          </section>
        ))}
        {Object.entries(notes).map(([id, n]) => (
          <section key={id} id={`details-${id}`} className={id === at ? 'details-on' : undefined} aria-labelledby={`details-h-${id}`}>
            <h3 className="details-h" id={`details-h-${id}`}>{n.title}</h3>
            <p className="lab-drawer__note">{n.text}</p>
          </section>
        ))}
      </aside>
    </>,
    document.body,
  );
}
