// Where each tab was scrolled to (v4 bug B1). Every tab shares the shell's one scroll container, so a tab
// switch saves the tab being left and the tab being opened gets its own position back (top the first time).
export function createScrollMemory() {
  const at = new Map();
  return {
    save(tab, y) { if (tab) at.set(tab, Math.max(0, Math.round(y || 0))); },
    get(tab) { return at.get(tab) ?? 0; },
    forget(tab) { at.delete(tab); },
  };
}
