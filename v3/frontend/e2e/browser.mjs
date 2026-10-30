// Launch Chromium for the e2e scripts: installed Google Chrome when there is one (the default on the team's laptops),
// else Playwright's own Chromium (CI and cloud containers). PW_CHROMIUM=<path> forces a binary.
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const FALLBACK = ['/opt/pw-browsers/chromium'];

export function launchChromium(opts = {}) {
  const forced = process.env.PW_CHROMIUM;
  if (forced) return chromium.launch({ ...opts, executablePath: forced });
  return chromium.launch({ ...opts, channel: 'chrome' }).catch((e) => {
    const path = FALLBACK.find((p) => existsSync(p));
    if (!path) throw e;
    return chromium.launch({ ...opts, executablePath: path });
  });
}
