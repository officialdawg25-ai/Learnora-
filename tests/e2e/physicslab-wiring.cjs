// The electricity practicals wired by hand on the 3D bench (Supabase mocked), on a desktop or, with
// E2E_PHONE=1, by touch at phone size: tap or drag from socket to socket, leads that lie on the bench, the
// live circuit diagram, faults found and explained, short-circuit protection, taking leads out, and an
// attempt saved before learners placed the leads.
const { chromium } = require('playwright');
const { open, enter, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');
const phone = !!process.env.E2E_PHONE, tag = phone ? 'phone' : 'desktop', UID = '11111111-1111-4111-8111-111111111111';
const GOOD = [['supply.+', 'switch.a'], ['switch.b', 'ammeter.+'], ['ammeter.-', 'R.a'], ['R.b', 'supply.-'], ['voltmeter.+', 'R.a'], ['voltmeter.-', 'R.b']];

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const h = await open(b, phone, 'PhysicsLab', { reducedMotion: 'reduce' }), { p } = h; await p.evaluate(() => { window.__LEARNORA_E2E__ = true; });
  await enter(h, /Ohm’s law/);
  const ready = () => p.waitForFunction(() => document.querySelector('.cl-viewport')?.stage?.look3d().resting, null, { timeout: 90000 });
  await ready(); const cdp = phone ? await p.context().newCDPSession(p) : null;
  const at = (k) => p.evaluate((k) => document.querySelector('.cl-viewport').stage.socketPoint(k), k), leads = () => p.evaluate(() => document.querySelector('.cl-viewport').stage.leadShapes());
  const tap = async (k) => { const q = await at(k); if (phone) await p.touchscreen.tap(q.x, q.y); else await p.mouse.click(q.x, q.y); await p.waitForTimeout(150); };
  const drag = async (k, m) => {
    const a = await at(k), z = await at(m), n = 6, pt = (i) => ({ x: a.x + ((z.x - a.x) * i) / n, y: a.y + ((z.y - a.y) * i) / n });
    if (!phone) { await p.mouse.move(a.x, a.y); await p.mouse.down(); for (let i = 1; i <= n; i++) await p.mouse.move(pt(i).x, pt(i).y); await p.mouse.up(); }
    else { const t = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q.x, y: q.y, id: 1 }] : [] }); await t('touchStart', a); for (let i = 1; i <= n; i++) await t('touchMove', pt(i)); await t('touchEnd'); }
    await p.waitForTimeout(200);
  };
  const aim = () => p.locator('.cl-aim').innerText(), check = () => p.locator('.ck-check').innerText(), says = () => p.locator('.ck-diagram').getAttribute('aria-label');

  expect(`${tag}: the bench starts with no leads, and says so`, (await leads()).length === 0 && /No leads are plugged in/.test(await check()) && /Nothing joins/.test(await says()));
  await tap(GOOD[0][0]); expect(`${tag}: one end plugged in, the lab asks for the other`, /Lead from Power supply \+/.test(await aim()));
  const rings = await p.evaluate(() => { let n = 0; document.querySelector('.cl-viewport').stage.scene.traverse((o) => { if (o.name === 'socket-ring' && o.visible) n++; }); return n; }); expect(`${tag}: every socket it can go to is ringed (${rings})`, rings === 10);
  await tap(GOOD[0][0]); expect(`${tag}: tapping the same socket takes it back out`, !/Lead from/.test(await aim()) && (await leads()).length === 0);
  await tap(GOOD[0][0]); await tap(GOOD[0][1]); expect(`${tag}: two taps plug a lead in`, (await leads()).length === 1);
  expect(`${tag}: an unfinished loop is drawn with a gap and named`, /Not a complete loop.*switch, then a gap/.test(await says()) && /no complete loop/.test(await check()));
  await drag(...GOOD[1]); expect(`${tag}: a drag from socket to socket plugs one in too`, (await leads()).length === 2);
  { const a = await at('ammeter.-'), n0 = (await leads()).length; await drag('ammeter.-', 'ammeter.-'); expect(`${tag}: a lead is not connected just by being near (${Math.round(a.x)}, ${Math.round(a.y)})`, (await leads()).length === n0); if (/Lead from/.test(await aim())) await tap('ammeter.-'); }
  for (const [a, c] of GOOD.slice(2)) { await tap(a); await tap(c); }
  expect(`${tag}: the finished circuit is recognised`, /ammeter in series, voltmeter in parallel/.test(await aim()) && /No wiring fault/.test(await check()));
  expect(`${tag}: the diagram matches the bench`, /switch, then ammeter, then \(resistor in parallel with voltmeter\)/.test(await says()) && (await p.locator('.ck-diagram [data-part]').count()) === 4);
  const lie = await leads(); expect(`${tag}: leads lie on the bench between their sockets (${lie.map((l) => Math.round(l.onBench * 100)).join(', ')} % touching; none passes through it)`, lie.length === 6 && lie.every((l) => l.onBench > 0.3 && l.bottom > -0.0025 && l.top < l.ends + 0.045));
  if (SHOTS) { await p.waitForTimeout(800); await p.screenshot({ path: `${SHOTS}/wiring-${tag}.png` }); }
  await h.axe('wiring panel', tag);

  await h.act(/Set the supply voltage/); await h.amount(4); await h.act(/Switch on/);
  expect(`${tag}: switching on makes the diagram live`, /Current flowing/.test(await p.locator('.ck-state').innerText()) && (await p.locator('.ck-diagram.live').count()) === 1);
  await tap('R.a'); expect(`${tag}: no lead can be moved while it is on`, !/Lead from/.test(await aim()) && await p.locator('[data-socket="R.a"]').isDisabled());
  await h.act(/Read both meters/); const V = Number((await h.quick()).match(/Voltmeter (-?[\d.]+)/)[1]); expect(`${tag}: the meters read the circuit (${V} V)`, V > 3.7 && V < 4.1); await h.act(/Switch off/);

  // The voltmeter the wrong way round, then the ammeter across the resistor, then a dead short.
  await h.unwire('Voltmeter + (red)', 'Resistor, left end'); await h.unwire('Voltmeter − (black)', 'Resistor, right end'); await h.wire('voltmeter.->R.a, voltmeter.+>R.b');
  expect(`${tag}: a reversed meter is named and drawn reversed`, /voltmeter is the wrong way round/.test(await check()) && (await p.locator('.ck-diagram [data-part="voltmeter"][data-flip]').count()) === 1);
  await h.act(/Switch on/); await h.act(/Read both meters/); expect(`${tag}: and it reads negative`, /The voltmeter reads -3\.|The voltmeter reads -4\./.test(await h.toasts())); await h.act(/Switch off/);
  await h.wire('switch.b>supply.-'); if (!/Short circuit/.test(await check())) console.log(await check(), await says()); expect(`${tag}: a short circuit is warned of before switching on`, /Short circuit/.test(await check()) && /From supply \+: switch, then supply −/.test(await says()));
  await h.act(/Switch on/); expect(`${tag}: the supply's cut-out protects the circuit`, /cut-out open/.test(await aim()) && /No current/.test(await p.locator('.ck-state').innerText()));
  await h.act(/Switch off/); await h.unwire('Switch, right end', 'Power supply − (black)'); await h.act(/Reset the supply/); expect(`${tag}: it resets once the short is gone`, !/cut-out/.test(await aim()));

  // An instrument's own card offers its sockets and its leads: the way in when sockets are small on a screen.
  await p.evaluate(() => document.querySelector('.cl-viewport').stage.select('ammeter')); await p.waitForTimeout(200); const card = p.locator('.stage-card'), n = (await leads()).length;
  await card.getByRole('button', { name: /^Take out the lead from \+/ }).click(); await p.waitForTimeout(200); expect(`${tag}: a lead is taken out from the meter's card`, (await leads()).length === n - 1 && /no complete loop/.test(await check()));
  await card.getByRole('button', { name: 'Plug a lead into + (red)' }).click(); await p.waitForTimeout(150); await p.evaluate(() => document.querySelector('.cl-viewport').stage.select('switch')); await p.waitForTimeout(150); await card.getByRole('button', { name: 'Plug the other end into right end' }).click(); await p.waitForTimeout(200);
  expect(`${tag}: and one is plugged in from two cards`, (await leads()).length === n && /ammeter in series/.test(await aim()));
  if (!phone) { await p.evaluate(() => document.querySelector('.cl-viewport').stage.select(null)); await tap('R.a'); await p.keyboard.press('Escape'); await p.waitForTimeout(100); expect(`${tag}: Escape puts the lead down`, !/Lead from/.test(await aim())); }

  // Leaving and coming back keeps the wiring; an attempt from before the leads were placed by hand still opens as it was.
  await p.getByRole('button', { name: 'Exit' }).click(); await p.waitForTimeout(500); const back = async () => { await p.getByRole('button', { name: /Ohm’s law/ }).click(); await p.waitForTimeout(300); const ok = p.getByLabel('I have read the safety points for this experiment.'); if (await ok.count()) await ok.check(); await p.getByRole('button', { name: 'Resume attempt' }).first().click(); await p.waitForSelector('.pl-lab'); await ready(); };
  if (await p.locator('.cl-card').count() === 0) await p.getByRole('button', { name: /All experiments/ }).click();
  await back(); expect(`${tag}: the wiring is still there on return`, (await leads()).length === n && /ammeter in series/.test(await aim())); await p.getByRole('button', { name: 'Exit' }).click(); await p.waitForTimeout(500);
  await p.evaluate(({ uid }) => new Promise((ok, no) => { const r = indexedDB.open('learnora-physicslab', 1); r.onerror = () => no(r.error); r.onsuccess = () => { const t = r.result.transaction('attempts', 'readwrite'), now = new Date().toISOString(); t.objectStore('attempts').put({ experimentId: 'PL-03', seed: 2024, engineVersion: 'physicslab-ohm/0.1.0', g: null, conclusion: '', hints: {}, startedAt: now, savedAt: now, actions: [{ type: 'wire-ammeter', placement: 'series' }, { type: 'wire-voltmeter', placement: 'parallel' }, { type: 'set-voltage', volts: 3 }] }, `${uid}:PL-03`); t.oncomplete = () => { r.result.close(); ok(); }; }; }), { uid: UID });
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1500); if (phone) { await p.getByRole('button', { name: 'Open menu' }).click(); await p.waitForTimeout(400); }
  await p.getByRole('button', { name: 'PhysicsLab', exact: true }).first().click(); await p.waitForTimeout(900); await p.evaluate(() => { window.__LEARNORA_E2E__ = true; });
  await back(); expect(`${tag}: an older saved attempt opens with its circuit as leads`, (await leads()).length === 6 && /ammeter in series, voltmeter in parallel · supply dial 3 V/.test(await aim()) && /No wiring fault/.test(await check()));
  await p.getByRole('button', { name: 'Restart' }).click(); await p.waitForTimeout(400); expect(`${tag}: restarting clears the bench`, (await leads()).length === 0);

  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.slice(0, 3).join('\n'));
  await b.close(); console.log(state.failed ? `${state.failed} wiring checks FAILED` : 'all wiring checks passed'); process.exit(state.failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
