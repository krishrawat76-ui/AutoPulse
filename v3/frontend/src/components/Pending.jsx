// 5K: what a card shows before its data arrives, or when the server didn't answer: never a blank card. While loading, a
// quiet line with a spinner; on failure, what went wrong in plain words and a Try again button (useApi also retries by
// itself every few seconds, so the page recovers when the server comes back without anyone touching it).
import { LoaderCircle, RefreshCw } from 'lucide-react';

export default function Pending({ req, children = 'Loading…' }) {
  if (req?.error) {
    return (
      <div className="pending is-error glass" role="alert">
        <b>Couldn't load this from the AutoPulse server.</b>
        <span className="t-secondary">It isn't answering right now. This page tries again by itself every few seconds; check that the launcher window is still open.</span>
        <button type="button" className="btn ghost" onClick={req.retry}><RefreshCw size={14} aria-hidden />Try again</button>
      </div>
    );
  }
  return <div className="pending" role="status"><LoaderCircle size={15} className="spin" aria-hidden />{children}</div>;
}
