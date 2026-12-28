// A learner must never lose a finished assessment, and it must not count twice when the connection drops. All Supabase traffic is
// mocked. Build and serve as for mocked-flows.cjs, then run `node tests/e2e/assessment-durability.cjs`.
const { chromium } = require('playwright');
const REF = process.env.E2E_SUPABASE_REF || 'e2etest', BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (name, ok, got) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || got === undefined ? '' : ' ' + JSON.stringify(got))); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r',
  user: { id: UID, email: 'learner@test.invalid', aud: 'authenticated', role: 'authenticated', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, created_at: '2026-01-01' } };
const course = { id: 'c1', academy_id: 'ac1', title: 'Algebra recovery', slug: 'algebra-recovery', summary: 'Basics.', description: '', subject: 'Mathematics', education_level: 'Demo', language_code: 'en', delivery_mode: 'self_paced', access_type: 'free', price_minor: 0, currency: 'ZAR', publication_status: 'published', academies: { name: 'Demo Academy', slug: 'demo' } };
(async () => {
  const b = await chromium.launch(), errors = [];
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); p.on('pageerror', e => errors.push(e.message));
  await p.addInitScript(([s, k]) => { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session, 'sb-' + REF + '-auth-token']);
  const recorded = new Map(), direct = [], synced = []; let mode = 'ok';
  // A stand-in for the server's rule: one attempt for each submission id.
  const record = (id, answers) => { if (!recorded.has(id)) recorded.set(id, { attempt_id: 't' + (recorded.size + 1), attempt_number: recorded.size + 1, status: 'graded', score: 100, feedback: {}, answers }); return recorded.get(id); };
  await p.route('**/*.supabase.co/**', async route => {
    const q = route.request(), path = new URL(q.url()).pathname, j = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(x) });
    const one = q.headers()['accept']?.includes('vnd.pgrst.object'), body = () => JSON.parse(q.postData() || '{}');
    if (path.includes('/auth/v1/user')) return j(session.user);
    if (path.includes('/auth/v1/token')) return j(session);
    if (path.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    if (path.endsWith('/courses')) return j(one ? course : [course]);
    if (path.endsWith('/enrolments')) return j([{ course_id: 'c1' }]);
    if (path.endsWith('/course_modules')) return j([{ id: 'm1', title: 'Foundations', description: null, position: 0 }]);
    if (path.endsWith('/lessons')) return j([{ id: 'l1', module_id: 'm1', title: 'Negative numbers', lesson_type: 'text', content: { body: 'Text.' }, position: 0, estimated_minutes: 10 }]);
    if (path.endsWith('/assessments')) return j([{ id: 'a1', title: 'Practice set', instructions: 'Try these.', assessment_type: 'practice', settings: { attempt_limit: 5 } }]);
    if (path.endsWith('/assessment_questions')) return j([{ id: 'qa', question_type: 'multiple_choice', prompt: 'What is 1 + 1?', options: [{ id: 'a', text: '2' }, { id: 'b', text: '3' }], points: 1, position: 0 }, { id: 'qb', question_type: 'short_answer', prompt: 'Explain.', options: [], points: 1, position: 1 }]);
    if (path.endsWith('/assessment_attempts')) return j([...recorded.values()].map(a => ({ id: a.attempt_id, attempt_number: a.attempt_number, status: a.status, score: a.score, submitted_at: '2026-01-01' })).reverse());
    if (path.endsWith('/rpc/submit_assessment_attempt')) { const x = body(); direct.push(x); if (mode === 'refuse') return j({ message: 'Assessment attempt limit reached' }, 400); const r = record(x.p_submission_id, x.p_answers); return mode === 'drop' ? route.abort('connectionreset') : j(r); }
    if (path.endsWith('/rpc/sync_submit')) { if (mode === 'drop') return route.abort('connectionreset'); const x = body(); synced.push(...x.p_events);
      return j({ results: x.p_events.map(e => mode === 'refuse' ? { id: e.id, status: 'rejected', result: { error: 'Assessment attempt limit reached.' } } : { id: e.id, status: 'applied', result: record(e.payload.submission_id, e.payload.answers) }) }); }
    if (path.endsWith('/rpc/attempt_question_results')) return j({ attempt_id: 't', hidden: true, questions: [] });
    return j(one ? null : []);
  });
  const text = () => p.innerText('main'), note = () => p.getByLabel('b. 3').isChecked();
  const open = async () => { await p.goto(BASE + 'learner/my-learning', { waitUntil: 'load' }); await p.getByRole('button', { name: /Continue learning|Open programme/ }).first().click(); await p.getByRole('button', { name: 'Practice set' }).click(); await p.waitForTimeout(700); };
  const fill = async words => { await p.getByLabel('b. 3').check(); await p.locator('.learner-question textarea').fill(words); await p.waitForTimeout(300); };
  const submit = async () => { await p.getByRole('button', { name: /Submit assessment/ }).click(); await p.waitForTimeout(700); };
  const setOffline = async v => { await p.context().setOffline(v); await p.waitForTimeout(700); };

  await open(); await fill('Because.');
  await p.reload(); await open();
  expect('answers survive the page closing', await note() && await p.locator('.learner-question textarea').inputValue() === 'Because.');
  await setOffline(true); expect('losing the connection keeps the assessment open', await note());
  await setOffline(false); expect('so does getting it back', await note());

  mode = 'drop'; await submit();
  expect('a reply that never arrived: finished work is kept, not an error', /Finished\. Waiting to send/.test(await text()), await text());
  expect('it cannot be submitted again by hand', await p.getByRole('button', { name: /Submit assessment/ }).count() === 0);
  await p.reload(); await open(); expect('still waiting after closing the app', /Finished\. Waiting to send/.test(await text()));
  mode = 'ok'; await setOffline(true); await setOffline(false); await p.waitForTimeout(700);
  expect('sent on reconnecting, under the same id', synced.length === 1 && synced[0].payload.submission_id === direct[0].p_submission_id, { synced, direct });
  expect('one attempt recorded', recorded.size === 1, [...recorded]);
  expect('the learner sees the attempt', /Attempt 1/.test(await text()) && !/Waiting to send/.test(await text()), await text());
  expect('and starts the next one empty', !(await note()));

  await fill('Offline.'); await setOffline(true); await submit(); expect('finished offline: waiting', /Finished\. Waiting to send/.test(await text()));
  mode = 'refuse'; await setOffline(false); await p.waitForTimeout(700);
  expect('refused: the reason and the answers are shown', /not accepted: Assessment attempt limit reached/.test(await text()) && await p.locator('.learner-question textarea').inputValue() === 'Offline.', await text());
  mode = 'ok'; await submit(); expect('and it can be sent again', /Assessment marked|Submission received/.test(await text()) && recorded.size === 2, await text());
  await p.getByRole('button', { name: 'Start another attempt' }).click(); await fill('Third.'); await submit();
  expect('a new attempt has a new id', recorded.size === 3);
  expect('no page errors', errors.length === 0, errors);
  await b.close(); process.exit(failed ? 1 : 0);
})();
