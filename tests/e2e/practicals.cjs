// Every chemistry, applied and Grade 4–9 practical through the real UI, with Supabase mocked: finds it in its
// environment, reads its scientific definition, opens the bench, changes a setting, takes two readings, records
// them and finds them in the notebook and on the graph. E2E_ONLY=CH-0 or EN,JR runs some; E2E_PHONE=1 is a phone.
const { chromium } = require('playwright');
const { open, enter, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');
(async () => {
  const phone = !!process.env.E2E_PHONE, tagp = phone ? 'phone' : 'desktop', only = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const h = await open(b, phone, 'PhysicsLab'); await h.p.evaluate(() => { window.__LEARNORA_E2E__ = true; });
  await h.p.getByRole('button', { name: 'Everything', exact: true }).click();
  const cat = (await h.p.locator('.sci-table tbody tr').allInnerTexts()).map((r) => r.match(/((?:CH|EN|JR)-\d\d)\s+(.+?)\t/)).filter(Boolean).map((m) => [m[1], m[2].trim()]);
  expect(`${tagp}: catalogue lists the 27 practicals (${cat.length})`, cat.length === 27);
  await h.axe('home, everything shown', tagp);
  let checkedAxe = false;
  for (const [id, title] of cat) {
    if (only.length && !only.some((o) => id.startsWith(o))) continue; const tag = `${tagp} ${id}`;
    try {
      await h.p.getByRole('button', { name: 'Everything', exact: true }).click(); await h.p.waitForTimeout(150);
      await h.p.locator('.cl-card').filter({ has: h.p.locator('strong').getByText(title, { exact: true }) }).click(); await h.p.waitForTimeout(250);
      await h.p.getByText('The science of this practical').click();
      expect(`${tag}: definition states variables, errors and assumptions`, (await h.p.locator('.sd dt').count()) === 11);
      await h.p.getByRole('button', { name: 'All experiments' }).click(); await h.p.getByRole('button', { name: 'Everything', exact: true }).click();
      await enter(h, new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)); await h.p.waitForFunction(() => document.querySelector('.cl-viewport')?.stage || document.querySelector('.cl-fallback'), null, { timeout: 60000 });
      expect(`${tag}: the bench opens`, (await h.p.locator('.cl-fallback').count()) === 0);
      const read = async () => { await h.panel.locator('.cl-actions button.primary').first().click(); await h.panel.locator('.cl-quick').waitFor({ timeout: 60000 }); await h.quick(); };
      await read();
      const chips = h.panel.locator('.fp-chips button[aria-checked=false]'), more = h.panel.locator('.fp-slide button:not([disabled])').last();
      if (await more.count()) await more.click(); else await chips.first().click(); await h.p.waitForTimeout(200);
      await read(); await h.p.waitForTimeout(400);
      if (SHOTS) { await h.p.locator('.cl-viewport').screenshot({ path: `${SHOTS}/${id}-${tagp}.png` }); if (process.env.E2E_PANEL) await h.p.screenshot({ path: `${SHOTS}/${id}-${tagp}-page.png`, fullPage: true }); }
      if (!checkedAxe) { await h.axe('bench', tag); checkedAxe = true; }
      await h.tab(/Notebook/); expect(`${tag}: two readings are in the notebook and on the graph`, (await h.panel.locator('.pl-entry-table tbody tr').filter({ has: h.p.locator('b') }).count()) === 2 && (await h.panel.locator('.cl-graph circle').count()) === 2);
      expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) { console.log(h.errors.join('\n')); h.errors.length = 0; }
    } catch (e) { expect(`${tag}: ${String(e).split('\n')[0]}`, false); if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/${id}-${tagp}-FAIL.png` }); }
    await h.p.getByRole('button', { name: 'Exit' }).click(); await h.p.waitForTimeout(400);
  }
  await b.close(); if (state.failed) { console.log(state.failed + ' failed'); process.exit(1); } console.log('all practicals e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
