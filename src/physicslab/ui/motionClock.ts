// One clock for a run: the motion viewer and the 3D bench both follow it, so pausing one pauses the other.
// Time is the run's own time in seconds; `speed` is how fast it is shown.

import type { Frame, Motion } from '../engine/motion';

export class MotionClock {
  motion: Motion | null = null; t = 0; playing = false; speed = 1; sound = false;
  private raf = 0; private last = 0; private subs = new Set<() => void>(); private voice: { ctx: AudioContext; osc: OscillatorNode; gain: GainNode } | null = null;
  constructor(readonly still: boolean) {}
  on(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  private tell() { this.subs.forEach((f) => f()); this.sing(); }
  /** A new run plays from its start; with reduced motion it waits at the start to be stepped through. */
  load(m: Motion | null, play: boolean) { if (m?.id === this.motion?.id) { this.motion = m; return; } this.motion = m; this.t = 0; this.stop(); if (m && play && !this.still) this.play(); else this.tell(); }
  play() { if (!this.motion) return; if (this.t >= this.motion.duration - 1e-6) this.t = 0; this.playing = true; this.last = performance.now(); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.tick); this.tell(); }
  pause() { this.stop(); this.tell(); }
  seek(t: number) { this.stop(); this.t = Math.min(this.motion?.duration ?? 0, Math.max(0, t)); this.tell(); }
  setSpeed(k: number) { this.speed = k; this.tell(); }
  private stop() { this.playing = false; cancelAnimationFrame(this.raf); }
  private tick = (now: number) => {
    const m = this.motion; if (!m || !this.playing) return; this.t += Math.min(0.25, (now - this.last) / 1000) * this.speed; this.last = now;
    if (this.t >= m.duration) { this.t = m.duration; this.playing = false; } else this.raf = requestAnimationFrame(this.tick); this.tell();
  };
  frame(): Frame | null { return this.motion?.at(this.t) ?? null; }
  /** Sound is only ever started by the learner's own tap. */
  setSound(on: boolean) {
    this.sound = on; if (on && !this.voice) { try { const ctx = new AudioContext(), osc = ctx.createOscillator(), gain = ctx.createGain(); osc.type = 'triangle'; gain.gain.value = 0; osc.connect(gain).connect(ctx.destination); osc.start(); this.voice = { ctx, osc, gain }; } catch { this.sound = false; } }
    void this.voice?.ctx.resume?.(); this.tell();
  }
  private sing() { const v = this.voice; if (!v) return; const s = this.sound && this.playing ? this.frame()?.sound : undefined, at = v.ctx.currentTime; if (s) v.osc.frequency.setTargetAtTime(s.hz, at, 0.01); v.gain.gain.setTargetAtTime(s ? 0.02 + 0.08 * s.gain : 0, at, 0.03); }
  dispose() { this.stop(); this.subs.clear(); if (this.voice) { this.voice.osc.stop(); void this.voice.ctx.close(); this.voice = null; } }
}
