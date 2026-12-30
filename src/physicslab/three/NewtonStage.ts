// PL-05 Newton's second law on the Science Labs stage: a dynamics car on an aluminium runway, pulled by
// a string over a bench pulley to a mass hanger, timed by two light gates and a data logger.
//
// What is real and what is only shown:
//  - Every reading comes from the engine (engine/newton.ts). The logger shows the engine's displayed
//    value for the latest run, revealed when the car's card has passed the second gate.
//  - The run animation uses the engine's own acceleration for that run (and, after the hanger lands
//    on the floor pad, the engine's residual slope term), so what the learner sees moves as the numbers
//    say. Acceleration is the same anywhere along the runway, so the start position the learner drags
//    the car to (anywhere in the start zone before the first gate) cannot change a reading.
//  - Masses, the raise, and the string are drawn exactly where the engine says they are.
//  - Clicks and drops never change the state here: they ask the lab screen to run one of the
//    experiment's actions, which goes through the engine like any button press.

import * as THREE from 'three';
import { hangerLabelG, residualMs2, RUNWAY_M, type NState } from '../engine/newton';
import type { LMeasurement } from '../engine/common';
import { mesh, rbox, stretch, unitCylinder } from '../../science/stage/geometry';
import { catalogueEntry } from '../../science/stage/objects/catalogue';
import { dataLogger, lightGate, loadCar, massHanger, MASS_H, packing, pulley, runway, slottedMassGeometry, type Car } from '../../science/stage/objects/mechanics';
import { BENCH_Y } from '../../science/stage/room';
import { Stage, type InteractiveStage, type Pickable, type StageAction, type StageObjectInfo } from '../../science/stage/Stage';

const RX0 = -0.02, RZ = -0.34, L = RUNWAY_M;
const FEET = 0.009;                       // runway base + feet: the track surface stands 12 mm above the bench
const SURF = BENCH_Y + 0.006 + FEET - 0.003;
const G1 = 0.3, G2 = 0.8;                 // card positions at the gates (0.50 m apart, as in the engine)
const START_MIN = 0.125, START_MAX = 0.25, CATCH = 1.0;
const PR = 0.025, GROOVE = PR - 0.003;    // pulley radius and string radius in the groove
const PX = 1.25 + 0.035;                  // pulley wheel centre (clamped on the bench end at x = 1.25)
const PY = SURF + 0.022 - GROOVE;         // string leaves the car's eye level and runs to the wheel top
const HX = PX + GROOVE;                   // the hanging string's x
const HOOK_AT_MIN = PY - 0.012;           // hook height when the car's card is at START_MIN
const PAD_TOP = 0.05;                     // foam pad on the floor under the hanger
const HANGER_HOOK = 0.087;                // hook top above the hanger's base
const LAND_S = START_MIN + (HOOK_AT_MIN - HANGER_HOOK - PAD_TOP); // card position when the hanger lands
const CARD_DX = 0.011;                    // card centre ahead of the car's origin
const PUSH_V = 0.45;                      // speed of a hand push (m/s)

interface Run { kind: 'pull' | 'push'; s0: number; a: number; aRes: number; t: number; tLand: number; vLand: number; done: boolean; hold: number; m: LMeasurement }

export class NewtonStage extends Stage implements InteractiveStage {
  private state: NState | null = null; private seen = 0;
  private pivot = new THREE.Group(); private track: THREE.Group;
  private car: Car | null = null; private carRoot = new THREE.Group();
  private hanger: THREE.Group; private spares = new THREE.Group(); private pulleyWheel: THREE.Object3D;
  private discs: THREE.Mesh[] = []; private ghost: THREE.Mesh;
  private stringSegs: THREE.Mesh[] = []; private stringGroup = new THREE.Group();
  private logger: ReturnType<typeof dataLogger>; private gates: ReturnType<typeof lightGate>[] = [];
  private pack: ReturnType<typeof packing>; private cables: THREE.Mesh[] = [];
  private s = START_MIN + 0.03; private startS = START_MIN + 0.03; private wheelTurn = 0; private pulleyTurn = 0;
  private run: Run | null = null; private paused = false; private returning: { from: number; t: number } | null = null;
  private massDrag: { from: 'trolley' | 'hanger' | 'bench'; plane: THREE.Plane } | null = null;

  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, {
      bench: { x0: -1.45, x1: 1.25 },
      board: ['Newton’s second law', 'F = m a', 'a = F / M', 'M = 1 / gradient'],
      view: (portrait) => portrait
        ? { target: new THREE.Vector3(0.66, 0.86, -0.32), dist: 2.05, az: 0.5, el: 0.48 }
        : { target: new THREE.Vector3(0.74, 0.8, -0.32), dist: 2.4, az: 0.44, el: 0.4 },
      limits: { minDist: 0.16, maxDist: 3.6, minEl: 0.04, maxEl: 1.25, minAz: -1.4, maxAz: 1.4 },
    });
    const lib = this.lib, d = this.profile.detail;

    // Runway on a pivot at its pulley end, so packing under the far end tilts it.
    this.pivot.position.set(RX0 + L, SURF, RZ); this.scene.add(this.pivot);
    this.track = runway(lib, L, d); this.track.position.x = -L; this.pivot.add(this.track);
    this.groundShadow(RX0 + L / 2, RZ, L + 0.06, 0.2, BENCH_Y, 0.45);
    this.pack = packing(lib); this.pack.group.position.set(RX0 + 0.03, BENCH_Y, RZ); this.scene.add(this.pack.group);

    // Light gates (children of the track so they tilt with it), card beam height above the surface.
    for (const at of [G1, G2]) { const lg = lightGate(lib, 0.106); lg.group.position.set(at, 0, 0); this.track.add(lg.group); this.gates.push(lg); }

    // Pulley clamped to the bench end; foam pad on the floor below.
    const pu = pulley(lib, PR, PY - BENCH_Y, d); pu.group.position.set(PX, PY, RZ); this.scene.add(pu.group); this.pulleyWheel = pu.wheel;
    this.scene.add(mesh(rbox(0.26, 0.05, 0.26, 0.012, 2), lib.get('foam'), [HX, 0.025, RZ]));
    this.groundShadow(HX, RZ, 0.4, 0.4, 0, 0.5);

    // Hanger, string and masses.
    this.hanger = massHanger(lib, d); this.scene.add(this.hanger);
    const sm = lib.get('string'); this.scene.add(this.stringGroup);
    for (let i = 0; i < 3; i++) { const seg = mesh(unitCylinder(6), sm, undefined, { cast: true, receive: false }); this.stringGroup.add(seg); this.stringSegs.push(seg); }
    const arc = mesh(new THREE.TorusGeometry(GROOVE, 0.0007, 4, 24, Math.PI / 2), sm, [PX, PY, RZ], { receive: false }); this.stringGroup.add(arc);
    const geo = slottedMassGeometry(d); const brass = lib.get('brass');
    const grabGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.012, 12); const grabMat = lib.own(new THREE.MeshBasicMaterial({ visible: false }));
    for (let i = 0; i < 15; i++) { const disc = mesh(geo, lib.own(brass.clone())); disc.userData.disc = i; disc.rotation.y = (i * 2.399) % (Math.PI * 2);
      // A 25 mm disc is a small target for a finger: an invisible, slightly larger grab area goes with it.
      const grab = new THREE.Mesh(grabGeo, grabMat); grab.userData.disc = i; grab.position.y = 0.0026; disc.add(grab);
      this.discs.push(disc); }
    this.ghost = mesh(geo, lib.own(new THREE.MeshStandardMaterial({ color: 0xc9a352, metalness: 1, roughness: 0.32, transparent: true, opacity: 0.7 }))); this.ghost.visible = false; this.scene.add(this.ghost);
    // Spare masses wait on the bench by the pulley end, where the hanger is loaded.
    this.spares.position.set(0.98, BENCH_Y, -0.1); this.scene.add(this.spares); this.groundShadow(1.01, -0.1, 0.14, 0.08, BENCH_Y, 0.4);

    // Data logger in front of the runway, turned towards the learner, with cables to both gates.
    this.logger = dataLogger(lib); this.logger.group.position.set(0.56, BENCH_Y, -0.1); this.logger.group.rotation.y = -0.18; this.scene.add(this.logger.group);
    this.groundShadow(0.56, -0.1, 0.28, 0.2, BENCH_Y, 0.55);
    this.writeLogger();

    // A lab notebook and pencil at the learner's place (scale and context).
    const nb = new THREE.Group(); nb.position.set(-0.55, BENCH_Y, -0.12); nb.rotation.y = 0.12; this.scene.add(nb);
    nb.add(mesh(rbox(0.21, 0.008, 0.297, 0.002, 1), lib.get('plasticBlue'), [0, 0.004, 0]));
    nb.add(mesh(rbox(0.2, 0.004, 0.287, 0.001, 1), lib.get('paper'), [0.004, 0.009, 0]));
    const pen = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.17, 6), lib.get('plasticWhite'), [0.14, 0.0035, 0.02]); pen.rotation.set(Math.PI / 2, 0, 0.5); nb.add(pen);
    this.groundShadow(-0.55, -0.12, 0.3, 0.36, BENCH_Y, 0.4);

    this.registerAll(pu.group);
    this.scene.add(this.carRoot);
    void loadCar(lib).then((car) => { if (!this.disposed2) this.attachCar(car); });
    this.start();
  }
  private disposed2 = false;

  private attachCar(car: Car) {
    this.car = car; this.carRoot.add(car.group);
    const shadow = this.groundShadow(0, 0, 0.26, 0.13, 0, 0.6); shadow.removeFromParent(); shadow.position.set(0, 0.0006, 0); car.group.add(shadow);
    this.register(this.carPick(car));
    if (this.state) this.update(); this.wake();
  }

  // --- Pickables -----------------------------------------------------------------------------------
  private act(id: string, label: string, primary = false): StageAction { return { id, label, primary }; }
  private info(id: string, summary: string, actions: StageAction[], gesture?: string): StageObjectInfo {
    const e = catalogueEntry(id.replace(/-\d$/, '')); return { id, name: e?.name ?? id, category: e?.category ?? 'apparatus', summary, purpose: e?.purpose ?? '', actions, gesture };
  }
  private runActions(): StageAction[] { const s = this.state; if (!s) return []; return [s.hooked ? this.act('release', 'Release the car', true) : this.act('push', 'Give it a push', true)]; }
  private hookAction(): StageAction[] { const s = this.state; if (!s) return []; return [s.hooked ? this.act('unhook', 'Unhook the string') : this.act('hook', 'Hook the string on')]; }
  private count(w: 'trolley' | 'hanger' | 'bench') { return this.state?.where.filter((x) => x === w).length ?? 0; }

  private grab = { y: SURF, dx: 0 };
  private carPick(car: Car): Pickable {
    return { id: 'dynamics-car', root: this.carRoot, info: () => this.carInfo(car), enabled: () => !this.run, drag: this.carDrag(),
      focus: () => ({ target: this.carRoot.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.05, 0)), dist: 0.44 }) };
  }
  private carInfo(_car: Car) {
    return this.info('dynamics-car', `${this.count('trolley')} × 20 g masses in the load bed · string ${this.state?.hooked ? 'hooked to the front eye' : 'unhooked'}`,
      [...this.runActions(), ...this.hookAction(), ...(this.count('trolley') ? [this.act('to-hanger', 'Move a mass to the hanger')] : []), ...(this.count('hanger') ? [this.act('to-trolley', 'Take a mass back from the hanger')] : [])],
      'Drag the car to set where it starts; drag a mass from its bed to the hanger');
  }
  private carDrag(): NonNullable<Pickable['drag']> {
    return {
      hint: 'Drag along the track to set the start · drag a mass onto the hanger',
      begin: (hit) => {
        if (this.run || this.returning) return false;
        if (hit.object.userData.disc !== undefined) return this.beginMassDrag('trolley', hit);
        // Slide in the horizontal plane through the grab point, keeping where the car was held.
        this.massDrag = null; this.grab = { y: hit.point.y, dx: hit.point.x - (RX0 + this.s - CARD_DX) }; return true;
      },
      move: (ray) => {
        if (this.massDrag) { this.moveGhost(ray); return; }
        const p = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.grab.y), new THREE.Vector3()); if (!p) return;
        const s = THREE.MathUtils.clamp(p.x - this.grab.dx - RX0 + CARD_DX, START_MIN, START_MAX); this.startS = s; this.s = s; this.place();
      },
      end: () => { if (this.massDrag) this.endMassDrag(); },
    };
  }

  private registerAll(pulleyGroup: THREE.Group) {
    this.register({ id: 'hanger', root: this.hanger,
      info: () => this.info('hanger', `${this.state ? hangerLabelG(this.state) : 20} g in total, hanger included · pulling force about ${this.state ? ((hangerLabelG(this.state) / 1000) * 9.81).toFixed(3) : '0.196'} N (F = mg)`,
        [...(this.count('hanger') ? [this.act('to-trolley', 'Move a mass back to the car'), this.act('unbench', 'Put a mass on the bench')] : []), ...(this.count('trolley') ? [this.act('to-hanger', 'Add a mass from the car')] : []), ...(this.count('bench') ? [this.act('bench', 'Add a spare mass from the bench')] : [])],
        'Drag a mass from the hanger to the car or the bench'),
      focus: () => ({ target: this.hanger.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0)), dist: 0.42 }), enabled: () => !this.run,
      drag: { hint: 'Drag a mass to the car or the bench', begin: (hit) => (!this.run && hit.object.userData.disc !== undefined ? this.beginMassDrag('hanger', hit) : false), move: (r) => this.moveGhost(r), end: () => this.endMassDrag() } });
    this.register({ id: 'slotted-mass', root: this.spares,
      info: () => this.info('slotted-mass', `${this.count('bench')} spare 20 g masses on the bench (not part of the moving system)`, this.count('bench') ? [this.act('bench', 'Add one to the hanger')] : [], 'Drag a spare mass onto the hanger'),
      focus: () => ({ target: this.spares.getWorldPosition(new THREE.Vector3()), dist: 0.3 }), enabled: () => !this.run,
      drag: { hint: 'Drag a spare mass onto the hanger', begin: (hit) => (!this.run && hit.object.userData.disc !== undefined ? this.beginMassDrag('bench', hit) : false), move: (r) => this.moveGhost(r), end: () => this.endMassDrag() } });
    this.register({ id: 'runway', root: this.track, stored: () => { const c = this.track.clone(); for (const k of this.gates.map((g) => c.children[this.track.children.indexOf(g.group)])) k.removeFromParent(); return c; },
      info: () => this.info('runway', `Far end raised ${Math.round(this.state?.raiseMm ?? 0)} mm on packing · 1.20 m long`, [this.act('raise', 'Set the raise…'), ...this.runActions()]),
      focus: () => ({ target: new THREE.Vector3(RX0 + L / 2, SURF, RZ), dist: 1.25 }) });
    this.register({ id: 'packing', root: this.pack.group,
      info: () => this.info('packing', `${Math.round(this.state?.raiseMm ?? 0)} mm: ${Math.floor((this.state?.raiseMm ?? 0) / 10 + 1e-6)} × 10 mm blocks and card shims`, [this.act('raise', 'Set the raise…')]),
      focus: () => ({ target: new THREE.Vector3(RX0 + 0.03, BENCH_Y + 0.02, RZ), dist: 0.32 }) });
    this.register({ id: 'pulley', root: pulleyGroup,
      info: () => this.info('pulley', 'Turns freely on a brass bush; the bearing adds a small friction and the wheel a little rotating mass', this.hookAction()),
      focus: () => ({ target: new THREE.Vector3(PX, PY - 0.02, RZ), dist: 0.3 }) });
    this.register({ id: 'string', root: this.stringGroup, stored: null,
      info: () => this.info('string', this.state?.hooked ? 'Hooked to the car’s front eye: the hanger pulls the car' : 'Unhooked: only the slope and friction act on the car', this.hookAction()),
      focus: () => ({ target: new THREE.Vector3(PX - 0.15, PY, RZ), dist: 0.5 }) });
    this.gates.forEach((g, i) => this.register({ id: `light-gate-${i + 1}`, root: g.group,
      info: () => { const e = this.info('light-gate', `Gate ${i + 1} of 2 · ${i ? 'second' : 'first'} timing point · the gates are 0.50 m apart · beam ${this.beamBlocked(i) ? 'blocked' : 'clear'}`, []); return { ...e, id: `light-gate-${i + 1}`, name: `Light gate ${i + 1}` }; },
      focus: () => ({ target: g.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0)), dist: 0.42 }) }));
    this.register({ id: 'data-logger', root: this.logger.group,
      info: () => { const m = this.lastReading(); return this.info('data-logger', m && !this.cardPassedSecondGate() ? 'Timing the run: the reading appears when the card has passed gate 2' : m ? `Last run: a = ${m.displayedValue.toFixed(3)} m/s²${m.quantity.includes('pushed') ? ' (pushed, string unhooked)' : ''}` : 'No run yet', this.runActions()); },
      focus: () => ({ target: this.logger.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.05, 0.02)), dist: 0.36 }) });
  }

  // --- Mass drag and drop: a gesture asks for one of the experiment's actions --------------------
  private beginMassDrag(from: 'trolley' | 'hanger' | 'bench', hit: THREE.Intersection) {
    const n = this.camera.getWorldDirection(new THREE.Vector3()).negate();
    this.massDrag = { from, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, hit.point) };
    this.ghost.position.copy(hit.point); this.ghost.visible = true; (hit.object as THREE.Mesh).visible = false; this.ghost.userData.hidden = hit.object;
    return true;
  }
  private moveGhost(ray: THREE.Ray) { if (!this.massDrag) return; const p = ray.intersectPlane(this.massDrag.plane, new THREE.Vector3()); if (p) this.ghost.position.copy(p); }
  private endMassDrag() {
    const d = this.massDrag; this.massDrag = null; if (!d) return;
    this.ghost.visible = false; const hid = this.ghost.userData.hidden as THREE.Object3D | undefined; if (hid) hid.visible = true;
    const to = this.dropTarget(this.ghost.position);
    const route: Record<string, string | undefined> = { 'trolley>hanger': 'to-hanger', 'hanger>trolley': 'to-trolley', 'hanger>bench': 'unbench', 'bench>hanger': 'bench' };
    if (!to || to === d.from) return;
    const id = route[`${d.from}>${to}`];
    if (id) this.ui?.act(id); else this.ui?.say(d.from === 'bench' ? 'Spare masses go onto the hanger, not the car: the car keeps its own ten so the total mass stays the same.' : 'Masses from the car go to the hanger, so the total mass being accelerated stays the same.');
  }
  /** Nearest drop zone on screen to where the mass was let go (within about a tenth of the view). */
  private dropTarget(p: THREE.Vector3): 'trolley' | 'hanger' | 'bench' | null {
    const scr = (v: THREE.Vector3) => v.clone().project(this.camera);
    const at = scr(p);
    const zones: [ 'trolley' | 'hanger' | 'bench', THREE.Vector3][] = [
      ['trolley', this.carRoot.localToWorld(new THREE.Vector3(-0.05, 0.05, 0))],
      ['hanger', this.hanger.localToWorld(new THREE.Vector3(0, 0.03, 0))],
      ['bench', this.spares.localToWorld(new THREE.Vector3(0.05, 0.01, 0))],
    ];
    let best: 'trolley' | 'hanger' | 'bench' | null = null, bd = 0.22;
    for (const [k, v] of zones) { const s = scr(v); const dd = Math.hypot(s.x - at.x, (s.y - at.y) / Math.max(0.6, this.camera.aspect)); if (dd < bd) { bd = dd; best = k; } }
    return best;
  }

  /** Screen points of the drop zones and a draggable mass (used by the browser tests). */
  testPoints() {
    const top = (w: 'trolley' | 'hanger' | 'bench') => { const i = this.state ? this.state.where.lastIndexOf(w) : -1; return i < 0 ? null : this.screenOf(this.discs[i].localToWorld(new THREE.Vector3(-0.007, 0.0049, 0))); };
    return { carMass: top('trolley'), hangerMass: top('hanger'), benchMass: top('bench'), hanger: this.screenOf(this.hanger.localToWorld(new THREE.Vector3(0, 0.03, 0))), car: this.screenOf(this.carRoot.localToWorld(new THREE.Vector3(0.06, 0.03, 0))), ahead: this.screenOf(this.carRoot.localToWorld(new THREE.Vector3(0.36, 0.03, 0))), s: this.s };
  }

  // --- Engine state → picture -------------------------------------------------------------------
  setState(s: NState) {
    const first = this.state === null; this.state = s;
    if (!first && s.measurements.length > this.seen) this.beginRun(s.measurements[s.measurements.length - 1]);
    this.seen = s.measurements.length; this.update(); this.refreshSelection(); this.wake();
  }
  private lastReading() { return [...(this.state?.measurements ?? [])].reverse().find((m) => m.instrument === 'data logger'); }
  private beginRun(m: LMeasurement) {
    const s = this.state!; const push = m.quantity.includes('pushed');
    this.returning = null; this.paused = false;
    if (this.reducedMotion) { this.run = null; this.ui?.run('idle'); this.writeLogger(); return; }
    const a = push ? m.trueValue : Math.max(0.01, m.trueValue);
    const tLand = push ? Infinity : Math.sqrt((2 * Math.max(0, LAND_S - this.startS)) / a);
    this.run = { kind: push ? 'push' : 'pull', s0: this.startS, a, aRes: residualMs2(s), t: 0, tLand, vLand: push ? 0 : a * tLand, done: false, hold: 0, m };
    this.s = this.startS; this.ui?.run('running');
  }
  private runS(r: Run): { s: number; stopped: boolean } {
    if (r.kind === 'push') { const v = PUSH_V + r.aRes * r.t; if (v <= 0) { const tStop = -PUSH_V / r.aRes; return { s: r.s0 + PUSH_V * tStop + 0.5 * r.aRes * tStop * tStop, stopped: true }; } return { s: r.s0 + PUSH_V * r.t + 0.5 * r.aRes * r.t * r.t, stopped: false }; }
    if (r.t <= r.tLand) return { s: r.s0 + 0.5 * r.a * r.t * r.t, stopped: false };
    const tt = r.t - r.tLand; const v = r.vLand + r.aRes * tt;
    if (v <= 0) { const ts = -r.vLand / r.aRes; return { s: LAND_S + r.vLand * ts + 0.5 * r.aRes * ts * ts, stopped: true }; }
    return { s: LAND_S + r.vLand * tt + 0.5 * r.aRes * tt * tt, stopped: false };
  }
  /** Card position reached in the latest run, or null when no run is showing (the reading is then final). */
  private cardPassedSecondGate() { return !this.run || this.s >= G2 + 0.05 || this.run.done; }
  private beamBlocked(i: number) { return Math.abs(this.s - [G1, G2][i]) < 0.05; }

  private writeLogger() {
    const m = this.lastReading(); const st = this.state;
    const sub = !m ? 'ready' : m.quantity.includes('pushed') ? 'pushed, no string' : `hanger ${st ? hangerLabelG(st) : 20} g`;
    const show = m && this.cardPassedSecondGate();
    if (show && m !== this.revealedM) { this.revealedM = m; this.ui?.revealed?.(); }
    this.logger.write('ACCELERATION   a  (m/s²)', show ? m!.displayedValue.toFixed(3) : m ? 'timing…' : '- - -', show ? sub : this.run ? 'measuring' : sub);
  }

  private update() {
    const s = this.state!; const th = Math.asin(s.raiseMm / 1000 / L);
    this.pivot.rotation.z = -th;
    // Packing shows the nominal raise; its top meets the runway foot.
    this.pack.set(s.raiseMm);
    this.placeDiscs(); this.place(); this.writeLogger(); this.layCables();
  }
  /** Sensor cables from the logger's back to the front post of each gate, lying on the bench. */
  private layCables() {
    for (const c of this.cables) { c.geometry.dispose(); c.removeFromParent(); }
    this.cables = [];
    const back = this.logger.group.localToWorld(new THREE.Vector3(0, 0.02, -0.085));
    this.gates.forEach((g, i) => {
      const plug = g.group.localToWorld(new THREE.Vector3(0, 0.03, 0.09 + 0.012));
      const pts = [back, back.clone().add(new THREE.Vector3(-0.02 + i * 0.04, -0.018, -0.03)), new THREE.Vector3(plug.x + (i ? -0.04 : 0.05), BENCH_Y + 0.004, plug.z + 0.05), new THREE.Vector3(plug.x, BENCH_Y + 0.004, plug.z + 0.02), plug];
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.round(40 * this.profile.detail), 0.0025, 6, false);
      const m = mesh(tube, this.lib.get('plasticDark'), undefined, { receive: false }); this.scene.add(m); this.cables.push(m);
    });
  }
  private placeDiscs() {
    const s = this.state!; let car = 0, hang = 0, bench = 0;
    s.where.forEach((w, i) => {
      const d = this.discs[i];
      if (w === 'trolley' && this.car) { const peg = this.car.pegs[car % 2]; this.car.group.add(d); d.position.set(peg.x, peg.y + Math.floor(car / 2) * MASS_H, 0); car++; }
      else if (w === 'trolley') { this.carRoot.add(d); d.position.set(-0.05 + (car % 2) * 0.046, 0.031 + Math.floor(car / 2) * MASS_H, 0); car++; }
      else if (w === 'hanger') { this.hanger.add(d); d.position.set(0, 0.0052 + hang * MASS_H, 0); hang++; }
      else { this.spares.add(d); d.position.set((bench % 3) * 0.03, Math.floor(bench / 3) * MASS_H, (bench % 3 === 1 ? 0.012 : 0)); bench++; }
    });
  }
  /** Puts the car, hanger and string where the car's card position `s` puts them. */
  private place() {
    const s = this.state; if (!s) return;
    const carS = this.s - CARD_DX;
    // The car sits on the tilted track: position it in track coordinates.
    const tw = this.track.localToWorld(new THREE.Vector3(carS, 0, 0)); this.carRoot.position.copy(tw); this.carRoot.rotation.z = this.pivot.rotation.z;
    if (this.car) for (const w of this.car.wheels) w.rotation.z = -this.wheelTurn;
    this.pulleyWheel.rotation.z = -this.pulleyTurn;
    // Hanger: on the string while hooked, resting on the pad when unhooked or landed.
    const hookY = s.hooked ? Math.max(PAD_TOP + HANGER_HOOK, HOOK_AT_MIN - (this.s - START_MIN)) : PAD_TOP + HANGER_HOOK;
    this.hanger.position.set(HX, hookY - HANGER_HOOK, RZ);
    // String: car eye → top of the wheel (straight), round the groove, down to the hook.
    const r = 0.0007;
    const top = new THREE.Vector3(PX, PY + GROOVE, RZ), side = new THREE.Vector3(HX, PY, RZ), hook = new THREE.Vector3(HX, hookY - 0.002, RZ);
    const eye = this.car ? this.carRoot.localToWorld(this.car.eye.clone()) : this.carRoot.localToWorld(new THREE.Vector3(0.11, 0.022, 0));
    const free = new THREE.Vector3(RX0 + L - 0.06, SURF + 0.001, RZ + 0.03);
    stretch(this.stringSegs[0], s.hooked ? eye : free, top, r);
    stretch(this.stringSegs[1], side, hook, r);
    // While hooked the string is taut; after the hanger lands it goes slack: show a sag on the long run.
    const slack = s.hooked && hookY <= PAD_TOP + HANGER_HOOK + 1e-4 && this.s > LAND_S;
    this.stringSegs[2].visible = slack;
    if (slack) { const mid = (s.hooked ? eye : free).clone().lerp(top, 0.5); mid.y -= Math.min(0.02, (this.s - LAND_S) * 0.2); stretch(this.stringSegs[0], s.hooked ? eye : free, mid, r); stretch(this.stringSegs[2], mid, top, r); }
    for (let i = 0; i < 2; i++) (this.gates[i].led.material as THREE.Material) = this.lib.get(this.beamBlocked(i) && (this.run || this.returning) ? 'ledOn' : 'ledOff');
  }

  // --- Run control ------------------------------------------------------------------------------
  private revealedM: LMeasurement | undefined;
  holdsReadings() { return !this.reducedMotion; }
  pause() { if (this.run && !this.run.done) { this.paused = true; this.ui?.run('paused'); } }
  resume() { if (this.run && this.paused) { this.paused = false; this.ui?.run('running'); this.wake(); } }
  resetRun() {
    if (this.run) { this.run = null; this.paused = false; this.ui?.run('idle'); }
    this.returning = { from: this.s, t: 0 }; this.writeLogger(); this.wake();
  }

  protected animate(_now: number, dt: number) {
    let moving = false;
    if (this.run && !this.paused) {
      const r = this.run; const before = this.s;
      if (!r.done) {
        r.t += dt; const { s, stopped } = this.runS(r);
        this.s = Math.min(CATCH, s);
        if (this.s >= CATCH || stopped || r.t > 12) { r.done = true; this.writeLogger(); this.refreshSelection(); }
      } else if ((r.hold += dt) > 1.4) { this.run = null; this.returning = { from: this.s, t: 0 }; this.ui?.run('idle'); }
      const ds = this.s - before; this.wheelTurn += ds / 0.0182; if (this.state?.hooked && this.s <= LAND_S + 1e-6) this.pulleyTurn += ds / GROOVE;
      if (before < G2 + 0.05 && this.s >= G2 + 0.05) { this.writeLogger(); this.refreshSelection(); }
      moving = true;
    } else if (this.returning) {
      const rt = this.returning; rt.t += dt; const k = Math.min(1, rt.t / 0.9); const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const before = this.s; this.s = rt.from + (this.startS - rt.from) * e; const ds = this.s - before;
      this.wheelTurn += ds / 0.0182; if (this.state?.hooked) { if (this.s < LAND_S) this.pulleyTurn += ds / GROOVE; }
      if (k >= 1) { this.returning = null; this.writeLogger(); }
      moving = true;
    }
    if (moving) this.place();
    return moving || this.paused;
  }

  dispose() { this.disposed2 = true; super.dispose(); }
}
