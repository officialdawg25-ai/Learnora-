// The apparatus in the ten shared-room PhysicsLab practicals (all but PL-05, which physicslab-stage covers)
// can be chosen, described and looked at closely, by list, keyboard, pointer and touch.
const { chromium } = require('playwright');
const { open, enter, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');

const LABS = [['PL-01', /simple pendulum/], ['PL-02', /Hooke’s law/], ['PL-03', /Ohm’s law/], ['PL-04', /converging lens/], ['PL-06', /kinetic friction/], ['PL-07', /momentum/], ['PL-12', /Projectile motion/], ['PL-13', /Vertical projectile motion/], ['PL-14', /Newton’s first law/], ['PL-15', /Newton’s third law/], ['PL-16', /Collisions: elastic/], ['PL-17', /The Doppler effect/], ['PL-18', /Breadboard circuits/], ['PL-19', /internal resistance of a battery/], ['PL-20', /The oscilloscope/], ['PL-08', /potential to kinetic/], ['PL-09', /Work and power/], ['PL-10', /Snell’s law/], ['PL-11', /series and in parallel/]];

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = process.env.E2E_ONLY?.split(',');
  for (const phone of [false, true]) {
    for (const [id, card] of phone ? LABS.filter(([i]) => ['PL-01', 'PL-07'].includes(i)) : LABS) {
      if (only && !only.includes(id)) continue; const tag = `${phone ? 'phone' : 'desktop'} ${id}`;
      // PL-01 keeps the gliding camera; the others use reduced motion (the camera jumps), which is far quicker in software WebGL.
      const h = await open(b, phone, 'PhysicsLab', id === 'PL-01' ? {} : { reducedMotion: 'reduce' }); await h.p.evaluate(() => { window.__LEARNORA_E2E__ = true; });
      await enter(h, card);
      const view = h.p.locator('.cl-viewport');
      if (!(await view.locator('canvas').count())) { expect(`${tag}: 3D view or honest fallback`, (await h.p.locator('.cl-fallback').count()) > 0); await h.ctx.close(); continue; }
      // Seen looking steeply down, the floor was once drawn over the whole bench: the bench top must show as wood.
      if (id === 'PL-10') { const shot = await h.p.screenshot({ clip: { x: 60, y: 300, width: 30, height: 30 } }); const rb = await h.p.evaluate(async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 30; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 30, 30); const d = g.getImageData(0, 0, 30, 30).data; let v = 0; for (let k = 0; k < d.length; k += 4) v += d[k] - d[k + 2]; return v / 900; }, 'data:image/png;base64,' + shot.toString('base64')); expect(`${tag}: the bench is in the picture`, rb > 30); }
      await h.p.getByRole('button', { name: 'Apparatus list' }).click();
      const items = h.p.locator('.stage-list li button'); const n = await items.count();
      expect(`${tag}: apparatus list offers at least two pieces`, n >= 2);
      await items.first().click();
      const card1 = h.p.locator('.stage-card');
      expect(`${tag}: choosing a piece shows its card with a description`, (await card1.locator('h3').innerText()).length > 3 && (await card1.locator('.stage-sum').innerText()).length > 3);
      await card1.getByRole('button', { name: /Look closely/ }).click(); await h.p.waitForTimeout(1200);
      expect(`${tag}: looking closely keeps the card open and draws`, (await card1.count()) === 1);
      if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/interact-${id}-${phone ? 'phone' : 'desktop'}.png` });
      await h.axe('apparatus card open', tag);
      // Every listed piece can be chosen and looked at without errors.
      for (let k = 0; k < n; k++) {
        await h.p.getByRole('button', { name: 'Apparatus list' }).click(); await items.nth(k).click();
        await h.p.locator('.stage-card').getByRole('button', { name: /Look closely/ }).click(); await h.p.waitForTimeout(150);
      }
      await h.p.locator('.stage-card').getByRole('button', { name: /Back to the bench/ }).click();
      expect(`${tag}: back to the bench closes the card`, (await h.p.locator('.stage-card').count()) === 0);
      // Keyboard: square brackets move through the apparatus, Escape clears.
      await view.focus(); await h.p.keyboard.press(']'); await h.p.waitForTimeout(150);
      expect(`${tag}: keyboard selects apparatus`, (await h.p.locator('.stage-card').count()) === 1);
      await h.p.keyboard.press('ArrowLeft'); await h.p.keyboard.press('+'); await h.p.keyboard.press('0'); await h.p.keyboard.press('Escape');
      expect(`${tag}: Escape clears the selection`, (await h.p.locator('.stage-card').count()) === 0);
      // Pointer or touch: a real click or tap on a visible point of the last piece selects that piece.
      await h.p.locator('.cl-viewport').focus(); await h.p.keyboard.press('0');
      // Wait for the gliding camera to come to rest: a point worked out mid-glide is somewhere else by the time it is tapped.
      await h.p.waitForTimeout(300); await h.p.waitForFunction(() => document.querySelector('.cl-viewport').stage.look3d().resting, null, { timeout: 90000 });
      const target = await h.p.evaluate(() => {
        const host = document.querySelector('.cl-viewport'); const st = host.stage; const canvas = host.querySelector('canvas'); const r = canvas.getBoundingClientRect();
        // Try vertices of each piece until one is in front of the camera, unobstructed and not under the HUD.
        for (const part of [...st.parts].reverse()) {
          const meshes = []; part.parts.forEach((o) => o.traverse((m) => { if (m.isMesh && m.visible) meshes.push(m); }));
          for (const m of meshes) {
            const pos = m.geometry.attributes.position; if (!pos) continue; m.updateWorldMatrix(true, false);
            const index = m.geometry.index; const faces = (index ? index.count : pos.count) / 3;
            const corner = (n) => { const k = index ? index.getX(n) : n; return m.position.clone().set(pos.getX(k), pos.getY(k), pos.getZ(k)); };
            for (let f = 0; f < faces; f++) {
              // The middle of a triangle, not its corner, so the click is safely inside the surface.
              const v = corner(f * 3).add(corner(f * 3 + 1)).add(corner(f * 3 + 2)).divideScalar(3).applyMatrix4(m.matrixWorld).project(st.camera);
              const x = Math.round(r.left + ((v.x + 1) / 2) * r.width), y = Math.round(r.top + ((1 - v.y) / 2) * r.height);
              if (v.z < 1 && document.elementFromPoint(x, y) === canvas && st.pick(x, y)?.id === part.id) return { x, y, name: part.name };
            }
          }
        }
        return null;
      });
      expect(`${tag}: a piece is visible on the bench`, !!target);
      if (target) {
        if (phone) await h.p.touchscreen.tap(target.x, target.y); else await h.p.mouse.click(target.x, target.y);
        await h.p.locator('.stage-card h3').waitFor({ timeout: 10000 }).catch(() => {});
        const got = (await h.p.locator('.stage-card h3').count()) ? await h.p.locator('.stage-card h3').innerText() : '';
        expect(`${tag}: ${phone ? 'a tap' : 'a click'} on the apparatus selects it`, got === target.name); if (got !== target.name) console.log('  wanted', target.name, 'got', got || '(no card)', JSON.stringify(target));
      }
      expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log('  ' + h.errors.slice(0, 3).join(' | '));
      await h.ctx.close();
    }
  }
  await b.close();
  console.log(state.failed ? `${state.failed} PhysicsLab interaction checks FAILED` : 'all PhysicsLab interaction e2e checks passed');
  process.exit(state.failed ? 1 : 0);
})();
