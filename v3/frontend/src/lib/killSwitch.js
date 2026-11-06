// Spec 5C kill switches: URL flags that turn one new effect off in seconds, in any build, so a browser problem can be
// isolated without a dev server. ?noblur (the progressive blur under the bar), ?noisland (the pills' morph),
// ?nonotif (the notification card's animation), ?nofrost (spec 5M 3c: the frost the stage draws under the cards).
const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const KILL = { blur: q.has('noblur'), island: q.has('noisland'), notif: q.has('nonotif'), frost: q.has('nofrost') };
