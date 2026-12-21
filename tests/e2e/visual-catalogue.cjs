// Mocked end-to-end check of all Grades 1–12 catalogue widgets in the reviewer
// panel (blueprint L-02 / L-03). Build with VITE_SUPABASE_URL=https://e2etest.supabase.co,
// serve dist on :4173, then run `node tests/e2e/visual-catalogue.cjs`.
// For every widget, at a 360 px phone width: it opens; every slider changes
// what is drawn or described (no decorative controls); simulations step and
// play; the text-only mode keeps the description; axe reports no serious or
// critical issues; nothing overflows sideways; no script errors.
// Set E2E_SHOTS=<dir> to save a screenshot of each widget for visual review.
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const REF = process.env.E2E_SUPABASE_REF || 'e2etest';
const BASE = (process.env.E2E_BASE_URL || 'http://localhost:4173/').replace(/\/$/, '');
let failed = 0; const expect = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || extra === undefined ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
const UID = '33333333-3333-4333-8333-333333333333';
const session = {access_token:'x.'+Buffer.from(JSON.stringify({sub:UID,exp:4102444800,role:'authenticated'})).toString('base64url')+'.y',token_type:'bearer',expires_in:3600,expires_at:4102444800,refresh_token:'r',user:{id:UID,email:'reviewer@test.invalid',user_metadata:{display_name:'Test Reviewer',onboarding:{version:1,completed_at:'2026-01-01T00:00:00Z'}},app_metadata:{},aud:'authenticated',created_at:'2026-01-01T00:00:00Z'}};
const items = ['accuracy','terminology','labels_units','grade_fit','curriculum_ref','not_misleading','accessibility','fallback'];

async function axe(p, selector) {
 if (!(await p.evaluate(() => !!window.axe))) await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
 return p.evaluate(async sel => {
  const r = await window.axe.run(document.querySelector(sel), { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] } });
  return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id + ': ' + v.nodes.map(n => n.target.join(' ') + ' ' + (n.any[0]?.message || '')).join(' | '));
 }, selector);
}

(async () => {
 const { CATALOGUE } = await import(pathToFileURL(path.resolve(__dirname, '../../src/visual/catalogue.ts')).href);
 const templates = CATALOGUE.map((m, i) => ({ id: 't-' + i, template_key: m.key, semver: m.version, title: m.title, subject: m.subject, grade_min: m.grades[0], grade_max: m.grades[1],
  review_status: 'draft', assumptions: m.assumptions, bundle_kb: 6, competencies: 0, checklist_items: items, created_by: null, reviews: [] }));
 const b = await chromium.launch(); const errors = []; const chunks = [];
 const p = await b.newPage({ viewport: { width: 360, height: 800 } });
 p.on('pageerror', e => errors.push(e.message));
 p.on('request', r => { if (/\/assets\/visual-/.test(r.url())) chunks.push(r.url()); });
 await p.addInitScript(([s, k]) => { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session, 'sb-' + REF + '-auth-token']);
 await p.route('**/*.supabase.co/**', async route => {
  const req = route.request(); const url = new URL(req.url()).pathname;
  const j = (body, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
  if (url.includes('/auth/v1/user')) return j(session.user);
  if (url.endsWith('/user_roles')) return j([{ role: 'platform_admin', status: 'active' }]);
  if (url.endsWith('/platform_administrators')) return /vnd\.pgrst\.object/.test(req.headers()['accept'] || '') ? j({ user_id: UID }) : j([{ user_id: UID }]);
  if (url.endsWith('/functions/v1/learnora-admin')) return j({dashboard:{educator_verifications:[],publication_reviews:[],guardian_requests:[],institutions:[],refunds:[],safeguarding_cases:[],competency_evidence:[],opportunities:[],knowledge_sources:[]}});
  if (url.endsWith('/rpc/list_visual_templates_for_review')) return j(templates);
  return j([]);
 });
 await p.goto(BASE + '/admin/admin', { waitUntil: 'networkidle' });
 await p.getByText('Visual widget review').waitFor({ timeout: 20000 }).catch(() => {});
 expect(`all ${CATALOGUE.length} catalogue widgets listed`, (await p.locator('article.admin-row').count()) >= CATALOGUE.length);
 expect('no widget code downloaded before a preview is opened', chunks.length === 0, chunks);

 // Filters narrow the list by subject and grade.
 const subjectSel = p.locator('select:has(option[value="life_sciences"])').last(), gradeSel = p.locator('select:has(option:text-is("All grades"))').last();
 await subjectSel.selectOption('geography');
 expect('subject filter shows only geography', (await p.locator('article.admin-row').count()) === CATALOGUE.filter(m => m.subject === 'geography').length);
 await subjectSel.selectOption(''); await gradeSel.selectOption('1');
 expect('grade filter: Grade 1 widgets only', (await p.locator('article.admin-row').count()) === CATALOGUE.filter(m => m.grades[0] <= 1 && 1 <= m.grades[1]).length);
 await gradeSel.selectOption('0');

 const state = () => p.evaluate(() => { const v = document.querySelector('.vw'); return (v.querySelector('svg.vw-stage')?.innerHTML || '') + '|' + (v.querySelector('.vw-features')?.textContent || '') + '|' + v.querySelector('.vw-describe').textContent + '|' + (v.querySelector('[role=alert]')?.textContent || ''); });
 for (const m of CATALOGUE) {
  const row = p.locator('article.admin-row', { hasText: m.key });
  await row.getByRole('button', { name: 'Open preview and review' }).click();
  await p.locator('.vw').waitFor({ timeout: 10000 });
  const name = m.key;
  expect(`${name}: opens with its title and "not yet checked against CAPS"`, (await p.locator('.vw .vw-equation').innerText()) === m.title && /not yet checked against CAPS/.test(await p.locator('.vw').innerText()));
  expect(`${name}: picture has a text alternative`, ((await p.locator('.vw svg.vw-stage').getAttribute('aria-label')) || '').length > 10);
  const sliders = p.locator('.vw input[type=range]');
  const n = await sliders.count();
  const dead = [];
  for (let i = 0; i < n; i++) {
   const s = sliders.nth(i); const before = await state();
   const [v, max] = await s.evaluate(el => [Number(el.value), Number(el.max)]);
   await s.focus(); await s.press(v < max ? 'End' : 'Home');
   if ((await state()) === before) dead.push(await s.evaluate(el => el.closest('label').textContent));
   await p.getByRole('button', { name: 'Reset' }).click();
  }
  expect(`${name}: all ${n} controls change the picture or description`, n === Object.keys(m.params).length && dead.length === 0, dead);
  if (m.time) {
   const t = () => sliders.nth(Object.keys(m.params).indexOf(m.time)).inputValue();
   const t0 = await t(); await p.getByRole('button', { name: 'Step forward' }).click(); const t1 = await t();
   await p.getByRole('button', { name: 'Play' }).click(); await p.waitForTimeout(500);
   const playingLive = await p.locator('.vw-describe').getAttribute('aria-live');
   await p.getByRole('button', { name: 'Pause' }).click(); const t2 = await t();
   expect(`${name}: step and play move time forward; live region quiet while playing`, Number(t1) > Number(t0) && Number(t2) > Number(t1) && playingLive === 'off', [t0, t1, t2, playingLive]);
   await p.getByRole('button', { name: 'Reset' }).click();
  }
  const ov = await p.evaluate(() => { const v = document.querySelector('.vw'); return { sw: v.scrollWidth, cw: v.clientWidth, right: v.getBoundingClientRect().right, vw: window.innerWidth }; });
  expect(`${name}: fits a 360 px screen`, ov.sw <= ov.cw + 1 && ov.right <= ov.vw + 1, ov);
  if (process.env.E2E_SHOTS) await p.locator('.vw').screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` });
  const a = await axe(p, '.vw'); expect(`${name}: axe finds no serious/critical issues`, a.length === 0, a);
  await p.getByLabel('Text only (no picture)').check();
  expect(`${name}: text-only mode keeps the description`, (await p.locator('.vw svg.vw-stage').count()) === 0 && (await p.locator('.vw-describe').innerText()).length > 10);
  await row.getByRole('button', { name: 'Close' }).click();
 }
 expect('each widget downloads only when opened (one chunk each)', new Set(chunks.filter(u => /visual-(?!EquationBalance|Quadratic)/.test(u))).size >= CATALOGUE.length, chunks.length);
 expect('no script errors', errors.length === 0, errors);
 await b.close();
 console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
 process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
