// Walking in the ChemLab: from the front of the bench round either end to the window side and back, with the
// keyboard on a computer and with the left-hand touch joystick on a phone (E2E_PHONE=1). The learner must
// never stand inside furniture. Also: a bottle taken from the window side is held, with no page errors.
const { chromium } = require('playwright');
const { open, expect, state } = require('./lib/physicslab-ui.cjs');
const phone = !!process.env.E2E_PHONE, tag = phone ? 'phone' : 'desktop';
const SOLID = [[-2.2, 2.2, -0.955, -0.175], [-3.6, -3.18, -1.2, 1.6], [3.1, 3.6, -2, 0.03], [-2.15, 3.1, -2.375, -1.93]];

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const h = await open(b, phone, 'ChemLab'), { p } = h; await p.evaluate(() => localStorage.setItem('learnora-lab-quality', 'low')); // walking, not looks, is under test
  await p.getByRole('button', { name: /Heating curve of water/ }).first().click(); await p.waitForTimeout(300); await p.getByRole('button', { name: 'Enter the laboratory' }).click();
  await p.waitForFunction(() => document.querySelector('.cl-viewport canvas')?.labProbe, null, { timeout: 60000 }); await p.waitForTimeout(1500);
  const canvas = p.locator('.cl-viewport canvas'), spot = () => canvas.evaluate((c) => c.labProbe.spot());
  const cdp = phone ? await h.ctx.newCDPSession(p) : null; let clean = true;
  const inside = (s) => SOLID.some(([a, c, d, e]) => s.x > a && s.x < c && s.z > d && s.z < e);
  /** Keyboard: holds the walking keys that lead towards the point, chosen again on every drawn frame. */
  const keys = (x, z) => canvas.evaluate((c, [x, z, solid]) => new Promise((done) => {
    const held = new Set(), key = (k, on) => { if (on === held.has(k)) return; if (on) held.add(k); else held.delete(k); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k })); }, t0 = performance.now(); let clean = true, rest = false;
    const turn = () => {
      const s = c.labProbe.spot(), dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (solid.some(([a, b, e, f]) => s.x > a && s.x < b && s.z > e && s.z < f)) clean = false;
      const ok = d < 0.14; if (ok || performance.now() - t0 > 60000) { for (const k of 'wasd') key(k, false); done({ ok, clean, s }); return; }
      const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw), side = (dx * cos - dz * sin) / d, along = (dx * sin + dz * cos) / d; rest = d < 0.4 && !rest; // close by: one frame at a time
      key('d', !rest && side > 0.3); key('a', !rest && side < -0.3); key('s', !rest && along > 0.3); key('w', !rest && along < -0.3); requestAnimationFrame(turn);
    }; turn();
  }), [x, z, SOLID]);
  /** Touch: puts a thumb on the left of the view and pushes towards the point, looking again after each frame. */
  const thumb = async (x, z) => {
    const box = await canvas.boundingBox(), jx = box.x + box.width * 0.2, jy = box.y + 70, t0 = Date.now(); let s = await spot(), ok = false, free = true;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jx, y: jy, id: 5 }] });
    while (Date.now() - t0 < 60000) {
      s = await spot(); if (inside(s)) free = false; const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < 0.14) { ok = true; break; }
      const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw), k = Math.min(1, d / 0.8) * 60 / d;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx + (dx * cos - dz * sin) * k, y: jy + (dx * sin + dz * cos) * k, id: 5 }] }); await frame();
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); return { ok, clean: free, s };
  };
  const go = async (x, z) => { const t0 = Date.now(), r = await (phone ? thumb : keys)(x, z); clean = clean && r.clean; console.log(`  to (${x}, ${z}): ${((Date.now() - t0) / 1000).toFixed(1)} s, at (${r.s.x.toFixed(2)}, ${r.s.z.toFixed(2)})`); return r.ok; };
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const shot = async (n) => { if (process.env.SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${process.env.SHOTS}/${tag}-${n}.png` }); } };
  for (const [side, x] of [['left', -2.58], ['right', 2.55]]) {
    expect(`${tag}: walks to the ${side} end of the bench`, await go(x, 0.35)); await shot(`${side}-1`);
    expect(`${tag}: past the ${side} end`, await go(x, -1.35)); await shot(`${side}-2`);
    expect(`${tag}: along the window side`, await go(0, -1.35)); await shot(`${side}-3`);
    if (side === 'left') { const s = await spot(); expect(`${tag}: stands between the bench and the windows`, s.z < -0.955 && Math.abs(s.x) < 1); }
    expect(`${tag}: back round the ${side} end`, (await go(x, -1.35)) && (await go(x, 0.35)) && (await go(-0.3, 0.42)));
  }
  expect(`${tag}: never inside the furniture`, clean);
  const panel = p.locator('.cl-panel'), sel = panel.locator('select').first();
  await sel.selectOption(await sel.locator('option').filter({ hasText: /ice/i }).first().getAttribute('value')); await p.waitForFunction(() => document.querySelector('.cl-viewport canvas').labProbe.settled(), null, { timeout: 60000 });
  await panel.locator('.cl-actions button').filter({ hasText: /Pick up/ }).first().click(); await p.waitForTimeout(800); await shot('held');
  const held = await canvas.evaluate((c) => c.labProbe.held()); expect(`${tag}: the item is held and no skin is inside it (${held && (held.gap * 1000).toFixed(2)} mm)`, !!held && held.gap >= 0);
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.slice(0, 3).join('\n'));
  await b.close(); console.log(state.failed ? `${state.failed} walking checks FAILED` : 'all walking checks passed'); process.exit(state.failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
