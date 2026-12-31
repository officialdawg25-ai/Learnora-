// Walking in PhysicsLab: from the bench view all the way round the bench and back, with W A S D on a computer
// and with the on-screen pad on a phone (E2E_PHONE=1), in both kinds of scene (the trolley runway and the
// shared bench room). The learner must never stand inside furniture; apparatus far off cannot be worked by
// hand; and "Back to the bench" brings back the usual view.
const { chromium } = require('playwright');
const { open, enter, expect, state } = require('./lib/physicslab-ui.cjs');
const phone = !!process.env.E2E_PHONE, kind = phone ? 'phone' : 'desktop';
const LABS = [
  { tag: 'Ohm', card: /Ohm’s law/, bench: [-1.9, 1.9], knob: true },
  { tag: 'Newton', card: /Newton’s second law/, bench: [-1.45, 1.25], over: [1.25, 1.33, -0.4, -0.28] },
];

async function lab(b, L) {
  const tag = `${kind} ${L.tag}`, h = await open(b, phone, 'PhysicsLab', { reducedMotion: 'reduce' }), { p } = h;
  await p.evaluate(() => { window.__LEARNORA_E2E__ = true; localStorage.setItem('learnora-lab-quality', 'low'); }); // walking, not looks, is under test
  await enter(h, L.card); await p.waitForFunction(() => document.querySelector('.cl-viewport')?.stage, null, { timeout: 60000 }); await p.waitForTimeout(800);
  const view = p.locator('.cl-viewport'), spot = () => view.evaluate((v) => v.stage.spot()), eye = () => view.evaluate((v) => v.stage.camera.position.toArray());
  const solid = [[L.bench[0], L.bench[1], -0.78, 0], [3.18, 3.6, -1.96, 0.11], [-2.15, 2.45, -2.2, -1.57], ...(L.over ? [L.over] : [])]; let clean = true;
  const home = await eye(); expect(`${tag}: opens at the bench view`, !(await spot()).on && (await p.locator('.stage-back').count()) === 0);
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const cdp = phone ? await h.ctx.newCDPSession(p) : null, pad = await p.locator('.stage-pad').boundingBox(), px = pad.x + pad.width / 2, py = pad.y + pad.height / 2;

  // Stepping away with one real key press, or one real push of the pad.
  if (phone) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: px, y: py - 30, id: 3 }] }); await p.waitForTimeout(250); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await p.keyboard.down('s'); await p.waitForTimeout(250); await p.keyboard.up('s'); }
  await frame(); const s1 = await spot(); await p.waitForTimeout(500); const s2 = await spot();
  expect(`${tag}: steps away from the bench view, and stops when let go`, s1.on && Math.hypot(s1.x - s2.x, s1.z - s2.z) < 0.25 && (await p.locator('.stage-back').isVisible()));

  const keys = (x, z) => view.evaluate((v, [x, z, solid]) => new Promise((done) => {
    const held = new Set(), key = (k, on) => { if (on === held.has(k)) return; if (on) held.add(k); else held.delete(k); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k, bubbles: true })); }, t0 = performance.now(); let clean = true, rest = false;
    const turn = () => {
      const s = v.stage.spot(), dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (solid.some(([a, b, e, f]) => s.x > a && s.x < b && s.z > e && s.z < f)) clean = false;
      const ok = d < 0.14; if (ok || performance.now() - t0 > 60000) { for (const k of 'wasd') key(k, false); done({ ok, clean, s }); return; }
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw), side = (dx * c - dz * n) / d, along = (dx * n + dz * c) / d; rest = d < 0.4 && !rest;
      key('d', !rest && side > 0.3); key('a', !rest && side < -0.3); key('s', !rest && along > 0.3); key('w', !rest && along < -0.3); requestAnimationFrame(turn);
    }; turn();
  }), [x, z, solid]);
  const thumb = async (x, z) => {
    const t0 = Date.now(); let s = await spot(), ok = false, free = true; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: px, y: py, id: 5 }] });
    while (Date.now() - t0 < 60000) {
      s = await spot(); if (solid.some(([a, b, e, f]) => s.x > a && s.x < b && s.z > e && s.z < f)) free = false; const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < 0.14) { ok = true; break; }
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw), k = Math.min(1, Math.max(0.25, d / 0.7)) * 34 / d;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: px + (dx * c - dz * n) * k, y: py + (dx * n + dz * c) * k, id: 5 }] }); await frame();
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); return { ok, clean: free, s };
  };
  const go = async (x, z) => { const t0 = Date.now(), r = await (phone ? thumb : keys)(x, z); clean = clean && r.clean; console.log(`  to (${x}, ${z}): ${((Date.now() - t0) / 1000).toFixed(1)} s, at (${r.s.x.toFixed(2)}, ${r.s.z.toFixed(2)})`); return r.ok; };
  const left = L.bench[0] - 0.5, right = L.bench[1] + 0.45;
  expect(`${tag}: round the left end to the window side`, (await go(left, 0.4)) && (await go(left, -1.17)) && (await go(0, -1.17)));
  const w = await spot(); expect(`${tag}: stands between the bench and the windows`, w.z < -0.78 && w.z > -1.57);
  expect(`${tag}: on round the right end and back to the front`, (await go(right, -1.17)) && (await go(right, 0.4)) && (await go(0, 0.6)));
  expect(`${tag}: never inside the furniture`, clean);

  if (L.knob) { // the supply's knob, seen from the far end of the room
    await view.evaluate((v) => { const s = v.stage; s.walker.at = { x: 0, z: 2.8 }; s.walker.yaw = 0; s.walker.pitch = -0.2; s.wake(600); }); await frame(); await p.waitForTimeout(300);
    const k = await view.evaluate((v) => v.stage.controlPoint('volts'));
    if (k) { if (phone) await p.touchscreen.tap(k.x, k.y); else await p.mouse.click(k.x, k.y); await p.waitForTimeout(300); }
    expect(`${tag}: a knob out of reach asks the learner to walk closer`, !!k && /Walk closer/.test(await h.toasts()));
  }
  const back = p.locator('.stage-back'); if (await p.locator('.stage-card').count()) await p.locator('.stage-x').click();
  await back.click(); await p.waitForTimeout(700); const e2 = await eye();
  expect(`${tag}: "Back to the bench" brings back the usual view`, !(await spot()).on && Math.hypot(...home.map((q, i) => q - e2[i])) < 0.01 && (await back.count()) === 0);
  await h.axe('bench with the walking pad', tag);
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.slice(0, 3).join('\n'));
  await h.ctx.close();
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const L of LABS) await lab(b, L);
  await b.close(); console.log(state.failed ? `${state.failed} walking checks FAILED` : 'all walking checks passed'); process.exit(state.failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
