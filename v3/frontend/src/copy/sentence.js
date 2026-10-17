// End a sentence built from a variable string with exactly one full stop (v4 bug B5): "… healthy s)." never
// becomes "… healthy s).." when the string already ends in . ! ? or an ellipsis.
export function sentence(s) {
  const t = String(s ?? '').trimEnd();
  if (!t) return t;
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}
