// Which tab and view the person is looking at, sent with every question so "what's this chart?" works (spec 5I §4).
// Pages report their own sub-tab with useReportView(page, tab); App reports the page.
import { useEffect } from 'react';
import { VIEWS } from './views.js';

const PAGE_TO_TAB = Object.fromEntries(Object.entries(VIEWS).map(([id, t]) => [t.page, id]));
const seen = {};                                   // page id -> its current sub-tab

export function useReportView(page, tab) {
  useEffect(() => { seen[page] = tab; }, [page, tab]);
}

/** {tab, view} in the agent's words (views.js ids) for an App page id. */
export function where(page) {
  const tab = PAGE_TO_TAB[page] ?? null;
  if (!tab) return { tab: null, view: null };
  const sub = seen[page];
  const view = Object.entries(VIEWS[tab].views).find(([, v]) => v.tab && v.tab === sub)?.[0] ?? null;
  return { tab, view };
}
