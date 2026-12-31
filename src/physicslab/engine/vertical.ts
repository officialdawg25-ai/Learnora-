// PhysicsLab engine: vertical projectile motion (PL-13). Model id: vertical-launcher.v1 (flight: point-ball.v1)
//
// The launcher points straight up. A gate at the muzzle shows the launch speed and, as the ball comes back,
// the time it was away and its return speed. A camera beside a rule gives the greatest height to 5 mm.
// Six settings, about 2.0 to 5.0 m/s, repeating within 0.5 %.

import { normal, seedRng } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';
import { BALLS, WORLDS, flight, type BallId, type Shot } from './flight';

export const VERTICAL_ENGINE_VERSION = 'physicslab-vertical/0.1.0';
export const V_SPEEDS = [2.0, 2.6, 3.2, 3.8, 4.4, 5.0]; export const VERTICAL_ROWS = 12;
export type VAction = { type: 'speed'; setting: number } | { type: 'ball'; ball: BallId } | { type: 'air'; on: boolean } | { type: 'launch' } | RecordAction;
export interface VState extends LBase<VAction> { experimentId: 'PL-13'; setting: number; ball: BallId; air: boolean; run: { id: number; shot: Shot } | null }
export function createVerticalLab(seed: number): VState {
  return { experimentId: 'PL-13', engineVersion: VERTICAL_ENGINE_VERSION, seed: seed >>> 0, rng: seedRng(seed), seq: 0, measurements: [], records: [], log: [], setting: 1, ball: 'steel', air: true, run: null };
}
const KEYS = new Set(Array.from({ length: VERTICAL_ROWS }, (_, i) => ['v', 't', 'H'].map((k) => `${k}-${i + 1}`)).flat());
export function stepVertical(prev: VState, action: VAction): { state: VState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason }), say = (text: string) => events.push({ kind: 'observation', text });
    switch (action.type) {
      case 'speed': if (!(action.setting >= 1 && action.setting <= V_SPEEDS.length)) { refuse(`Choose a launch setting from 1 to ${V_SPEEDS.length}.`); break; } s.setting = Math.round(action.setting); say(`You draw the spring back to setting ${s.setting}.`); break;
      case 'ball': if (s.ball === action.ball) { refuse('That ball is already in the launcher.'); break; } s.ball = action.ball; say(`You load the ${BALLS[action.ball].name}.`); break;
      case 'air': if (s.air === action.on) { refuse(`Air resistance is already ${s.air ? 'included' : 'left out'}.`); break; } s.air = action.on; say(action.on ? 'Air resistance is included again.' : 'Ideal model: air resistance is left out. No real launch is free of it.'); break;
      case 'launch': {
        const v = V_SPEEDS[s.setting - 1] * (1 + 0.005 * normal(s.rng)), shot: Shot = { v, deg: 90, h: 0, g: WORLDS.earth.g, ball: s.ball, air: s.air, wind: 0 };
        s.run = { id: s.seq, shot }; const f = flight(shot), back = -f.at(f.T).vy, tags = { ball: s.ball, air: s.air };
        const m = (instrument: string, quantity: string, unit: string, trueValue: number, shown: number, step: number, dp: number) => measure({ instrument, quantity, unit, trueValue, displayedValue: fix(roundStep(shown, step), dp), effects: [`Read to ${step} ${unit}`], tags });
        m('muzzle gate', 'launch speed', 'm/s', v, v * (1 + 0.002 * normal(s.rng)), 0.01, 2);
        m('timer', 'time up and back', 's', f.T, f.T + 0.001 * normal(s.rng), 0.001, 3);
        m('camera', 'greatest height', 'm', f.top.y, f.top.y + 0.002 * normal(s.rng), 0.005, 3);
        m('muzzle gate', 'return speed', 'm/s', back, back * (1 + 0.002 * normal(s.rng)), 0.01, 2);
        say('The ball rises, stops for an instant and falls back into the launcher.'); break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
