// PhysicsLab PL-02 (Hooke's law) and PL-03 (Ohm's law), each run through the real UI at desktop and
// phone size with Supabase mocked. Readings come from the engines; the test records them with the quick
// record, computes k and R itself (least squares through the origin) from the recorded values, and
// checks the app agrees. It also wires an ammeter across the resistor on purpose to check the fuse.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
const SHOTS = process.env.E2E_SHOTS || '';
const AXE = require.resolve('axe-core/axe.min.js');
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };
const fit = (pts) => pts.reduce((a, p) => a + p.x * p.y, 0) / pts.reduce((a, p) => a + p.x * p.x, 0);

async function open(b, phone) {
  const ctx = await b.newContext(phone ? { viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.addInitScript(([s]) => { localStorage.setItem('sb-e2etest-auth-token', JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session]);
  await p.route('**/*.supabase.co/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const j = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.includes('/auth/v1/user')) return j(session.user);
    if (path.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    if (path.endsWith('/rpc/my_entitlements')) return j({ plans: ['learner_free'], features: {} });
    return j(route.request().headers()['accept']?.includes('vnd.pgrst.object') ? null : []);
  });
  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
  if (phone) { await p.getByRole('button', { name: 'Open menu' }).click(); await p.waitForTimeout(400); }
  await p.getByRole('button', { name: 'PhysicsLab', exact: true }).first().click(); await p.waitForTimeout(1000);
  const panel = p.locator('.cl-panel');
  const h = {
    p, ctx, errors, panel,
    act: async (re) => { const btn = panel.locator('.cl-actions button').filter({ hasText: re }).first(); if (!(await btn.count())) throw new Error('no action ' + re); await btn.click(); await p.waitForTimeout(120); },
    amount: async (v) => { const d = p.locator('.cl-dialog'); await d.locator('input[type=number]').fill(String(v)); await d.getByRole('button', { name: 'Do it' }).click(); await p.waitForTimeout(120); },
    wire: async (list) => { for (const l of list.split(',')) for (const k of l.trim().split('>')) { await panel.locator(`[data-socket="${k}"]`).click(); await p.waitForTimeout(60); } },
    unwire: async (a, b) => { await panel.getByRole('button', { name: `Take out the lead from ${a} to ${b}` }).click(); await p.waitForTimeout(80); },
    quick: async () => { const q = panel.locator('.cl-quick'); const summary = await q.locator('b').innerText(); await q.locator('button').first().click(); await p.waitForTimeout(120); return summary; },
    toasts: async () => (await p.locator('.cl-toast').allInnerTexts()).join(' | '),
    tab: async (re) => { await panel.getByRole('tab', { name: re }).click(); await p.waitForTimeout(150); },
    axe: async (label, tag) => {
      await p.addScriptTag({ path: AXE });
      const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.flatMap((x) => x.nodes.map((n) => `${x.id}: ${n.target.join(' ')}`)));
      expect(`${tag}: accessibility (WCAG 2 AA): ${label}`, v.length === 0); if (v.length) console.log('  ' + v.slice(0, 8).join('\n  '));
    },
  };
  return h;
}

async function enter(h, cardRe) {
  await h.p.getByRole('button', { name: cardRe }).click(); await h.p.waitForTimeout(300);
  await h.p.getByLabel('I have read the safety points for this experiment.').check();
  await h.p.getByRole('button', { name: 'Enter the laboratory' }).click();
  await h.p.waitForSelector('.pl-lab'); await h.p.waitForTimeout(2500);
}

async function report(h, tag, label, value, shot) {
  await h.tab(/Guide/);
  expect(`${tag}: guide ticks off every step`, (await h.panel.locator('.cl-steps li.done').count()) === (await h.panel.locator('.cl-steps li').count()));
  await h.tab(/Actions/);
  await h.p.getByRole('button', { name: 'Write up results' }).click(); await h.p.waitForTimeout(500);
  await h.p.getByLabel(label).fill(value); await h.p.waitForTimeout(200);
  const rep = await h.p.innerText('main');
  expect(`${tag}: app agrees with the test's value ("Correct from your data")`, /Correct from your data/.test(rep));
  const marks = [...rep.matchAll(/(\d)\/(\d) /g)].map((m) => [Number(m[1]), Number(m[2])]);
  expect(`${tag}: technique rubric fully met for careful work`, marks.length >= 4 && marks.every(([a, b]) => a === b)); if (!marks.every(([a, b]) => a === b)) console.log(rep.slice(rep.indexOf('Technique'), rep.indexOf('Conclusion')));
  await h.p.locator('.cl-conclusion').fill('The graph is a straight line through the origin, so the relationship is proportional within the range tested.');
  await h.p.getByRole('button', { name: 'Save report' }).click(); await h.p.waitForTimeout(600);
  expect(`${tag}: saved, with an honest practice status`, /Saved on this device\. PhysicsLab reports are practice/.test(await h.p.innerText('main')));
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/${shot}-report.png`, fullPage: true });
  await h.axe('report', tag);
  await h.p.getByRole('button', { name: 'Back to PhysicsLab' }).click(); await h.p.waitForTimeout(600);
  const skills = await h.p.locator('.pl-skills').innerText();
  expect(`${tag}: home summarises practical skills from the written report`, /From the technique checks in your 1 written report on this device/.test(skills) && /Analysis and calculation\s*Shown in every check so far/.test(skills));
  if (SHOTS) await h.p.locator('.pl-skills').screenshot({ path: `${SHOTS}/${shot}-skills.png` });
  await h.axe('home with skills summary', tag);
}

async function hooke(b, phone) {
  const tag = `${phone ? 'phone' : 'desktop'} PL-02`;
  const h = await open(b, phone);
  const home = await h.p.innerText('main');
  expect(`${tag}: home lists all eleven physics experiments`, [/simple pendulum/, /Hooke’s law/, /Ohm’s law/, /converging lens/, /Newton’s second law/, /kinetic friction/, /momentum/, /potential to kinetic/, /Work and power/, /Snell’s law/, /series and in parallel/].every((re) => re.test(home)));
  await enter(h, /Hooke’s law/);
  expect(`${tag}: 3D spring rendered or honest fallback`, (await h.p.locator('.cl-viewport canvas').count()) > 0 || (await h.p.locator('.cl-fallback').count()) > 0);
  const rows = [];
  const take = async () => { const s = await h.quick(); const m = s.match(/Load (\d+) g · pointer ([\d.]+) m/); rows.push({ g: Number(m[1]), r: Number(m[2]) }); };
  await h.act(/Read the pointer/); await take();
  await h.act(/Hang the 50 g mass hanger/);
  expect(`${tag}: the hanger bounces until it is steadied`, /bouncing/.test(await h.p.locator('.cl-aim').innerText()));
  await h.act(/Steady the hanger/); await h.act(/Read the pointer/); await take();
  for (let i = 0; i < 6; i++) { await h.act(/Add a 50 g slotted mass/); await h.act(/Steady the hanger/); await h.act(/Read the pointer/); await take(); }
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/pl02-${phone ? 'phone' : 'desktop'}-lab.png` });
  for (let i = 0; i < 6; i++) await h.act(/Remove a 50 g slotted mass/);
  await h.act(/Lift the hanger off/); await h.act(/Steady the hanger/); await h.act(/Read the pointer/);
  // Read it from the notebook's list of instrument readings (newest first): notices expire after a few seconds.
  await h.tab(/Notebook/);
  // Wait for the unloaded reading to reach the top of the list (newest first, last six shown): reading the
  // list before it re-renders took the fully loaded row instead, and failed now and then.
  const items = h.panel.locator('.pl-readings li');
  const top = async () => Number((await items.first().innerText()).match(/pointer reads ([\d.]+) m/)?.[1]);
  const loaded = rows[rows.length - 1].r;
  for (let t = 0; t < 50 && (await top()) === loaded; t++) await h.p.waitForTimeout(100);
  const back = await top();
  await h.tab(/Actions/);
  console.log(`  unloaded again: ${back} m (first zero reading ${rows[0].r} m)`);
  expect(`${tag}: within the elastic limit the spring returns to its zero reading (±2 mm)`, Math.round(Math.abs(back - rows[0].r) * 1000) <= 2); // compare in whole millimetres: 0.159 − 0.157 is 0.0020000000000000018 in floating point
  console.log('  rows:', rows.map((q) => `${q.g} g → ${q.r} m`).join('; '));
  const k = fit(rows.map((q) => ({ x: q.r - rows[0].r, y: (q.g / 1000) * 9.81 })));
  expect(`${tag}: k from the data is within the spring batch range 22–28 N/m (${k.toFixed(2)})`, k > 21.5 && k < 28.5);
  await h.tab(/Notebook/);
  expect(`${tag}: graph plots the 8 recorded rows`, (await h.panel.locator('.cl-graph circle').count()) === 8);
  expect(`${tag}: graph shows a labelled calculated best-fit line`, (await h.panel.locator('.cl-graph line.fit').count()) === 1 && /calculated from your points/.test(await h.panel.locator('.cl-graph').innerText()));
  expect(`${tag}: calculated columns labelled`, (await h.panel.locator('.pl-table th small').allInnerTexts()).filter((x) => x === 'calculated').length === 2);
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/pl02-${phone ? 'phone' : 'desktop'}-notebook.png` });
  await h.axe('lab with notebook', tag);
  await report(h, tag, /k from your graph/, k.toFixed(2), `pl02-${phone ? 'phone' : 'desktop'}`);
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.join('\n'));
  await h.ctx.close();
}

async function ohm(b, phone) {
  const tag = `${phone ? 'phone' : 'desktop'} PL-03`;
  const h = await open(b, phone);
  await enter(h, /Ohm’s law/);
  expect(`${tag}: 3D circuit rendered or honest fallback`, (await h.p.locator('.cl-viewport canvas').count()) > 0 || (await h.p.locator('.cl-fallback').count()) > 0);
  const pairs = [];
  const take = async () => { const s = await h.quick(); const m = s.match(/Voltmeter ([\d.]+) V · ammeter ([\d.]+) mA/); pairs.push({ V: Number(m[1]), mA: Number(m[2]) }); };
  await h.wire('supply.+>switch.a, switch.b>ammeter.+, ammeter.->R.a, R.b>supply.-, voltmeter.+>R.a, voltmeter.->R.b');
  await h.act(/Set the supply voltage/); await h.amount(1); await h.act(/Switch on/);
  await h.act(/Read both meters/); await take();
  for (const v of [2, 3, 4, 5, 6]) { await h.act(/Set the supply voltage/); await h.amount(v); await h.act(/Read both meters/); await take(); }
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/pl03-${phone ? 'phone' : 'desktop'}-lab.png` });
  await h.act(/Switch off/);
  console.log('  pairs:', pairs.map((q) => `${q.V} V, ${q.mA} mA`).join('; '));
  const R = fit(pairs.map((q) => ({ x: q.mA / 1000, y: q.V })));
  expect(`${tag}: R from the data is within the resistor's 100 Ω ±5 % band, allowing meter error (${R.toFixed(1)} Ω)`, R > 93.5 && R < 106.5);
  // A deliberate mistake: an ammeter wired across the resistor blows its fuse.
  await h.unwire('Switch, right end', 'Ammeter + (red)'); await h.unwire('Ammeter − (black)', 'Resistor, left end'); await h.wire('switch.b>R.a, ammeter.+>R.a, ammeter.->R.b'); await h.act(/Switch on/);
  expect(`${tag}: an ammeter across the resistor blows its fuse`, /fuse blew/.test(await h.toasts()) && /fuse blown/.test(await h.p.locator('.cl-aim').innerText()));
  await h.act(/Switch off/); await h.act(/Replace the ammeter fuse/); 
  await h.unwire('Switch, right end', 'Resistor, left end'); await h.unwire('Ammeter + (red)', 'Resistor, left end'); await h.unwire('Ammeter − (black)', 'Resistor, right end'); await h.wire('switch.b>ammeter.+, ammeter.->R.a');
  expect(`${tag}: fuse replaced and circuit restored`, !/fuse blown/.test(await h.p.locator('.cl-aim').innerText()) && /ammeter in series, voltmeter in parallel/.test(await h.p.locator('.cl-aim').innerText()));
  await h.tab(/Notebook/);
  expect(`${tag}: graph plots the 6 recorded pairs`, (await h.panel.locator('.cl-graph circle').count()) === 6);
  expect(`${tag}: graph shows a labelled calculated best-fit line`, (await h.panel.locator('.cl-graph line.fit').count()) === 1);
  await h.axe('lab with notebook', tag);
  await report(h, tag, /R from your graph/, R.toFixed(1), `pl03-${phone ? 'phone' : 'desktop'}`);
  const home = await h.p.innerText('main');
  expect(`${tag}: home keeps the report as written`, /Report written/.test(home));
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.join('\n'));
  await h.ctx.close();
}

async function lens(b, phone) {
  const tag = `${phone ? 'phone' : 'desktop'} PL-04`;
  const h = await open(b, phone);
  await enter(h, /Focal length of a converging lens/);
  expect(`${tag}: 3D optical bench rendered or honest fallback`, (await h.p.locator('.cl-viewport canvas').count()) > 0 || (await h.p.locator('.cl-fallback').count()) > 0);
  const last = async () => (await h.p.locator('.cl-toast').allInnerTexts()).slice(-1)[0] ?? '';
  // Focus as a learner does: 1 cm steps while the image improves, back one, then 2 mm steps.
  const focusUI = async () => {
    for (const [far, near] of [[/1 cm further/, /1 cm closer/], [/2 mm further/, /2 mm closer/]]) {
      let dir = far, improved = false, flips = 0;
      for (let i = 0; i < 70; i++) {
        await h.act(dir); const t = await last();
        if (/cross-wire is sharp/.test(t)) return true;
        if (/No image forms|must stay/.test(t)) { if (++flips > 2) return false; dir = dir === far ? near : far; improved = false; continue; }
        if (/more blurred/.test(t)) { if (improved) { await h.act(dir === far ? near : far); if (/cross-wire is sharp/.test(await last())) return true; break; } if (++flips > 2) break; dir = dir === far ? near : far; continue; }
        if (/sharper/.test(t)) improved = true;
      }
    }
    return /cross-wire is sharp/.test(await last());
  };
  const pairs = [];
  for (const pos of [45, 35, 28, 23, 19, 17]) {
    await h.act(/Place the lens on the bench/); await h.amount(pos);
    if (/No image forms/.test(await h.toasts())) continue;
    await h.act(/Place the screen on the bench/); await h.amount(Math.min(100, pos + 25));
    if (!(await focusUI())) continue;
    await h.act(/Read u and v/);
    const sm = (await h.quick()).match(/u ([\d.]+) cm · v ([\d.]+) cm/); pairs.push({ u: Number(sm[1]), v: Number(sm[2]) });
  }
  console.log('  pairs:', pairs.map((q) => `u ${q.u} cm, v ${q.v} cm`).join('; '));
  expect(`${tag}: at least five sharp images found and recorded, magnified and diminished`, pairs.length >= 5 && pairs.some((q) => q.v > q.u) && pairs.some((q) => q.v < q.u));
  const f = fit(pairs.map((q) => ({ x: q.u + q.v, y: q.u * q.v })));
  expect(`${tag}: f from the data is within the lens range 9.5–15.5 cm, allowing focus error (${f.toFixed(2)} cm)`, f > 9.2 && f < 15.9);
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/pl04-${phone ? 'phone' : 'desktop'}-lab.png` });
  await h.tab(/Notebook/);
  expect(`${tag}: graph plots every recorded pair with a calculated best-fit line`, (await h.panel.locator('.cl-graph circle').count()) === pairs.length && (await h.panel.locator('.cl-graph line.fit').count()) === 1);
  expect(`${tag}: three calculated columns labelled`, (await h.panel.locator('.pl-table th small').allInnerTexts()).filter((x) => x === 'calculated').length === 3);
  await h.axe('lab with notebook', tag);
  await report(h, tag, /f from your graph/, f.toFixed(2), `pl04-${phone ? 'phone' : 'desktop'}`);
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.join('\n'));
  await h.ctx.close();
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await hooke(b, false); await ohm(b, false); await lens(b, false); await hooke(b, true); await ohm(b, true); await lens(b, true);
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all PhysicsLab PL-02/PL-03/PL-04 e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
