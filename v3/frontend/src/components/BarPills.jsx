// Page-specific pills in the shell's top bar (spec 03 §4: "Warm engine · 2,600 rpm and up", "62 km/h",
// "2,736 rpm", "Illustrative data"). The bar owns the slot; the current page fills it.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePageActive } from '../stage/stage.jsx';

export default function BarPills({ children }) {
  const active = usePageActive();
  const [el, setEl] = useState(null);
  useEffect(() => { setEl(document.getElementById('bar-pills')); }, []);
  return active && el ? createPortal(children, el) : null;
}
