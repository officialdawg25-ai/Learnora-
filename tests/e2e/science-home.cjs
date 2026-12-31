// Science Labs home (Phase 8) and PhysicsLab challenge mode, through the real UI with Supabase mocked.
// Starts with an empty device: checks the honest empty states, the implemented modes and the catalogue.
// Then takes the refraction practical as a challenge, with no Guide, no hints and no one-tap record, so
// every reading is typed into the notebook (one with a correction). Checks that the challenge is met,
// and that My Laboratory, the Laboratory Notebook and the practical skills on the home page all show it.
const { chromium } = require('playwright');
const { open, fit, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');
const rad = (d) => (d * Math.PI) / 180;

async function nav(h, phone, name) {
  if (phone) { await h.p.getByRole('button', { name: 'Open menu' }).click(); await h.p.waitForTimeout(400); }
  await h.p.getByRole('button', { name, exact: true }).first().click(); await h.p.waitForTimeout(1200);
}
const main = (h) => h.p.innerText('main');
const tab = async (h, name) => { await h.p.locator('.sci-tabs').getByRole('tab', { name }).click(); await h.p.waitForTimeout(300); };

async function run(b, phone) {
  const tag = phone ? 'phone' : 'desktop'; const h = await open(b, phone, 'Science Labs');
  await h.p.waitForSelector('.sci-home');
  expect(`${tag}: home says nothing has been started on this device`, /You have not started a practical on this device yet/.test(await main(h)));
  await h.axe('Science Labs home, empty', tag);
  await tab(h, 'Laboratory Notebook'); expect(`${tag}: notebook empty state`, /Nothing recorded yet/.test(await main(h)));
  await tab(h, 'Practical skills'); expect(`${tag}: skills empty state`, /Write up a report for any experiment/.test(await main(h)));
  await tab(h, 'Ways to work'); const modes = await main(h);
  expect(`${tag}: lists the implemented modes only`, ['Guided practicals', 'Free exploration', 'Challenges', 'Practical assessments'].every((m) => modes.includes(m)));
  await tab(h, 'Catalogue'); const rows = await h.p.locator('.sci-table tbody tr').allInnerTexts();
  expect(`${tag}: catalogue lists all ChemLab and PhysicsLab experiments, each once (${rows.length})`, rows.filter((r) => /ChemLab/.test(r)).length === 9 && rows.filter((r) => /PhysicsLab/.test(r)).length >= 20 && new Set(rows.map((r) => r.split(' ')[0])).size === rows.length);
  await h.axe('catalogue tab', tag);
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/science-home-${tag}-empty.png`, fullPage: true });

  // Take the refraction practical as a challenge.
  await h.p.getByRole('button', { name: /Open PhysicsLab/ }).click(); await h.p.waitForTimeout(800);
  await h.p.getByRole('button', { name: /Refraction: Snell’s law/ }).click(); await h.p.waitForTimeout(300);
  expect(`${tag}: brief explains the challenge rules`, /No Guide and no hints/.test(await main(h)));
  await h.p.getByLabel('I have read the safety points for this experiment.').check();
  await h.p.getByRole('button', { name: 'Take the challenge' }).click(); await h.p.waitForSelector('.pl-lab'); await h.p.waitForTimeout(2000);
  expect(`${tag}: challenge has no Guide tab`, (await h.panel.getByRole('tab', { name: /Guide/ }).count()) === 0 && (await h.panel.getByRole('tab', { name: /Challenge/ }).count()) === 1);
  await h.tab(/Challenge/); const rules = await h.panel.innerText();
  expect(`${tag}: challenge tab shows rules and no hint button`, /type each reading into the notebook yourself/.test(rules) && !/I need a hint/.test(rules));
  await h.tab(/Actions/);
  const pts = [];
  for (const [k, i] of [10, 20, 30, 40, 50, 60].entries()) {
    const row = k + 1;
    await h.act(/Set the angle of incidence/); await h.amount(i); await h.act(/Read the angle of refraction/);
    if (k === 0) expect(`${tag}: no one-tap record offered in a challenge`, (await h.panel.locator('.cl-quick').count()) === 0);
    await h.tab(/Notebook/);
    const r = Number((await h.panel.locator('.pl-readings li').first().innerText()).match(/at ([\d.]+)°/)?.[1]);
    const type = async (label, v) => { const f = h.panel.getByLabel(label); await f.fill(String(v)); await f.press('Enter'); await h.p.waitForTimeout(120); };
    if (row === 1) { await type(`Angle of incidence ${row} (°)`, i + 1); await type(`Angle of incidence ${row} (°)`, i); } // a slip, then its correction
    else await type(`Angle of incidence ${row} (°)`, i);
    await type(`Angle of refraction ${row} (°)`, r);
    pts.push({ x: Math.sin(rad(r)), y: Math.sin(rad(i)) });
    await h.tab(/Actions/);
  }
  const n = fit(pts).toFixed(3);
  await h.p.getByRole('button', { name: 'Write up results' }).click(); await h.p.waitForTimeout(500);
  await h.p.getByLabel(/n from your graph/).fill(n); await h.p.waitForTimeout(200);
  const rep = await main(h);
  expect(`${tag}: app agrees with the test's n (${n}) from the typed readings`, /Correct from your data/.test(rep));
  const marks = [...rep.matchAll(/^(\d)\/(\d)\s/gm)].map((m) => [Number(m[1]), Number(m[2])]);
  expect(`${tag}: every technique check met`, marks.length >= 3 && marks.every(([a, c]) => a === c));
  await h.p.locator('.cl-conclusion').fill('sin i against sin r is a straight line through the origin; the gradient is the refractive index of the block.');
  await h.p.locator('.cl-conclusion').blur(); await h.p.waitForTimeout(300);
  const save = h.p.getByRole('button', { name: 'Save report' });
  for (let k = 0; ; k++) { try { await save.scrollIntoViewIfNeeded(); await h.p.waitForTimeout(400); await save.click({ timeout: 5000 }); break; } catch (e) { if (k >= 3) throw e; } }
  await h.p.waitForTimeout(600);
  expect(`${tag}: report says the challenge is met`, /Challenge met/.test(await main(h)));
  await h.axe('challenge report', tag);
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/science-home-${tag}-challenge.png`, fullPage: true });
  await h.p.getByRole('button', { name: 'Back to the practicals' }).click(); await h.p.waitForTimeout(600);
  expect(`${tag}: PhysicsLab card shows the challenge result`, /Challenge: met/.test(await main(h)));

  // The Science Labs home now shows it.
  await nav(h, phone, 'Science Labs'); await h.p.waitForSelector('.sci-list');
  const mine = await h.p.locator('.sci-list').innerText();
  expect(`${tag}: My Laboratory lists the challenge as met`, /PhysicsLab · Challenge/i.test(mine) && /Refraction: Snell’s law/.test(mine) && /Challenge met/.test(mine));
  await tab(h, 'Laboratory Notebook'); const nb = await h.p.locator('.sci-notebook').first().innerText();
  expect(`${tag}: notebook shows all 13 typed entries with field names`, (await h.p.locator('.sci-notebook').first().locator('tbody tr').count()) === 13 && /Angle of incidence 1 \(°\)/.test(nb) && /Angle of refraction 6 \(°\)/.test(nb));
  expect(`${tag}: notebook keeps the slip and shows the correction`, /Correction of entry 1/.test(nb));
  await h.axe('notebook tab', tag);
  if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/science-home-${tag}-notebook.png`, fullPage: true });
  await tab(h, 'Practical skills'); const sk = await h.p.locator('.pl-skills').innerText();
  expect(`${tag}: skills across both labs come from the written report`, /across both laboratories/.test(sk) && /your 1 written report on this device, with no hints used/.test(sk));
  await tab(h, 'My Laboratory');
  await h.p.getByRole('button', { name: /^Open Refraction/ }).click(); await h.p.waitForTimeout(1000);
  const brief = await main(h);
  expect(`${tag}: Open goes to that practical's brief, with the last challenge result`, /Refraction: Snell’s law/.test(brief) && /Your last challenge: met/.test(brief));
  // ChemLab home shows its own practical skills section (no ChemLab reports on this device yet).
  await nav(h, phone, 'ChemLab'); expect(`${tag}: ChemLab home has a practical skills section`, (await h.p.locator('.pl-skills').count()) === 1);
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.join('\n'));
  await h.ctx.close();
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const phone of [false, true]) await run(b, phone);
  await b.close();
  if (state.failed) { console.log(state.failed + ' failed'); process.exit(1); }
  console.log('all Science Labs home and challenge e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
