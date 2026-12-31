// How a practical describes something that moves, for the motion viewer (ui/MotionPanel) and the 3D bench:
// where each body is at any time of the last run, with its velocity, acceleration and forces. Everything is
// worked out from the engine's own run, so a paused picture and a measurement can never disagree.

export type ArrowKind = 'v' | 'vx' | 'vy' | 'a' | 'F' | 'p';
/** A vector on a body, in its own unit (m/s, m/s², N, kg·m/s). */
export interface Arrow { kind: ArrowKind; label: string; x: number; y: number; unit: string }
export interface Body { id: string; label: string; /** metres */ x: number; y: number; shape: 'ball' | 'box' | 'source' | 'person'; arrows: Arrow[] }
export interface Frame { bodies: Body[]; facts: [string, string][]; note: string; /** Wavefronts. */ rings?: { x: number; y: number; r: number }[]; /** What is heard now (Hz) and how loud (0–1). */ sound?: { hz: number; gain: number } }
export interface Trace { label: string; unit: string; at: (t: number) => number }
export interface Motion {
  /** The step of the run it shows: a new number is a new run. */ id: number;
  duration: number;
  world: { x0: number; x1: number; y0: number; y1: number };
  at(t: number): Frame;
  /** Bodies whose path is drawn, with a dot at equal times. */ trail?: string[];
  traces?: Trace[];
  /** Height of the ground line. */ ground?: number;
  /** Moments worth stopping at. */ stops?: { t: number; label: string }[];
  /** Said when the bench cannot show the whole run. */ bench?: string;
}
/** Forces on one body (a free-body diagram). Angle in degrees, anticlockwise from the right. */
export interface FreeBody { id: string; name: string; forces: { label: string; name: string; N: number; deg: number; /** Said in place of the size, when the learner has not measured it. */ say?: string }[]; note: string }
export const num = (v: number, dp = 2) => { const t = v.toFixed(dp); return (/^-0(\.0+)?$/.test(t) ? t.slice(1) : t).replace('-', '−'); };
