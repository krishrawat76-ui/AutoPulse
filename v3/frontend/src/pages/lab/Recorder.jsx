// Dev only: record the live frames for a repeatable demo. Save, put the file in public/replays/, then
// open /dashboard?page=signatures&replay=<file name without .json>.
import { useState } from 'react';
import { Circle, Square } from 'lucide-react';
import { recorder } from '../../live.jsx';
import { GButton } from './Glass.jsx';

export default function Recorder({ history, vehicle }) {
  const [on, setOn] = useState(recorder.on);
  const start = () => { recorder.start(history); setOn(true); };
  const stop = () => {
    const data = recorder.stop();
    setOn(false);
    const name = `${vehicle?.car_type ?? 'car'}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `${name}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return on
    ? <GButton variant="glass" icon={<Square size={13} />} onClick={stop} title="Save the recording as JSON">Stop and save · {recorder.count} s</GButton>
    : <GButton variant="clear" icon={<Circle size={13} />} onClick={start} title="Dev only: record frames for a replay">Record demo</GButton>;
}
