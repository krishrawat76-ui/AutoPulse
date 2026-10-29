// The Signature lab's refracting glass controls (@zakisheriff/liquid-glass). Each one renders the library's component on
// Chromium (lib/refraction.js) and the lab's own control everywhere else, with the same props either way.
import { GlassButton, GlassCard, GlassSegmented } from '@zakisheriff/liquid-glass';
import '@zakisheriff/liquid-glass/styles.css';
import { Tabs } from '../../components/ui.jsx';
import { REFRACTS } from '../../lib/refraction.js';

/** A tab row centred in its card. items: [[id, name], …] as for <Tabs>. */
export function GlassTabs({ items, value, onChange, label }) {
  if (!REFRACTS) return <div className="glass-tabs"><Tabs items={items} value={value} onChange={onChange} /></div>;
  return (
    <div className="glass-tabs">
      <GlassSegmented size="sm" aria-label={label} options={items.map(([, name]) => name)}
        value={Math.max(0, items.findIndex(([id]) => id === value))} onChange={(i) => onChange(items[i][0])} />
    </div>
  );
}

/** A button: `variant` 'filled' | 'clear' | 'glass' on Chromium; the lab's .btn (primary / ghost) elsewhere. */
export const GButton = ({ variant = 'glass', size = 'sm', icon, className = '', children, ...rest }) => {
  if (REFRACTS) return <GlassButton variant={variant} size={size} icon={icon} className={`g-btn ${className}`} {...rest}>{children}</GlassButton>;
  const tone = variant === 'filled' ? 'primary' : variant === 'clear' ? 'ghost' : '';
  return <button type="button" className={`btn ${tone} ${className}`} {...rest}>{icon}{children}</button>;
};

/** A card: GlassCard on Chromium, a plain section carrying the lab's `.panel` look elsewhere. */
export function GCard({ ref, className = '', panel = 'panel panel-pad', padding = '16px 18px', radius = '22px', children, ...rest }) {
  if (!REFRACTS) return <section ref={ref} className={`${panel} ${className}`} {...rest}>{children}</section>;
  return <GlassCard ref={ref} role="region" padding={padding} radius={radius} className={`g-card ${className}`} {...rest}>{children}</GlassCard>;
}

/** A pill chip over the car (the sensor chips). `ref` is the chip itself: the pins measure it. */
export function GChip({ ref, className = '', children, ...rest }) {
  if (!REFRACTS) return <span ref={ref} className={`car-chip ${className}`} {...rest}>{children}</span>;
  return <GlassCard ref={ref} variant="clear" padding="0 12px 0 10px" radius="999px" intensity={6} className={`car-chip g-chip ${className}`} {...rest}>{children}</GlassCard>;
}
