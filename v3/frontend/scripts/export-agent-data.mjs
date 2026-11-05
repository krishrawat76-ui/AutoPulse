// Spec 5I: hand the backend agent the same words and places the dashboard uses.
//   node scripts/export-agent-data.mjs      (also: npm run export-agent-data)
// Writes ../backend/agent/data/glossary.json (every glossary entry resolved with the default live values) and
// views.json (the open_view / highlight table). tests/agentData.test.js fails when the committed files are stale.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { agentData } from '../src/assistant/agentData.js';

const out = (name) => fileURLToPath(new URL(`../../backend/agent/data/${name}`, import.meta.url));
const { glossary, views } = agentData();
writeFileSync(out('glossary.json'), `${JSON.stringify(glossary, null, 1)}\n`);
writeFileSync(out('views.json'), `${JSON.stringify(views, null, 1)}\n`);
console.log(`glossary.json: ${glossary.entries.length} entries; views.json: ${Object.keys(views.tabs).length} tabs, ${Object.keys(views.zones).length} zones`);
