// Controls worked by hand in both labs, with a real mouse and real touch events: turning the stove's knob
// left and right, the balance's TARE button, and the PhysicsLab supply's voltage knob. Letting go must record
// exactly the setting that was shown; a plain tap on a knob must change nothing; and the water must
// heat as the setting says. The storage cupboard must hold what the open practical needs, by shelf.
const { chromium } = require('playwright');
const { open, enter, expect, state } = require('./lib/physicslab-ui.cjs');

const log = (p, exp) => p.evaluate((exp) => new Promise((res) => {
  const r = indexedDB.open('learnora-chemlab'); r.onsuccess = () => { const g = r.result.transaction('attempts').objectStore('attempts').getAll(); g.onsuccess = () => res(g.result.find((x) => x.experimentId === exp)?.actions ?? []); };
}), exp);
async function dragger(h, phone) {
  const cdp = phone ? await h.ctx.newCDPSession(h.p) : null; const pt = (x, y) => [{ x, y, id: 3 }];
  /** Presses at a point, moves by dx, reads what the bubble says while holding, and lets go. */
  return async (from, dx, dy = 0) => {
    const steps = 10, at = (k) => [from.x + (dx * k) / steps, from.y + (dy * k) / steps];
    if (phone) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from.x, from.y) }); else { await h.p.mouse.move(from.x, from.y); await h.p.mouse.down(); }
    if (dx || dy) for (let k = 1; k <= steps; k++) { if (phone) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(...at(k)) }); else await h.p.mouse.move(...at(k)); await h.p.waitForTimeout(25); }
    const bubble = h.p.locator('.stage-turn'), said = (await bubble.isVisible()) ? await bubble.innerText() : '';
    if (phone) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); else await h.p.mouse.up();
    await h.p.waitForTimeout(400); return said;
  };
}

async function chem(b, phone) {
  const tag = phone ? 'phone stove' : 'desktop stove', h = await open(b, phone, 'ChemLab'), { p } = h;
  await p.getByRole('button', { name: /Heating curve of water/ }).first().click(); await p.waitForTimeout(300); await p.getByRole('button', { name: 'Enter the laboratory' }).click(); await p.waitForSelector('.cl-lab'); await p.waitForTimeout(2500); const canvas = p.locator('.cl-viewport canvas');
  if (!(await canvas.count())) { expect(`${tag}: 3D view available`, false); return h.ctx.close(); }
  await p.waitForFunction(() => document.querySelector('.cl-viewport canvas')?.labProbe, null, { timeout: 60000 });
  const panel = p.locator('.cl-panel'), sel = panel.locator('select').first();
  const goTo = async (re) => { await sel.selectOption(await sel.locator('option').filter({ hasText: re }).first().getAttribute('value')); await p.waitForFunction(() => document.querySelector('.cl-viewport canvas').labProbe.settled(), null, { timeout: 60000 }); await p.waitForTimeout(300); };
  const act = async (re) => { await panel.locator('.cl-actions button').filter({ hasText: re }).first().click(); await p.waitForTimeout(200); };
  const knob = () => canvas.evaluate((c) => c.labProbe.control('hotplate-1')), drag = await dragger(h, phone);
  expect(`${tag}: everything in the item list has a place in the cupboard`, await p.evaluate(() => { const c = document.querySelector('.cl-viewport canvas').labProbe; return [...document.querySelectorAll('.cl-panel select')[0].options].filter((o) => o.value).every((o) => c.shelf(o.value)); }));
  expect(`${tag}: the item list is grouped by shelf`, (await sel.locator('optgroup').evaluateAll((g) => g.map((x) => x.label))).includes('Solids'));
  await goTo(/^Hotplate/); let k = await knob(); expect(`${tag}: the knob is on screen`, !!k); if (!k) return h.ctx.close();
  await drag(k, 0); let a = (await log(p, 'CL-04')).filter((x) => x.type === 'hotplate'); expect(`${tag}: touching the knob without turning it changes nothing`, a.length === 0);
  await goTo(/^Hotplate/); k = await knob();
  let said = await drag(k, 78); a = (await log(p, 'CL-04')).filter((x) => x.type === 'hotplate');
  expect(`${tag}: turning it right shows and sets the heat (${said}, ${a.at(-1)?.setting})`, a.length === 1 && a[0].setting >= 2 && a[0].setting <= 4 && said === `Heat: ${a[0].setting}`);
  expect(`${tag}: the action list agrees with the dial`, (await panel.innerText()).includes(`now ${a[0].setting}`));
  k = await knob(); said = await drag(k, -26); let c = (await log(p, 'CL-04')).filter((x) => x.type === 'hotplate'); expect(`${tag}: turning it left lowers it (${said})`, c.length === 2 && c[1].setting < c[0].setting && said === `Heat: ${c[1].setting}`);
  k = await knob(); said = await drag(k, -220); c = (await log(p, 'CL-04')).filter((x) => x.type === 'hotplate'); expect(`${tag}: turning it right down switches it off (${said})`, c.at(-1).setting === 0 && /off/.test(said));
  await act(/hotplate dial/); expect(`${tag}: the dialog offers the lowest heat, not the highest`, (await p.locator('.cl-dialog input[type=number]').inputValue()) === '1'); await p.locator('.cl-dialog').getByRole('button', { name: 'Cancel' }).click();
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.slice(0, 3).join('\n')); await h.ctx.close();
}
async function phys(b, phone) {
  const tag = phone ? 'phone supply' : 'desktop supply', h = await open(b, phone, 'PhysicsLab', { reducedMotion: 'reduce' }), { p } = h; await p.evaluate(() => { window.__LEARNORA_E2E__ = true; });
  await enter(h, /Ohm’s law/); if (!(await p.locator('.cl-viewport canvas').count())) { expect(`${tag}: 3D view available`, false); return h.ctx.close(); }
  await p.waitForFunction(() => document.querySelector('.cl-viewport')?.stage, null, { timeout: 60000 }); await p.waitForTimeout(800);
  const at = () => p.evaluate(() => document.querySelector('.cl-viewport').stage.controlPoint('volts')), volts = () => p.evaluate(() => document.querySelector('.cl-viewport').stage.controls.get('volts').value()), drag = await dragger(h, phone);
  const k = await at(); expect(`${tag}: the voltage knob is on screen`, !!k); if (!k) return h.ctx.close(); const v0 = await volts();
  const said = await drag(k, 70), v1 = await volts(); expect(`${tag}: turning the knob right raises the voltage (${v0} → ${v1} V, shown ${said})`, v1 > v0 && said.includes(String(Number(v1))));
  const said2 = await drag(await at(), -30), v2 = await volts(); expect(`${tag}: turning it left lowers it (${v2} V, shown ${said2})`, v2 < v1);
  // Wait for the turn itself, not for a fixed time: on a CI machine one frame can take a second or more.
  await p.getByRole('button', { name: 'Storage cupboard', exact: true }).click();
  const turned = await p.waitForFunction(() => -document.querySelector('.cl-viewport').stage.camera.matrixWorld.elements[8] > 0.7, null, { timeout: 60000 }).then(() => true, () => false); // how far right the camera faces
  expect(`${tag}: the storage button turns the view to the cupboard`, turned);
  await p.getByRole('button', { name: 'Apparatus list' }).click(); const kept = p.locator('.stage-list').getByRole('button', { name: /in the storage cupboard/ }), n = await kept.count();
  expect(`${tag}: the list names what the cupboard holds (${n} items)`, n >= 4); await kept.first().click(); await p.waitForTimeout(400); expect(`${tag}: a stored item opens its card`, (await p.locator('.stage-card h3').innerText()).length > 2);
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.slice(0, 3).join('\n')); await h.ctx.close();
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const phone = !!process.env.E2E_PHONE; await chem(b, phone); await phys(b, phone); await b.close(); // desktop, or a phone with E2E_PHONE=1
  console.log(state.failed ? `${state.failed} control checks FAILED` : 'all lab control e2e checks passed'); process.exit(state.failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
