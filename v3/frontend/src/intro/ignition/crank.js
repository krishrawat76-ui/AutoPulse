// Spec 5A §4: when has the engine caught? Pure, tested in node.
// The live link reports rpm a few times a second; the engine has caught once it has held CATCH_RPM for CATCH_HOLD
// seconds. A start that has not caught within TIMEOUT seconds has failed (only while cranking: a dashboard that may
// not start the engine itself keeps waiting for the vehicle laptop to do it).

export const CATCH_RPM = 500;
export const CATCH_HOLD = 0.5;
export const TIMEOUT = 8;

/** A detector: feed(t seconds, rpm or null) -> 'wait' | 'caught' | 'timeout'. `timeout`: Infinity to never give up. */
export function catchDetector({ rpm: threshold = CATCH_RPM, hold = CATCH_HOLD, timeout = TIMEOUT } = {}) {
  let since = null;
  let start = null;
  let done = null;
  return {
    feed(t, rpm) {
      if (done) return done;
      if (start == null) start = t;
      if (rpm != null && rpm >= threshold) {
        if (since == null) since = t;
        if (t - since >= hold) return (done = 'caught');
      } else since = null;
      if (t - start >= timeout) return (done = 'timeout');
      return 'wait';
    },
  };
}
