// Every practical that runs in the shared laboratory, in catalogue order.

import type { AnyLinearExperiment } from './experiment';
import { PENDULUM } from './pendulumlab';
import { HOOKE } from './hooke';
import { OHM } from './ohm';
import { LENS } from './lens';
import { NEWTON } from './newton';
import { FRICTION } from './friction';
import { MOMENTUM } from './momentum';
import { ENERGY } from './energy';
import { POWER } from './power';
import { REFRACTION } from './refraction';
import { NETWORKS_EXP } from './networks';

import { PROJECTILE } from './projectile';
import { VERTICAL } from './vertical';
import { FIRSTLAW } from './firstlaw';
import { THIRDLAW } from './thirdlaw';
import { COLLISION } from './collision';
import { DOPPLER } from './doppler';
import { CELLS, LAMP } from './boardlab';
import { SCOPE } from './scopelab';
import { CHEMISTRY } from '../practicals/chemistry';
import { APPLIED } from '../practicals/applied';
import { JUNIOR } from '../practicals/junior';

export const LINEAR_LIST: AnyLinearExperiment[] = [PENDULUM, HOOKE, OHM, LENS, NEWTON, FRICTION, MOMENTUM, ENERGY, POWER, REFRACTION, NETWORKS_EXP, PROJECTILE, VERTICAL, FIRSTLAW, THIRDLAW, COLLISION, DOPPLER, LAMP, CELLS, SCOPE, ...CHEMISTRY, ...APPLIED, ...JUNIOR];
export const LINEAR: Record<string, AnyLinearExperiment> = Object.fromEntries(LINEAR_LIST.map((e) => [e.id, e]));
