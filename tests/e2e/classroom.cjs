// The educator's classroom and the learner's class work, through the real screens. Set E2E_RPC to the address of a
// bridge to a test database to run the same steps against the real SQL functions in place of the mocked ones.
const { chromium } = require('playwright');
const { open, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');
const phone = !!process.env.E2E_PHONE, size = phone ? 'phone' : 'desktop', BRIDGE = process.env.E2E_RPC;
const C = 'cccccccc-0000-4000-8000-000000000001', FW = 'ffffffff-0000-4000-8000-000000000001', T = 'eeeeeeee-0000-4000-8000-000000000001', iso = (d) => new Date(Date.now() + d * 864e5).toISOString();
const shot = (h, n) => (SHOTS ? h.p.screenshot({ path: `${SHOTS}/class-${size}-${n}.png`, fullPage: true }) : null);
const fits = async (h, n) => expect(`${size}: ${n} fits the screen`, await h.p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1);

/** A small stand-in for the server: one class of three, kept in memory. */
function server() {
  const S = { work: [], subs: {}, register: {}, topic: {} }, me = 'l1', names = { l1: 'Amahle M', l2: 'Bongani K', l3: 'Chanté P' }; let n = 0;
  const row = (w) => ({ id: w.id, title: w.title, status: w.status, opens_at: w.opens_at, closes_at: w.closes_at, topic: w.competency_id ? 'Fractions' : null, follows_id: w.follows_id, questions: w.questions.length, handed_in: Object.keys(S.subs[w.id] ?? {}).length, to_mark: Object.values(S.subs[w.id] ?? {}).filter((s) => s.status === 'to_mark').length, average: null });
  const view = (w) => { const s = S.subs[w.id]?.[me], show = !!s && w.show_answers === 'handed_in'; return { id: w.id, title: w.title, notes: w.notes, links: w.links, closes_at: w.closes_at, show_answers: w.show_answers, answers_shown: show, topic: null, questions: w.questions.map((q) => ({ id: q.id, kind: q.kind, prompt: q.prompt, options: q.options, marks: q.marks, ...(show ? { answer: q.answer, explanation: q.explanation, note: q.option_notes[s.answers[q.id]] ?? null, awarded: s.marks[q.id] ?? null } : {}) })), mine: s ? { ...s, awarded: show ? s.awarded : null } : null }; };
  return { S, fn: {
    class_work_list: () => ({ class_size: 3, work: S.work.map(row).reverse() }),
    class_work_save: ({ p_work, p }) => { const w = S.work.find((x) => x.id === p_work) ?? { id: `aaaaaaaa-0000-4000-8000-00000000000${++n}`, class_id: C, status: 'draft' }; Object.assign(w, p, { questions: p.questions.map((q, i) => ({ tolerance: 0, answer: null, option_notes: {}, ...q, id: `${w.id}-q${i}`, options: (q.options ?? []).map((text, k) => ({ id: 'ABCDEF'[k], text })) })) }); if (!p_work) S.work.push(w); return w.id; },
    class_work_edit: ({ p_work }) => S.work.find((w) => w.id === p_work), class_work_set: ({ p_work, p_opens, p_closes }) => { Object.assign(S.work.find((w) => w.id === p_work), { status: 'set', opens_at: p_opens, closes_at: p_closes }); return null; },
    class_work_results: ({ p_work }) => { const w = S.work.find((x) => x.id === p_work), subs = S.subs[w.id] ?? {}, all = Object.values(subs); return { ...w, before: null, learners: Object.entries(names).map(([id, name]) => ({ learner_user_id: id, name, submission_id: subs[id] ? `${w.id}|${id}` : null, status: subs[id]?.status ?? 'not_handed_in', handed_in_at: subs[id]?.handed_in_at ?? null, awarded: subs[id]?.awarded ?? null, out_of: subs[id]?.out_of ?? null, answers: subs[id]?.answers ?? null, marks: subs[id]?.marks ?? null, feedback: subs[id]?.feedback ?? null })),
      items: w.questions.map((q) => ({ question_id: q.id, answered: all.filter((s) => s.marks[q.id] !== undefined).length, full: all.filter((s) => s.marks[q.id] >= q.marks).length, chosen: q.kind === 'choice' ? Object.fromEntries(q.options.map((o) => [o.id, all.filter((s) => s.answers[q.id] === o.id).length])) : null })) }; },
    class_work_mark: ({ p_submission, p_marks, p_feedback }) => { const [w, l] = p_submission.split('|'), s = S.subs[w][l]; Object.assign(s, { marks: { ...s.marks, ...p_marks }, feedback: p_feedback, status: 'marked' }); s.awarded = Object.values(s.marks).reduce((a, b) => a + b, 0); return { status: 'marked', awarded: s.awarded, out_of: s.out_of, left: 0 }; },
    my_class_work: () => S.work.filter((w) => w.status === 'set').map((w) => { const s = S.subs[w.id]?.[me]; return { ...row(w), class_name: '9A', status: s?.status ?? null, handed_in_at: s?.handed_in_at ?? null, awarded: s?.awarded ?? null, out_of: s?.out_of ?? null }; }),
    my_class_work_open: ({ p_work }) => view(S.work.find((w) => w.id === p_work)),
    class_work_hand_in: ({ p_work, p_answers }, who = me) => { const w = S.work.find((x) => x.id === p_work); S.subs[w.id] ??= {}; if (!S.subs[w.id][who]) { const marks = {}; for (const q of w.questions) { const g = p_answers[q.id] ?? ''; if (q.kind === 'choice') marks[q.id] = g === q.answer ? q.marks : 0; if (q.kind === 'number') marks[q.id] = Math.abs(Number(g.replace(',', '.')) - Number(q.answer)) <= q.tolerance ? q.marks : 0; }
      const wait = w.questions.some((q) => q.kind === 'written'); S.subs[w.id][who] = { status: wait ? 'to_mark' : 'marked', answers: p_answers, marks, awarded: wait ? null : Object.values(marks).reduce((a, b) => a + b, 0), out_of: w.questions.reduce((a, q) => a + q.marks, 0), handed_in_at: iso(0), feedback: null }; } return view(w); },
    class_register: ({ p_date }) => Object.entries(names).map(([id, name]) => ({ learner_user_id: id, name, status: S.register[p_date]?.[id]?.status ?? null, note: S.register[p_date]?.[id]?.note ?? null, absent_30: 0 })),
    class_register_save: ({ p_date, p_rows }) => { S.register[p_date] = Object.fromEntries(p_rows.map((r) => [r.learner_user_id, r])); return p_rows.length; },
    class_topic_plan: () => [{ competency_id: T, code: 'T1', title: 'Fractions', description: null, planned_for: null, taught_on: null, note: '', evidence: 2, secure: 1, ...S.topic }], class_topic_save: (b) => { S.topic = { planned_for: b.p_planned, taught_on: b.p_taught }; return null; },
  } };
}

(async () => {
  const b = await chromium.launch(), srv = server(); let online = true, handed = 0;
  const reply = (role) => async (path, req) => {
    if (!online && path.includes('/rpc/')) return 'abort';
    if (path.endsWith('/class_memberships')) return [{ class_id: C, institution_classes: { id: C, name: '9A', grade_or_level: 'Grade 9' } }];
    if (path.endsWith('/competencies')) return [{ id: T, title: 'Fractions', framework_id: FW, sort_order: 1, competency_frameworks: { name: 'Test curriculum' } }];
    const name = path.split('/rpc/')[1]; if (!name) return undefined; if (name === 'class_work_hand_in') handed++;
    if (BRIDGE && /^(class_|my_class_)/.test(name)) { const r = await fetch(`${BRIDGE}/${role}/${name}`, { method: 'POST', body: req.postData() ?? '{}' }); const x = await r.json(); if (x.error) { console.log(`  database: ${name}: ${x.error}`); return 'abort'; } return x.data; }
    return srv.fn[name] ? srv.fn[name](req.postDataJSON() ?? {}) : undefined;
  };
  // ---- The educator writes and sets work ----
  let h = await open(b, phone, 'My classroom', {}, { role: 'educator', reply: reply('educator') }), p = h.p; const main = () => p.innerText('main'), tab = (n) => p.getByRole('tab', { name: n, exact: true }).click();
  await p.getByText(/Nothing has been set for this class/).waitFor(); await h.axe('an empty classroom', size);
  await p.getByRole('button', { name: 'New class work' }).click(); await p.getByRole('button', { name: 'Set for 9A' }).click(); expect(`${size}: work without a title is refused, in words`, /Give the work a title/.test(await main()));
  await p.getByLabel('Title', { exact: true }).fill('Adding fractions'); await p.getByRole('combobox', { name: 'Topic', exact: true }).selectOption({ label: 'Fractions' }); await p.getByLabel('What to read or do first').fill('Make the parts the same size first.\n1/2 is the same as 2/4.');
  await p.getByLabel('Link title').fill('A page'); await p.getByLabel('Address').fill('http://example.org'); await p.getByRole('button', { name: 'Add link' }).click(); expect(`${size}: an address that is not https is refused`, /starts with https/.test(await main()));
  await p.getByLabel('Address').fill('https://example.org/a'); await p.getByRole('button', { name: 'Add link' }).click();
  const add = async (kind, prompt) => { await p.getByRole('button', { name: 'Add a question' }).click(); const q = p.locator('.cw-question').last(); await q.getByRole('combobox', { name: 'Kind of answer' }).selectOption({ label: kind }); await q.getByLabel('Question', { exact: true }).fill(prompt); return q; };
  let q = await add('Choose an answer', '1/2 + 1/4 = ?'); for (const [k, t] of [['A', '2/6'], ['B', '3/4'], ['C', '1/8']]) await q.getByLabel(`Answer ${k}`, { exact: true }).fill(t); await q.getByRole('button', { name: 'Remove answer D' }).click();
  await p.getByRole('button', { name: 'Save as a draft' }).click(); expect(`${size}: a question without a correct answer is refused`, /Question 1: mark the correct answer/.test(await main()));
  await q.locator('input[type=radio]').nth(1).check(); await q.getByLabel('What answer A shows').fill('This adds the tops and the bottoms.'); await q.getByLabel('Why this is the answer').fill('Change 1/2 to 2/4, then add.');
  q = await add('A number', 'Write 3/4 as a decimal.'); await q.getByLabel('Correct answer').fill('0,75'); q = await add('A written answer', 'Explain why 2/6 cannot be right.'); await q.getByLabel('Marks', { exact: true }).fill('4'); await q.getByLabel('What a good answer includes').fill('2/6 is less than 1/2.');
  await h.axe('writing work', size); await fits(h, 'writing work'); await shot(h, 'write');
  await p.getByRole('button', { name: 'Save as a draft' }).click(); await p.getByText('Draft. Learners cannot see it.').waitFor(); await p.getByRole('button', { name: 'Open the draft Adding fractions' }).click(); await p.locator('.cw-question').nth(2).waitFor();
  expect(`${size}: a draft opens as it was written`, (await p.getByLabel('What answer A shows').inputValue()) === 'This adds the tops and the bottoms.' && (await p.locator('.cw-option').count()) === 3);
  await p.getByRole('button', { name: 'Set for 9A' }).click(); await p.getByText(/Set for 9A\. Each learner has been told/).waitFor(); await p.getByText('0 of 3').waitFor(); expect(`${size}: the class list shows it`, /0 of 3\s*handed in/.test(await main())); await shot(h, 'list');
  // ---- The register ----
  await tab('Register'); await p.getByText(/3 learners not recorded/).waitFor(); await p.locator('.cw-register li').first().getByText('Absent', { exact: true }).click(); await p.getByLabel(/Reason for/).fill('Not known'); await p.getByRole('button', { name: 'Mark the rest present' }).click();
  await h.axe('the register', size); await fits(h, 'the register'); await shot(h, 'register'); await p.getByRole('button', { name: 'Save the register' }).click(); await p.getByText('The register is saved.').waitFor(); await p.locator('.cw-register label.on.absent').waitFor(); expect(`${size}: the saved register comes back`, (await p.locator('.cw-register label.on.present').count()) === 2);
  // ---- Topics ----
  await tab('Topics'); await p.getByText(/0 of 1/).waitFor(); await p.getByLabel('Fractions: taught on').fill(iso(0).slice(0, 10)); await p.getByText(/1 of 1/).waitFor(); await h.axe('topics', size); await fits(h, 'topics'); await shot(h, 'topics');
  await tab('What they understand'); await p.getByRole('button', { name: 'Show insights' }).waitFor(); expect(`${size}: no page errors for the educator`, !h.errors.length); await h.ctx.close();

  // ---- The learner answers, loses the connection, and hands in later ----
  h = await open(b, phone, 'Class work', {}, { reply: reply('learner') }); p = h.p; await p.getByRole('button', { name: 'Open Adding fractions' }).click(); await p.getByText('1/2 is the same as 2/4.').waitFor(); const first = await p.innerText('main');
  expect(`${size}: no answers or reasons before handing in`, !/Change 1\/2 to 2\/4|adds the tops/.test(first)); await p.getByLabel('2/6', { exact: true }).check(); await p.getByPlaceholder('A number').fill('0,75'); await p.locator('.cw textarea').fill('It is smaller than a half.'); await h.axe('answering', size); await fits(h, 'answering'); await shot(h, 'answer');
  await p.getByRole('button', { name: 'Back to class work' }).click(); await p.getByRole('button', { name: 'Open Adding fractions' }).click(); await p.locator('.cw textarea').waitFor(); await p.waitForTimeout(300); expect(`${size}: answers are kept when leaving`, (await p.locator('.cw textarea').inputValue()) === 'It is smaller than a half.');
  online = false; await p.getByRole('button', { name: 'Hand in', exact: true }).click(); await p.getByText(/No connection\. Your answers are saved/).waitFor(); online = true; const before = handed; await p.getByRole('button', { name: 'Back to class work' }).click(); await p.getByText(/was handed in just now/).waitFor(); expect(`${size}: it is handed in once when the connection returns`, handed === before + 1);
  await p.getByRole('button', { name: 'Open Adding fractions' }).click(); await p.getByText('Your teacher will mark this').waitFor(); const after = await p.innerText('main'); expect(`${size}: the mistake and the reason are explained`, /This adds the tops and the bottoms/.test(after) && /The answer is 3\/4/.test(after) && /Change 1\/2 to 2\/4/.test(after)); expect(`${size}: it cannot be handed in again`, (await p.getByRole('button', { name: 'Hand in', exact: true }).count()) === 0);
  await h.axe('the reasons', size); await shot(h, 'reasons'); expect(`${size}: no page errors for the learner`, !h.errors.length); await h.ctx.close();
  // A classmate makes the same mistake, so there is a pattern to see.
  if (BRIDGE) await fetch(`${BRIDGE}/second/hand_in_same`, { method: 'POST', body: '{}' }); else { const w = srv.S.work[0]; srv.fn.class_work_hand_in({ p_work: w.id, p_answers: { [w.questions[0].id]: 'A', [w.questions[1].id]: '0.75' } }, 'l2'); }

  // ---- The educator marks and sees what to teach again ----
  h = await open(b, phone, 'My classroom', {}, { role: 'educator', reply: reply('educator') }); p = h.p; await p.getByRole('button', { name: 'Results of Adding fractions' }).click(); await p.getByText('2 chose “2/6”.').waitFor(); const res = await p.innerText('main');
  expect(`${size}: the common mistake is named`, /0 of 2 got full marks/.test(res) && /This adds the tops and the bottoms/.test(res)); await h.axe('results', size); await fits(h, 'results'); await shot(h, 'results');
  await p.getByRole('button', { name: /^Mark / }).first().click(); await p.getByLabel('Mark for question 3, out of 4').fill('9'); await p.getByRole('button', { name: 'Save', exact: true }).click(); expect(`${size}: a mark above the maximum is refused`, /Question 3: give a mark from 0 to 4/.test(await p.innerText('main')));
  await p.getByLabel('Mark for question 3, out of 4').fill('3'); await p.getByLabel('What was good, and what to do next').fill('Clear. Now show it with a drawing.'); expect(`${size}: the mark error clears once it is corrected`, !(await p.getByText(/give a mark from 0 to 4/).count())); await h.axe('marking', size); await shot(h, 'mark'); await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.getByText(/Marked: 4 of 6/).waitFor(); expect(`${size}: marked`, true);
  await p.getByRole('button', { name: 'Set a follow-up check' }).click(); await p.getByText(/Change the numbers and the wording/).waitFor(); expect(`${size}: a follow-up starts from the same questions`, (await p.locator('.cw-question').count()) === 3 && (await p.getByLabel('Title', { exact: true }).inputValue()) === 'Adding fractions: follow-up');
  await p.getByRole('button', { name: 'Save as a draft' }).click(); await p.getByRole('button', { name: 'Open the draft Adding fractions: follow-up' }).waitFor(); expect(`${size}: no page errors while marking`, !h.errors.length); await h.ctx.close();
  h = await open(b, phone, 'Class work', {}, { reply: reply('learner') }); await h.p.getByRole('button', { name: 'Open Adding fractions' }).click(); await h.p.getByText(/Clear\. Now show it with a drawing\./).waitFor(); expect(`${size}: the learner reads the mark and the feedback`, /4 of 6/.test(await h.p.innerText('main'))); await h.ctx.close();
  // ---- Before the server has it ----
  h = await open(b, phone, 'My classroom', {}, { role: 'educator', reply: async (path, req) => (/\/rpc\/class_/.test(path) ? { missing: true } : reply('educator')(path, req)) }); await h.p.getByText(/not switched on yet/).waitFor(); expect(`${size}: says so when the server does not have it, with no form that cannot work`, (await h.p.getByRole('button', { name: 'New class work' }).count()) === 0); await h.ctx.close();
  await b.close(); console.log(state.failed ? `${state.failed} failed` : 'Classroom: all passed'); process.exit(state.failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
