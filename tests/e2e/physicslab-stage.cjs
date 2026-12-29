// PL-05 on the Science Labs stage, through the real UI with Supabase mocked: selecting apparatus,
// object actions, drag and drop of masses, dragging the car in its start zone, a timed run with
// pause and resume, keyboard control, and the rule that the 3D view only shows engine readings.
const { chromium } = require('playwright');
const { open, enter, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');

const num = (t) => Number((t.match(/-?\d+\.\d+/) || [NaN])[0]);
async function points(p) { return p.evaluate(() => document.querySelector('.cl-viewport').stage.testPoints()); }
// The camera eases to a new view, and software rendering on CI can take a second or more per frame.
// Ask the camera rig whether it has arrived (comparing positions over time fails when frames are slower
// than the polling gap), for up to a minute.
async function settled(p) { for (let i = 0; i < 120; i++) { if (await p.evaluate(() => document.querySelector('.cl-viewport').stage.rig.atRest())) break; await p.waitForTimeout(500); } await p.waitForTimeout(300); return points(p); }
async function drag(p, a, b) { await p.mouse.move(a.x, a.y); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12); await p.mouse.up(); await p.waitForTimeout(400); }
async function pick(h, name) { await h.p.locator('.stage-tools button[aria-label="Apparatus list"]').click(); await h.p.locator('.stage-list button', { hasText: name }).first().click(); await h.p.waitForTimeout(300); }
const card = (h) => h.p.locator('.stage-card');

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const phone of process.env.E2E_PHONE === '1' ? [true] : process.env.E2E_PHONE === '0' ? [false] : [false, true]) {
    const tag = phone ? 'phone PL-05 stage' : 'desktop PL-05 stage';
    const h = await open(b, phone);
    await h.p.evaluate(() => { window.__LEARNORA_E2E__ = true; });
    await enter(h, /Newton’s second law/);
    await h.p.waitForSelector('.stage-tools', { timeout: 15000 }).catch(() => null);
    expect(`${tag}: stage view with its controls`, (await h.p.locator('.stage-view canvas').count()) === 1 && (await h.p.locator('.stage-tools').count()) === 1);
    await h.p.waitForTimeout(1500);

    await pick(h, 'Dynamics car');
    expect(`${tag}: car card shows the load from the engine`, /10 × 20 g masses/.test(await card(h).innerText()));
    // A run: pause and resume, then the logger shows exactly the engine's reading for that run.
    // With the 20 g hanger alone the run lasts about three seconds: pause it as soon as it starts.
    await card(h).getByRole('button', { name: 'Release the car' }).click();
    await h.p.locator('.stage-run').getByRole('button', { name: 'Pause' }).click(); await h.p.waitForTimeout(200);
    expect(`${tag}: run controls appear during the run`, (await h.p.locator('.stage-run').innerText()).length > 0);
    expect(`${tag}: object actions are disabled during the run`, await card(h).getByRole('button', { name: 'Release the car' }).isDisabled());
    const s1 = (await points(h.p)).s; await h.p.waitForTimeout(700); const s2 = (await points(h.p)).s;
    // The card passes the second gate at 0.80 m and the logger shows its reading 5 cm later. Usually the
    // pause lands before that; on very slow rendering it may land after. Either way the rule must hold.
    const past = s1 >= 0.85; const announced = (await h.p.locator('.cl-quick').count()) > 0 || /data logger shows/.test(await h.toasts());
    expect(`${tag}: a reading is announced only once the car has passed the second gate (card at ${s1.toFixed(3)} m, ${announced ? 'announced' : 'not yet'})`, announced === past);
    expect(`${tag}: pause holds the car still (${s1.toFixed(3)} → ${s2.toFixed(3)})`, Math.abs(s2 - s1) < 1e-6 && /Paused/.test(await h.p.locator('.stage-run').innerText()));
    await pick(h, 'Data logger');
    expect(`${tag}: the logger's card shows a reading only after the second gate (${past ? 'past it' : 'still timing'})`, /Timing the run/.test(await card(h).innerText()) === !past);
    await h.p.locator('.stage-run').getByRole('button', { name: 'Resume' }).click();
    await h.p.waitForSelector('.stage-run', { state: 'detached', timeout: 90000 }).catch(() => null); // the run plays in real time, slower when frames are very slow
    expect(`${tag}: run ends and the car returns`, (await h.p.locator('.stage-run').count()) === 0);
    const toastA = num(((await h.p.locator('.cl-quick b').innerText()).split('·').slice(-1)[0]) || '');
    expect(`${tag}: the reading is offered for the notebook once the logger shows it`, (await h.p.locator('.cl-quick').count()) === 1);
    await pick(h, 'Data logger');
    const shown = num(await card(h).innerText());
    expect(`${tag}: logger shows the engine's reading for the run (${shown} = ${toastA} in the quick record)`, Number.isFinite(toastA) && shown === toastA);
    if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/PL-05-stage-${phone ? 'phone' : 'desktop'}-logger.png` });
    // Apparatus list reaches every object; the card shows engine state and the experiment's actions.
    await pick(h, 'Dynamics car');
    await card(h).getByRole('button', { name: 'Move a mass to the hanger' }).click(); await h.p.waitForTimeout(300);
    expect(`${tag}: object action runs the experiment action (engine notice)`, /hanger now carries 40 g/.test(await h.toasts()));
    expect(`${tag}: card updates from the new engine state`, /9 × 20 g masses/.test(await card(h).innerText()));
    await pick(h, 'Mass hanger');
    expect(`${tag}: hanger card reports 40 g and F = mg from it`, /40 g in total/.test(await card(h).innerText()) && /0\.392 N/.test(await card(h).innerText()));


    // Keyboard: focus the 3D view, move between apparatus, clear the selection.
    await h.p.locator('.stage-view').focus(); await h.p.keyboard.press(']'); await h.p.waitForTimeout(200);
    const after = await card(h).locator('h3').innerText();
    await h.p.keyboard.press('Escape'); await h.p.waitForTimeout(200);
    expect(`${tag}: keyboard moves between apparatus (${after}) and Escape clears it`, after.length > 0 && (await card(h).count()) === 0);

    if (!phone) {
      // Drag and drop: frame the pulley end, then move a spare mass onto the hanger and back.
      await h.p.evaluate(() => { const s = document.querySelector('.cl-viewport').stage; const V = s.camera.position.constructor; s.rig.focus(new V(1.05, 0.86, -0.25), 1.15, { az: 0.35, el: 0.32 }); });
      let pt = await settled(h.p);
      await drag(h.p, pt.benchMass, pt.hanger);
      expect(`${tag}: dragging a spare mass onto the hanger adds it (engine notice)`, /add a 20 g mass from the bench to the hanger/i.test(await h.toasts()));
      pt = await points(h.p);
      await drag(h.p, pt.hangerMass, pt.benchMass ?? { x: pt.hanger.x - 200, y: pt.hanger.y - 60 });
      expect(`${tag}: dragging a mass from the hanger to the bench takes it off`, /put a 20 g mass from the hanger back on the bench/i.test(await h.toasts()));
      // Car drag: only within the start zone, and it never creates a reading.
      await h.p.evaluate(() => { const s = document.querySelector('.cl-viewport').stage; s.inspect('dynamics-car'); });
      pt = await settled(h.p); const before = pt.s; const n0 = await h.p.locator('.cl-toast').count();
      await drag(h.p, pt.car, pt.ahead); // 30 cm further along the track: past the start zone's end
      pt = await points(h.p);
      if (!(pt.s > before)) console.log('  car drag diagnostics:', JSON.stringify({ before, after: pt.s, grabbed: await h.p.evaluate(([x, y]) => { const s = document.querySelector('.cl-viewport').stage; const r = s.pick(x, y); return r ? r.p.id : 'nothing'; }, [pt.car.x, pt.car.y]) }));
      expect(`${tag}: car drags forward but stops at the start zone's end (${before.toFixed(3)} → ${pt.s.toFixed(3)})`, pt.s > before && pt.s <= 0.25 + 1e-9);
      expect(`${tag}: moving the car creates no reading`, !/data logger shows/.test((await h.p.locator('.cl-toast').allInnerTexts()).slice(n0).join(' ')));
      if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/PL-05-stage-desktop-car.png` });
    }

    // The action panel still drives the same experiment.
    await h.act(/Unhook the string/);
    expect(`${tag}: panel action and stage stay in step`, /unhook the string/i.test(await h.toasts()));
    await h.axe('stage with the action panel', tag);
    expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.join('\n'));
    await h.ctx.close();
  }
  await b.close();
  if (state.failed) { console.log(state.failed + ' failed'); process.exit(1); }
  console.log('all PL-05 stage e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
