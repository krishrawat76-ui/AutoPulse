// 5K robustness: the live socket's reconnect back-off, and whether the live data is cut off (and where). Pure: live.jsx
// uses them, components/ConnectionNotice.jsx shows the result, tests/connection.test.js checks them.

/** Wait before reconnect attempt n (0-based): 1 s, 1.6 s, 2.6 s ... capped at 8 s. */
export const backoff = (n) => Math.min(1000 * 1.6 ** n, 8000);

/**
 * Is the live data cut off, and where? null while everything is fine (or there is no car to lose: the pairing screens
 * handle that). Otherwise { where: 'api' | 'vehicle', attempt, ago } with `ago` the seconds since the last frame.
 */
export function connectionState({ api, everOpen, link, stale, latest, replay, attempt = 0, lastAt = 0, now = Date.now() }) {
  if (replay) return null;
  const ago = lastAt ? Math.max(0, Math.round((now - lastAt) / 1000)) : null;
  if (!latest && link.state !== 'lost') return null;          // no car on screen to lose: the pairing screens speak
  if (everOpen && api !== 'open') return { where: 'api', attempt, ago };
  if (link.state === 'lost' || link.state === 'connecting' || stale) return { where: 'vehicle', attempt: 0, ago, host: link.host, port: link.port };
  return null;
}
