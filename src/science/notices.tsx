import { ShieldCheck } from 'lucide-react';

/** Shown in place of the 3D view when Simplified mode is on. */
export function SimplifiedNotice() {
  return <div className="cl-fallback sci-simple" role="note"><h2>Simplified laboratory</h2><p>The 3D view is off on this device. Every action, reading and record works the same: use the panel.</p><p className="tiny">Change this under “3D display on this device” on the lab’s home page.</p></div>;
}

/** A virtual practical is not authorisation to do the real one. */
export function RealWorldNotice() {
  return <p className="sci-realworld" role="note"><ShieldCheck size={14} /> This is a simulation. Completing it does not certify you to carry out this procedure in a real laboratory: do that only with a qualified teacher, following your school’s safety rules.</p>;
}
