// The bones of a hand and how it takes hold of something. A grip is worked out from the real shape of the
// item: the palm rests against it, each finger closes until it touches, and the thumb comes round the other
// side. No part of the hand may be inside the item.
//
// Hand space, right hand: palm down (−y), fingers towards −z, thumb on the −x side. For a grip the hand is
// turned on its side, so −x is up and the item stands upright in front of the palm.

export type V = [number, number, number];
export interface Bone { a: V; b: V; ra: number; rb: number }
/** Finger bends at the three joints (radians). */
export type Bends = [number, number, number];
export interface Shape { fingers: Bends[]; thumb: { spread: number; under: number; bend: number; /** Turn under at each joint; by default a little, with the bend. */ curl?: number } }

const LEN = [[0.041, 0.024, 0.019], [0.045, 0.028, 0.02], [0.042, 0.026, 0.02], [0.033, 0.02, 0.018]];
const KNUCKLE: V[] = [[-0.027, 0.002, -0.044], [-0.0085, 0.004, -0.049], [0.0098, 0.003, -0.045], [0.027, -0.001, -0.035]];
const RAD = [0.0093, 0.0096, 0.0091, 0.0081];
const FAN = [-0.07, -0.015, 0.04, 0.1];

export function fingerBones(f: number, bends: Bends): Bone[] {
  const out: Bone[] = []; let p = KNUCKLE[f], ang = 0;
  for (let k = 0; k < 3; k++) {
    ang += bends[k]; const L = LEN[f][k], fan = FAN[f] * Math.cos(Math.min(ang, 1.4));
    const q: V = [p[0] + Math.sin(fan) * L, p[1] - Math.sin(ang) * L, p[2] - Math.cos(ang) * Math.cos(fan) * L];
    out.push({ a: p, b: q, ra: RAD[f] * (1 - k * 0.075), rb: RAD[f] * (0.94 - k * 0.09) }); p = q;
  }
  return out;
}
export function thumbBones(t: Shape['thumb']): Bone[] {
  const out: Bone[] = []; let p: V = [-0.021, -0.006, 0.03]; const L = [0.04, 0.033, 0.026], r = [0.0142, 0.0118, 0.0106, 0.0088];
  for (let k = 0; k < 3; k++) {
    // Out from the palm's edge, then under the fingers, turning in at each joint.
    const out2 = t.spread - k * t.bend * 0.45, dn = t.under + k * (t.curl ?? t.bend * 0.3);
    const d: V = [-Math.sin(out2) * Math.cos(dn), -Math.sin(dn), -Math.cos(out2) * Math.cos(dn)];
    const q: V = [p[0] + d[0] * L[k], p[1] + d[1] * L[k], p[2] + d[2] * L[k]]; out.push({ a: p, b: q, ra: r[k], rb: r[k + 1] }); p = q;
  }
  return out;
}

export const coneAt = (b: Bone, x: number, y: number, z: number) => {
  const bx = b.b[0] - b.a[0], by = b.b[1] - b.a[1], bz = b.b[2] - b.a[2], px = x - b.a[0], py = y - b.a[1], pz = z - b.a[2];
  const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (b.ra + (b.rb - b.ra) * h);
};
const blend = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

const palm: Bone[] = KNUCKLE.map((k, i) => ({ a: [k[0] * 0.55 + 0.001, k[1] * 0.4 - 0.001, 0.046], b: [k[0], (k[1] - 0.003), k[2] + 0.004], ra: 0.0135, rb: i === 3 ? 0.0105 : 0.0118 }));
const pads: Bone[] = [{ a: [-0.02, -0.0095, 0.034], b: [-0.027, -0.0095, 0.004], ra: 0.0135, rb: 0.0105 }, { a: [0.021, -0.008, 0.036], b: [0.024, -0.0075, -0.004], ra: 0.0118, rb: 0.0095 }];
/** The palm alone, without fingers, thumb or wrist. */
const palmAt = (x: number, y: number, z: number) => { let d = 1; for (const b of palm) d = blend(d, coneAt(b, x, y, z), 0.014); for (const b of pads) d = blend(d, coneAt(b, x, y, z), 0.012); return d; };

/** The distance field of a whole hand. */
export function field(s: Shape) {
  const fingers = s.fingers.map((b, f) => fingerBones(f, b)), thumb = thumbBones(s.thumb);
  const wrist: Bone[] = [{ a: [-0.0095, -0.001, 0.045], b: [-0.0105, -0.001, 0.12], ra: 0.0172, rb: 0.019 }, { a: [0.0095, -0.001, 0.045], b: [0.0105, -0.001, 0.12], ra: 0.0168, rb: 0.019 }];
  // A ball round each finger and the thumb: far from it, nothing in it needs measuring.
  const ball = (b: Bone[]) => { const c = [0, 1, 2].map((i) => (b[0].a[i] + b[b.length - 1].b[i] + b[1].a[i]) / 3) as V; return { c, r: Math.max(...b.flatMap((q) => [Math.hypot(q.a[0] - c[0], q.a[1] - c[1], q.a[2] - c[2]) + q.ra, Math.hypot(q.b[0] - c[0], q.b[1] - c[1], q.b[2] - c[2]) + q.rb])) + 0.002 }; };
  const balls = fingers.map(ball), tb = ball(thumb), off = (q: { c: V; r: number }, x: number, y: number, z: number) => Math.hypot(x - q.c[0], y - q.c[1], z - q.c[2]) - q.r;
  return (x: number, y: number, z: number) => {
    let d = palmAt(x, y, z);
    if (z > 0.02) for (const b of wrist) d = blend(d, coneAt(b, x, y, z), 0.016);
    let hand = d;
    for (let n = 0; n < 4; n++) {
      const f = fingers[n], o = off(balls[n], x, y, z); if (o > 0.009 + Math.max(0, hand)) continue;
      let e = 1; for (const b of f) e = blend(e, coneAt(b, x, y, z), 0.0035);
      // Knuckles stand slightly proud on the back of each joint.
      for (let k = 1; k < 3; k++) { const j = f[k].a; e = blend(e, Math.hypot(x - j[0], y - j[1] - 0.0012, z - j[2]) - f[k].ra * 1.03, 0.004); }
      hand = Math.min(hand, blend(d, e, 0.0085)); // each finger blends with the palm, not with its neighbour
    }
    if (off(tb, x, y, z) > 0.008 + Math.max(0, hand)) return hand;
    let e = 1; for (const b of thumb) e = blend(e, coneAt(b, x, y, z), 0.006);
    return blend(hand, e, 0.0075);
  };
}


/** The outline of an item at one height: centre and half-widths across (x) and along (z) the item. */
export interface Section { cx: number; cz: number; hx: number; hz: number; round: boolean }
/** Outlines at every `step` metres of height, from the item's base at `from`; null where there is nothing. */
export interface Outline { from: number; step: number; at: (Section | null)[] }
export interface Grasp { key: string; shape: Shape; /** Where the item's grip point is held, in hand space. */ at: V; /** The grip point on the item. */ item: V; /** Signed distance to the item, in hand space. */ solid: (x: number, y: number, z: number) => number; /** Held from both sides. */ two: boolean }

const flat2 = (s: Section, a: number, b: number) => {
  if (s.round) return Math.hypot(a, b) - Math.max(s.hx, s.hz);
  const p = Math.abs(a) - s.hx, q = Math.abs(b) - s.hz; return Math.hypot(Math.max(p, 0), Math.max(q, 0)) + Math.min(Math.max(p, q), 0);
};
/** Distance to an item held with its point `item` at `at`. */
function solidOf(o: Outline, item: V, at: V) {
  return (x: number, y: number, z: number) => {
    const h = item[1] - (x - at[0]); let best = 1;
    const mid = Math.floor((h - o.from) / o.step), n = o.at.length;
    for (let i = Math.max(0, mid - 6); i <= Math.min(n - 1, mid + 6); i++) {
      const s = o.at[i]; if (!s) continue; const lo = o.from + i * o.step, dv = Math.max(lo - h, h - lo - o.step, 0), d = flat2(s, y - at[1] + item[0] - s.cx, z - at[2] + item[2] - s.cz);
      best = Math.min(best, dv > 0 ? Math.hypot(dv, Math.max(d, 0)) : d);
    }
    return best;
  };
}
/** Gap between a bone's skin and the item (negative: inside it). */
const gap = (b: Bone, solid: Grasp['solid']) => {
  let near = 1; for (let k = 0; k <= 6; k++) { const u = k / 6; near = Math.min(near, solid(b.a[0] + (b.b[0] - b.a[0]) * u, b.a[1] + (b.b[1] - b.a[1]) * u, b.a[2] + (b.b[2] - b.a[2]) * u) - (b.ra + (b.rb - b.ra) * u)); } return near;
};
const MOST: Bends = [1.35, 1.75, 1.15];

/** Works out how a hand holds an item with this outline. `at` fixes the height it is held at; `two` asks for both hands. */
export function graspOf(key: string, o: Outline, want: { at?: number; two?: boolean } = {}): Grasp {
  const real = o.at.map((s, i) => ({ s, y: o.from + (i + 0.5) * o.step })).filter((q): q is { s: Section; y: number } => q.s !== null);
  const low = real[0].y - o.step / 2, high = real[real.length - 1].y + o.step / 2, tall = high - low, plate = tall < 0.035;
  // Where to hold it: a little below the middle, or the nearest height that fits inside the hand.
  const wide = (h: number) => Math.max(...real.filter((q) => Math.abs(q.y - h) < 0.038).map((q) => Math.min(q.s.hx, q.s.hz)), 0);
  let h = want.at ?? (low + high) / 2;
  if (!plate && want.at === undefined) { const tries = [0.38, 0.45, 0.3, 0.52, 0.6, 0.68, 0.76].map((k) => low + tall * k); h = tries.find((q) => wide(q) <= 0.046) ?? tries.reduce((a, b) => (wide(b) < wide(a) - 0.002 ? b : a)); }
  const here = real.reduce((a, b) => (Math.abs(b.y - h) < Math.abs(a.y - h) ? b : a)).s, item: V = [here.cx, h, here.cz];
  // A plate lies on the forefinger under the thumb; anything taller stands in the curl of the fingers.
  const up = plate ? -(0.0385 + tall / 2) : 0, z = Math.min(-0.034, 0.03 - here.hz);
  // The palm comes up to the item until it touches.
  const clear = (c: number) => { const solid = solidOf(o, item, [up, -c, z]); for (let x = -0.045; x <= 0.045; x += 0.005) for (let q = -0.06; q <= 0.05; q += 0.005) for (let y = -0.03; y <= 0; y += 0.003) if (palmAt(x, y, q) < 0 && solid(x, y, q) < 0) return false; return true; };
  let a = 0, b = here.hx + 0.08; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (clear(m)) b = m; else a = m; }
  const at: V = [up, -b, z], solid = solidOf(o, item, at);
  const fingers = KNUCKLE.map((_, f) => {
    if (plate) return [0.55 + f * 0.08, 0.7 + f * 0.05, 0.35] as Bends;
    const bends: Bends = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let t = 0.03; t <= MOST[k]; t += 0.03) { const q: Bends = [...bends]; q[k] = t; if (fingerBones(f, q).slice(k).some((bone, i) => gap(bone, solid) < (i ? -0.004 : 0))) break; bends[k] = t; }
    return bends;
  });
  // The thumb: of all the ways it can bend without entering the item or a finger, the one that lies closest.
  const bones = fingers.flatMap((q, f) => fingerBones(f, q)); let best = Infinity, thumb: Shape['thumb'] = { spread: 0.9, under: 0, bend: 0, curl: 0 };
  for (let spread = -0.1; spread <= 1.25; spread += 0.09) for (let under = -0.1; under <= 1.6; under += 0.1) for (const bend of [0, 0.3, 0.7]) for (const curl of [-0.5, -0.25, 0, 0.2]) {
    const t = { spread, under, bend, curl }, tb = thumbBones(t), g1 = gap(tb[1], solid), g2 = gap(tb[2], solid); if (g1 < 0 || g2 < 0 || gap(tb[0], solid) < 0) continue;
    let touch = 1; for (const q of [tb[1], tb[2]]) for (const u of [0.5, 1]) { const p: V = [q.a[0] + (q.b[0] - q.a[0]) * u, q.a[1] + (q.b[1] - q.a[1]) * u, q.a[2] + (q.b[2] - q.a[2]) * u]; for (const n of bones) touch = Math.min(touch, coneAt(n, ...p) - q.rb); }
    if (touch < -0.001) continue;
    const tip = tb[2].b, end = Math.max(0, solid(...tip) - tb[2].rb), score = end * 2 + g1 + g2 + Math.max(0, -0.06 - tip[0]) * 0.7 + Math.abs(bend - 0.3) * 0.002 + Math.abs(spread - 0.5) * 0.004 + Math.abs(curl) * 0.002;
    if (score < best) { best = score; thumb = t; }
  }
  return { key, shape: { fingers, thumb }, at, item, solid, two: want.two ?? here.hx > 0.05 };
}
