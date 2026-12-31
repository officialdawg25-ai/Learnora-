// PhysicsLab engine: projectile motion (PL-12). Model id: ball-launcher.v1 (flight: point-ball.v1)
//
// A spring launcher fires a ball along the bench. A gate at the muzzle shows the launch speed, a pad on the
// bench stops the timer, carbon paper marks the landing point and a camera gives the greatest height.
//  - Five launch settings, about 1.8 to 4.0 m/s; the speed repeats within 0.5 %.
//  - The launcher's angle is within 0.3° of its protractor.
//  - Heights are measured from the landing pad to the ball's centre at the muzzle.
//  - The learner may leave the air out (the ideal model), add a wind, or take the launcher to the Moon or Mars.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';
import { BALLS, WORLDS, flight, type BallId, type Shot, type WorldId } from './flight';

export const PROJECTILE_ENGINE_VERSION = 'physicslab-projectile/0.1.0';
export const SPEEDS = [1.8, 2.4, 3.0, 3.5, 4.0]; export const PROJECTILE_ROWS = 12;
export const MAX_ANGLE = 80; export const MAX_HEIGHT_CM = 30; export const MAX_WIND = 5;

export type JAction =
  | { type: 'angle'; deg: number } | { type: 'speed'; setting: number } | { type: 'height'; cm: number }
  | { type: 'ball'; ball: BallId } | { type: 'air'; on: boolean } | { type: 'wind'; ms: number } | { type: 'world'; world: WorldId } | { type: 'launch' } | RecordAction;
export interface JState extends LBase<JAction> {
  experimentId: 'PL-12'; tilt: number;
  deg: number; setting: number; heightCm: number; ball: BallId; air: boolean; wind: number; world: WorldId;
  /** The last launch. */ run: { id: number; shot: Shot } | null;
}
export function createProjectileLab(seed: number): JState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-12', engineVersion: PROJECTILE_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    tilt: uniform(rng, -0.3, 0.3), deg: 45, setting: 1, heightCm: 0, ball: 'steel', air: true, wind: 0, world: 'earth', run: null };
}
const KEYS = new Set(Array.from({ length: PROJECTILE_ROWS }, (_, i) => ['v', 'q', 't', 'R'].map((k) => `${k}-${i + 1}`)).flat());

export function stepProjectile(prev: JState, action: JAction): { state: JState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason }), say = (text: string) => events.push({ kind: 'observation', text });
    switch (action.type) {
      case 'angle': if (!(action.deg >= 0 && action.deg <= MAX_ANGLE)) { refuse(`Set the launcher between 0° and ${MAX_ANGLE}°.`); break; } s.deg = Math.round(action.deg); say(`You set the launcher to ${s.deg}° above the horizontal.`); break;
      case 'speed': if (!(action.setting >= 1 && action.setting <= SPEEDS.length)) { refuse(`Choose a launch setting from 1 to ${SPEEDS.length}.`); break; } s.setting = Math.round(action.setting); say(`You draw the spring back to setting ${s.setting}.`); break;
      case 'height': if (!(action.cm >= 0 && action.cm <= MAX_HEIGHT_CM)) { refuse(`The launcher can stand 0 to ${MAX_HEIGHT_CM} cm above the landing pad.`); break; } s.heightCm = Math.round(action.cm); say(s.heightCm ? `You raise the launcher: the ball leaves ${s.heightCm} cm above the landing pad.` : 'You lower the launcher: the ball leaves level with the landing pad.'); break;
      case 'ball': if (s.ball === action.ball) { refuse('That ball is already in the launcher.'); break; } s.ball = action.ball; say(`You load the ${BALLS[action.ball].name}.`); break;
      case 'air': if (s.air === action.on) { refuse(`Air resistance is already ${s.air ? 'included' : 'left out'}.`); break; } s.air = action.on; if (!s.air) s.wind = 0; say(action.on ? 'Air resistance is included again.' : 'Ideal model: air resistance is left out. No real launch is free of it.'); break;
      case 'wind': if (!(Math.abs(action.ms) <= MAX_WIND)) { refuse(`Choose a wind from −${MAX_WIND} to ${MAX_WIND} m/s.`); break; } if (!s.air && action.ms) { refuse('There can be no wind in the ideal model without air.'); break; } s.wind = action.ms; say(s.wind ? `A steady ${Math.abs(s.wind)} m/s wind blows ${s.wind > 0 ? 'with' : 'against'} the ball.` : 'The air is still.'); break;
      case 'world': if (s.world === action.world) { refuse(`You are already working with the gravity of ${WORLDS[action.world].name}.`); break; } s.world = action.world; say(`Gravity is now that of ${WORLDS[action.world].name}: ${WORLDS[action.world].g} m/s².`); break;
      case 'launch': {
        const v = SPEEDS[s.setting - 1] * (1 + 0.005 * normal(s.rng));
        const shot: Shot = { v, deg: Math.max(0, s.deg + s.tilt), h: s.heightCm / 100, g: WORLDS[s.world].g, ball: s.ball, air: s.air, wind: s.wind };
        if (shot.h === 0 && s.deg === 0) { refuse('Level with the pad and pointing along it, the ball would only roll. Raise the launcher or its angle.'); break; }
        s.run = { id: s.seq, shot }; const f = flight(shot);
        const tags = { deg: s.deg, heightCm: s.heightCm, ball: s.ball, air: s.air, wind: s.wind, world: s.world };
        const m = (instrument: string, quantity: string, unit: string, trueValue: number, shown: number, step: number, dp: number) => measure({ instrument, quantity, unit, trueValue, displayedValue: fix(roundStep(shown, step), dp), effects: [`Read to ${step} ${unit}`], tags });
        m('muzzle gate', 'launch speed', 'm/s', v, v * (1 + 0.002 * normal(s.rng)), 0.01, 2);
        m('timer', 'time of flight', 's', f.T, f.T + 0.001 * normal(s.rng), 0.001, 3);
        m('metre rule', 'range', 'm', f.range, f.range + 0.001 * normal(s.rng), 0.001, 3);
        m('camera', 'greatest height', 'm', f.top.y, f.top.y + 0.002 * normal(s.rng), 0.005, 3);
        say('The ball leaves the launcher and marks the carbon paper where it lands.'); break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
