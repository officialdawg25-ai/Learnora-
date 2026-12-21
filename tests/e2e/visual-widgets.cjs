// Mocked end-to-end check of the visual widget review panel (blueprint L-02).
// All Supabase traffic is intercepted. Build with
// VITE_SUPABASE_URL=https://e2etest.supabase.co, serve dist on :4173, then run
// `node tests/e2e/visual-widgets.cjs`. Exits non-zero on any failed expectation.
// Checks: widgets are not downloaded until a reviewer opens a preview; every
// control changes what is shown; axe reports no serious or critical issues;
// no sideways scrolling at 360 px; the review sends a complete checklist.
const { chromium } = require('playwright');
const REF = process.env.E2E_SUPABASE_REF || 'e2etest';
const BASE = (process.env.E2E_BASE_URL || 'http://localhost:4173/').replace(/\/$/, '');
let failed = 0; const expect = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || extra === undefined ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
const UID = '33333333-3333-4333-8333-333333333333';
const session = {access_token:'x.'+Buffer.from(JSON.stringify({sub:UID,exp:4102444800,role:'authenticated'})).toString('base64url')+'.y',token_type:'bearer',expires_in:3600,expires_at:4102444800,refresh_token:'r',user:{id:UID,email:'reviewer@test.invalid',user_metadata:{display_name:'Test Reviewer',onboarding:{version:1,completed_at:'2026-01-01T00:00:00Z'}},app_metadata:{},aud:'authenticated',created_at:'2026-01-01T00:00:00Z'}};
const items = ['accuracy','terminology','labels_units','grade_fit','curriculum_ref','not_misleading','accessibility','fallback'];
const templates = [
 {id:'t-eq',template_key:'math.equation_balance',semver:'0.1.0',review_status:'draft',assumptions:['Linear equations'],bundle_kb:6,competencies:0,checklist_items:items,created_by:null,reviews:[]},
 {id:'t-qd',template_key:'math.quadratic_transformer',semver:'0.1.0',review_status:'draft',assumptions:['Form y = a(x + p)² + q'],bundle_kb:6,competencies:0,checklist_items:items,created_by:null,reviews:[]}];
const reviews = []; const chunks = [];

async function axe(p, selector) {
 await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
 return p.evaluate(async sel => {
  const r = await window.axe.run(document.querySelector(sel), { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] } });
  return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id + ': ' + v.nodes.map(n => n.target.join(' ') + ' ' + (n.any[0]?.message || '')).join(' | '));
 }, selector);
}

(async () => {
 const b = await chromium.launch(); const errors = [];
 const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
 p.on('pageerror', e => errors.push(e.message));
 p.on('request', r => { if (/\/assets\/visual-/.test(r.url())) chunks.push(r.url()); });
 await p.addInitScript(([s, k]) => { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session, 'sb-' + REF + '-auth-token']);
 await p.route('**/*.supabase.co/**', async route => {
  const req = route.request(); const path = new URL(req.url()).pathname;
  const j = (body, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
  if (path.includes('/auth/v1/user')) return j(session.user);
  if (path.endsWith('/user_roles')) return j([{ role: 'platform_admin', status: 'active' }]);
  if (path.endsWith('/platform_administrators')) return /vnd\.pgrst\.object/.test(req.headers()['accept'] || '') ? j({ user_id: UID }) : j([{ user_id: UID }]);
  if (path.endsWith('/functions/v1/learnora-admin')) return j({dashboard:{educator_verifications:[],publication_reviews:[],guardian_requests:[],institutions:[],refunds:[],safeguarding_cases:[],competency_evidence:[],opportunities:[],knowledge_sources:[]}});
  if (path.endsWith('/rpc/list_visual_templates_for_review')) return j(templates);
  if (path.endsWith('/rpc/review_visual_template')) { reviews.push(JSON.parse(req.postData() || '{}')); return j({ template_id: 't-eq', review_status: 'approved' }); }
  return j([]);
 });
 await p.goto(BASE + '/admin/admin', { waitUntil: 'networkidle' });
 await p.getByText('Visual widget review').waitFor({ timeout: 20000 }).catch(() => {});
 const main = () => p.innerText('main');
 expect('review panel listed', /Visual widget review/.test(await main()) && /math\.equation_balance/.test(await main()) && /math\.quadratic_transformer/.test(await main()));
 expect('widgets not downloaded before a preview is opened', chunks.length === 0, chunks);

 // ---- Equation balance ----
 await p.getByRole('button', { name: 'Open preview and review' }).first().click();
 await p.waitForSelector('.vw');
 expect('equation widget chunk loads on demand', chunks.some(u => /visual-EquationBalance/.test(u)) && !chunks.some(u => /visual-Quadratic/.test(u)), chunks);
 const eq = () => p.locator('.vw-equation').innerText();
 expect('starts at 2x + 3 = 11', (await eq()) === '2x + 3 = 11');
 expect('provenance: not an official DBE illustration', /Not an official DBE illustration/.test(await main()) && /Awaiting specialist review/.test(await main()));
 const op = p.locator('.vw select').first(); const val = p.getByRole('textbox', { name: 'Value', exact: true });
 await op.selectOption('subtract'); await val.fill('3'); await p.getByRole('button', { name: 'Apply to both sides' }).click();
 expect('subtract 3 from both sides -> 2x = 8', (await eq()) === '2x = 8');
 await op.selectOption('multiply'); await val.fill('0'); await p.getByRole('button', { name: 'Apply to both sides' }).click();
 expect('multiply by 0 refused with a reason', (await eq()) === '2x = 8' && /answer is lost/.test(await p.getByRole('alert').innerText()));
 await val.fill('abc'); await p.getByRole('button', { name: 'Apply to both sides' }).click();
 expect('non-number refused', /Type a number/.test(await p.getByRole('alert').innerText()));
 await op.selectOption('divide'); await val.fill('2'); await val.press('Enter');
 expect('divide by 2 (Enter key) -> x = 4, solved', (await eq()) === 'x = 4' && /Solved: x = 4/.test(await main()));
 expect('controls disabled once solved', await p.getByRole('button', { name: 'Apply to both sides' }).isDisabled());
 await p.getByRole('button', { name: 'Undo last step' }).click();
 expect('undo returns to 2x = 8', (await eq()) === '2x = 8');
 const slider = p.getByLabel(/Try a value for x/);
 await slider.focus(); for (let i = 0; i < 8; i++) await slider.press('ArrowRight');
 expect('trial slider by keyboard: x = 4 balances', /With x = 4, both pans are 8/.test(await main()));
 await slider.press('ArrowRight');
 expect('trial x = 9/2 tips the left pan', /left pan is 9 and the right pan is 8: the left pan is heavier/.test(await main()));
 expect('picture shown by default', await p.locator('svg.vw-stage').count() === 1);
 if (process.env.E2E_SHOTS) await p.locator('.vw').screenshot({ path: process.env.E2E_SHOTS + '/equation-desktop.png' });
 const a1 = await axe(p, '.vw'); expect('axe: equation widget has no serious/critical issues', a1.length === 0, a1);
 await p.getByLabel('Text only (no picture)').check();
 expect('text-only mode hides the picture but keeps the description', await p.locator('svg.vw-stage').count() === 0 && /The scale shows 2x = 8/.test(await main()));

 // ---- Review submission ----
 const approve = p.getByRole('button', { name: 'Approve' });
 expect('approve disabled until checklist and source', await approve.isDisabled());
 for (const box of await p.locator('fieldset.form-stack input[type=checkbox]').all()) await box.check();
 expect('approve still needs a source', await approve.isDisabled());
 await p.getByLabel('Source you checked against (required)').fill('CI test source');
 await approve.click(); await p.waitForTimeout(600);
 const sent = reviews[0] || {};
 expect('review sends the full checklist and source', sent.p_template === 't-eq' && sent.p_decision === 'approve' && sent.p_cited_source === 'CI test source' && items.every(i => sent.p_checklist?.[i] === true), sent);

 // ---- Quadratic transformer ----
 await p.getByRole('button', { name: 'Open preview and review' }).nth(1).click();
 await p.waitForSelector('.vw');
 const qeq = () => p.locator('.vw-equation').innerText();
 expect('quadratic starts at y = 2(x - 1)² - 8', (await qeq()) === 'y = 2(x - 1)² - 8');
 let txt = await main();
 expect('exact features shown', /\(1; -8\), a minimum/.test(txt) && /x = 1/.test(txt) && /\(0; -6\)/.test(txt) && /\(-1; 0\) and \(3; 0\)/.test(txt));
 const q = p.getByLabel(/q: shift up or down/); await q.focus(); await q.press('ArrowRight');
 expect('q slider by keyboard changes the graph', (await qeq()) === 'y = 2(x - 1)² - 15/2' && /√\(15\/4\)/.test(await main()));
 const pp = p.getByLabel(/p: shift left or right/); await pp.fill('3');
 expect('p slider changes the shift', (await qeq()) === 'y = 2(x + 3)² - 15/2' && /shifted left by 3/.test(await main()));
 const a = p.getByLabel(/a: stretch and reflection/); await a.fill('-0.5');
 expect('a slider reflects and compresses', /reflected in the x-axis, compressed vertically by a factor of 1\/2/.test(await main()) && /a maximum/.test(await main()));
 await a.fill('0');
 expect('a = 0 explained, no curve drawn', /a cannot be 0/.test(await p.getByRole('alert').innerText()) && await p.locator('svg.vw-stage path[stroke="#2f5d7c"]').count() === 0);
 await p.getByRole('button', { name: 'Reset' }).click();
 expect('reset restores the preset', (await qeq()) === 'y = 2(x - 1)² - 8');
 const before = await p.locator('svg.vw-stage path').count();
 await p.getByLabel('Show y = x² for comparison').uncheck();
 expect('comparison curve toggles', await p.locator('svg.vw-stage path').count() === before - 1);
 const a2 = await axe(p, '.vw'); expect('axe: quadratic widget has no serious/critical issues', a2.length === 0, a2);
 if (process.env.E2E_SHOTS) await p.locator('.vw').screenshot({ path: process.env.E2E_SHOTS + '/quadratic-desktop.png' });

 // ---- Small phone ----
 await p.setViewportSize({ width: 360, height: 780 }); await p.waitForTimeout(400);
 const overflow = await p.evaluate(() => [...document.querySelectorAll('.vw')].map(el => el.scrollWidth - el.clientWidth));
 expect('no sideways scrolling at 360 px', overflow.every(d => d <= 1), overflow);
 if (process.env.E2E_SHOTS) await p.locator('.vw').screenshot({ path: process.env.E2E_SHOTS + '/quadratic-phone.png' });

 expect('no page errors', errors.length === 0, errors);
 await b.close(); process.exit(failed ? 1 : 0);
})();
