// Shared helpers for the PhysicsLab browser tests: open the app with Supabase mocked, enter an
// experiment through its safety acknowledgement, drive actions, and write and check a report.
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
const SHOTS = process.env.E2E_SHOTS || '';
const AXE = require.resolve('axe-core/axe.min.js');
const state = { failed: 0 };
const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) state.failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };
const fit = (pts) => pts.reduce((a, p) => a + p.x * p.y, 0) / pts.reduce((a, p) => a + p.x * p.x, 0);

async function open(b, phone, nav = 'PhysicsLab', extra = {}, mock = {}) {
  const ctx = await b.newContext({ ...(phone ? { viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 900 } }), ...extra });
  const p = await ctx.newPage(); p.setDefaultTimeout(90000); /* CI draws the 3D in software on shared machines: one frame can stall past 30 s */ const errors = [];
  // E2E_SLOW_FRAMES=800 makes every animation frame take about that many milliseconds, to reproduce
  // slow software rendering on CI.
  if (process.env.E2E_SLOW_FRAMES) await p.addInitScript((ms) => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf((t) => { const end = performance.now() + ms; while (performance.now() < end); cb(t); }); }, Number(process.env.E2E_SLOW_FRAMES));
  // E2E_CPU=4 slows the page's CPU fourfold, to reproduce slower CI runners locally.
  if (process.env.E2E_CPU) { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.E2E_CPU) }); } p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.addInitScript(([s]) => { localStorage.setItem('sb-e2etest-auth-token', JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session]);
  await p.route('**/*.supabase.co/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const j = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (mock.reply) { const m = await mock.reply(path, route.request(), j); if (m?.missing) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find it in the schema cache' }) }); if (m === 'abort') return route.abort('internetdisconnected'); if (m !== undefined) return j(m); }
    if (path.includes('/auth/v1/user')) return j(session.user);
    if (path.endsWith('/user_roles')) return j([{ role: mock.role ?? 'learner', status: 'active' }]);
    if (path.endsWith('/rpc/my_entitlements')) return j({ plans: ['learner_free'], features: {} });
    return j(route.request().headers()['accept']?.includes('vnd.pgrst.object') ? null : []);
  });
  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
  if (phone) { await p.getByRole('button', { name: 'Open menu' }).click(); await p.waitForTimeout(400); }
  await p.getByRole('button', { name: nav, exact: true }).first().click(); await p.waitForTimeout(1000);
  const panel = p.locator('.cl-panel');
  const h = {
    p, ctx, errors, panel,
    act: async (re) => { const btn = panel.locator('.cl-actions button').filter({ hasText: re }).first(); if (!(await btn.count())) throw new Error('no action ' + re); await btn.click(); await p.waitForTimeout(120); },
    amount: async (v) => { const d = p.locator('.cl-dialog'); await d.locator('input[type=number]').fill(String(v)); await d.getByRole('button', { name: 'Do it' }).click(); await p.waitForTimeout(120); },
    /** Plugs leads in from the socket board: 'supply.+>switch.a, switch.b>R.a'. */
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
  // A practical is known by its title: other cards may mention the same words in their aim.
  await h.p.locator('.cl-card').filter({ has: h.p.locator('strong').filter({ hasText: cardRe }) }).first().click(); await h.p.waitForTimeout(300);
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
  expect(`${tag}: technique rubric fully met for careful work`, marks.length >= 3 && marks.every(([a, b]) => a === b)); if (!marks.every(([a, b]) => a === b)) console.log(rep.slice(rep.indexOf('Technique'), rep.indexOf('Conclusion')));
  await h.p.locator('.cl-conclusion').fill('The graph is a straight line through the origin, so the relationship is proportional within the range tested.');
  // On a phone the report reflows for a moment after typing (the textarea grows); wait for it to
  // settle and bring the button into view before tapping, as a learner would.
  const save = h.p.getByRole('button', { name: 'Save report' });
  for (let k = 0; ; k++) { try { await save.scrollIntoViewIfNeeded(); await h.p.waitForTimeout(400); await save.click({ timeout: 5000 }); break; } catch (e) { if (k >= 3) throw e; } }
  await h.p.waitForTimeout(600);
  expect(`${tag}: saved, with an honest practice status`, /Saved on this device\. Reports here are practice/.test(await h.p.innerText('main')));
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/${shot}-report.png`, fullPage: true });
  await h.axe('report', tag);
  await h.p.getByRole('button', { name: 'Back to the practicals' }).click(); await h.p.waitForTimeout(600);
  const skills = await h.p.locator('.pl-skills').innerText();
  expect(`${tag}: home summarises practical skills from the written report`, /From the technique checks in your 1 written report on this device/.test(skills) && /Analysis and calculation\s*Shown in every check so far/.test(skills));
  if (SHOTS) await h.p.locator('.pl-skills').screenshot({ path: `${SHOTS}/${shot}-skills.png` });
  await h.axe('home with skills summary', tag);
}


module.exports = { open, enter, report, fit, expect, state, SHOTS };
