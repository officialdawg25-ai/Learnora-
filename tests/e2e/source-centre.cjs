// The Source Intelligence Centre, with the database's recorded answers (artificial documents, see the fixture's note).
const { chromium } = require('playwright');
const { open, expect, state } = require('./lib/physicslab-ui.cjs');
const F = require('./fixtures/sources.json'), SHOTS = process.env.E2E_SHOTS || '', UID = '11111111-1111-4111-8111-111111111111';
const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
const base = (path, req) => path.endsWith('/platform_administrators') ? (/pgrst\.object/.test(req.headers().accept || '') ? { user_id: UID } : [{ user_id: UID }]) : path.endsWith('/learnora-admin') ? { dashboard: Object.fromEntries(['educator_verifications', 'publication_reviews', 'guardian_requests', 'institutions', 'refunds', 'safeguarding_cases', 'competency_evidence', 'opportunities', 'knowledge_sources'].map((k) => [k, []])) } : undefined;
(async () => {
  const b = await chromium.launch();
  for (const phone of [!!process.env.E2E_PHONE]) {
    const tag = phone ? 'phone' : 'desktop', calls = [];
    const mock = { role: 'platform_admin', reply: (path, req) => {
      const x = base(path, req); if (x) return x; const name = path.split('/rpc/')[1]; if (!name?.startsWith('leie_')) return undefined;
      const a = req.postDataJSON() ?? {}; calls.push([name, a]);
      if (name === 'leie_document') return a.p_document === F.memo.document.id ? F.memo : F.leie_document;
      if (name === 'leie_decide_version') return { status: 'published', text_access: 'link_only' };
      if (name === 'leie_documents' && a.p_filter?.subject === 'history') return { total: 0, rows: [] };
      if (name === 'leie_save_terms') return { documents_updated: 1 };
      return F[name] ?? {};
    } };
    const h = await open(b, phone, 'Administration', {}, mock), p = h.p, last = (n) => calls.filter((c) => c[0] === n).at(-1)?.[1], tab = async (n) => { await p.getByRole('tab', { name: n }).click(); await p.waitForTimeout(500); };
    p.setDefaultTimeout(20000);
    await p.getByRole('button', { name: 'Source Intelligence Centre' }).click(); await p.waitForSelector('.sic-figures');
    const o = await p.locator('#sic-panel').innerText();
    expect(`${tag}: figures are the database's own`, o.includes(`${F.leie_overview.sources_connected} of ${F.leie_overview.sources_registered}`) && o.includes(String(F.leie_overview.awaiting_verification))); await shot(p, tag + '-overview'); await h.axe('overview', tag);
    await tab('Sources'); const s = await p.locator('#sic-panel').innerText();
    expect(`${tag}: an unchecked source says so`, (s.match(/Never checked/g) || []).length === 8 && (s.match(/not reviewed yet/g) || []).length === 7); await shot(p, tag + '-sources'); await h.axe('sources', tag);
    await p.getByRole('button', { name: /Check now.*Test papers/ }).click(); await p.waitForTimeout(300); expect(`${tag}: check now asks the database`, last('leie_sync_now')?.p_connector === F.leie_sources.flatMap((x) => x.connectors).find((c) => c.name === 'Test papers').id);
    await p.locator('.sic-terms summary').last().click(); await p.getByRole('button', { name: 'Record terms for Test source' }).click(); await p.getByLabel('Letting the AI quote the text').selectOption('permitted'); await p.getByLabel('What the terms or the written permission say').fill('Written permission for this test'); await p.getByRole('button', { name: 'Save terms' }).click(); await p.waitForTimeout(300);
    expect(`${tag}: terms are saved as chosen`, last('leie_save_terms')?.p_terms.ai_grounding === 'permitted' && last('leie_save_terms').p_terms.download === 'unknown');
    await tab('Documents'); await p.getByLabel('Subject').selectOption('history'); await p.waitForTimeout(400); expect(`${tag}: filters reach the database, and an empty result is said`, last('leie_documents').p_filter.subject === 'history' && /No document matches/.test(await p.locator('#sic-panel').innerText()));
    await tab(/Verification/); expect(`${tag}: verification shows confidence`, last('leie_documents').p_filter.state === 'validation_pending' && /\d+%/.test(await p.locator('.sic-table').innerText())); await shot(p, tag + '-verify'); await h.axe('verification', tag);
    await p.getByRole('button', { name: F.leie_document.document.title }).first().click(); await p.waitForSelector('.sic-decide');
    expect(`${tag}: approval waits until the cautions are read`, await p.getByRole('button', { name: 'Approve' }).isDisabled()); await p.getByRole('button', { name: 'Compare with version 1' }).click(); await p.waitForSelector('.sic-diff'); expect(`${tag}: the comparison shows before and now`, /150 marks[\s\S]*140 marks/.test(await p.locator('.sic-diff').innerText())); await shot(p, tag + '-document'); await h.axe('document', tag);
    await p.getByLabel('I have read these and checked the original').check(); await p.getByLabel(/What you checked/).fill('Compared page by page.'); await p.getByRole('button', { name: 'Approve' }).click(); await p.waitForTimeout(500);
    const d = last('leie_decide_version'); expect(`${tag}: the decision carries the version, note and acknowledgement`, d.p_version === F.leie_document.version.id && d.p_acknowledged === true && d.p_note === 'Compared page by page.');
    await tab('Processing'); await p.getByRole('button', { name: 'Try again' }).first().click(); await p.waitForTimeout(300); expect(`${tag}: a stopped job shows why and can be tried again`, /damaged/.test(await p.locator('#sic-panel').innerText()) && F.leie_jobs.rows.some((j) => j.id === last('leie_retry_job').p_job)); await h.axe('processing', tag);
    await tab('Curriculum changes'); expect(`${tag}: a change says what it affects`, /Critical[\s\S]*/.test(await p.locator('#sic-panel').innerText()) && /Mathematics/.test(await p.locator('#sic-panel').innerText())); await shot(p, tag + '-changes'); await h.axe('changes', tag);
    await tab('Activity'); expect(`${tag}: no cost is invented`, /Costs are not shown/.test(await p.locator('#sic-panel').innerText())); await h.axe('activity', tag);
    expect(`${tag}: nothing is wider than the screen`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors); await h.ctx.close();
  }
  const h = await open(b, false, 'Administration', {}, { role: 'platform_admin', reply: (path, req) => base(path, req) ?? (path.includes('/rpc/leie_') ? { missing: true } : undefined) });
  await h.p.getByRole('button', { name: 'Source Intelligence Centre' }).click(); await h.p.waitForSelector('.sic-note'); const t = await h.p.locator('.sic').innerText(); expect('before the database part exists, it says it is not switched on', /Not switched on yet/.test(t) && !/Connected/.test(t));
  await b.close(); if (state.failed) { console.log(state.failed + ' failed'); process.exit(1); } console.log('Source centre checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
