// Spec 5I: the backend agent's glossary and views (backend/agent/data/*.json) match the dashboard's own.
// If this fails: npm run export-agent-data, then commit the two JSON files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { agentData } from '../src/assistant/agentData.js';
import { VIEWS, ZONES, viewNav, zoneNav } from '../src/assistant/views.js';

const read = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../backend/agent/data/${name}`, import.meta.url)), 'utf8'));

test('backend glossary.json and views.json are up to date', () => {
  const { glossary, views } = agentData();
  assert.deepEqual(read('glossary.json'), JSON.parse(JSON.stringify(glossary)));
  assert.deepEqual(read('views.json'), JSON.parse(JSON.stringify(views)));
});

test('every view and zone the agent can name opens somewhere', () => {
  for (const [tab, t] of Object.entries(VIEWS)) {
    assert.ok(viewNav(tab).nav.page === t.page);
    for (const v of Object.keys(t.views)) {
      const { nav, label } = viewNav(tab, v);
      assert.ok(nav.page && (nav.tab || nav.spot) && label, `${tab}/${v}`);
    }
  }
  for (const z of Object.keys(ZONES)) assert.equal(zoneNav(z).nav.page, 'check');
  assert.equal(viewNav('nowhere'), null);
  assert.deepEqual(viewNav('signature_lab', 'speed_map'), { nav: { page: 'signatures', spot: 'sig-plot', tab: 'speedmap' }, label: 'Speed map' });
});
