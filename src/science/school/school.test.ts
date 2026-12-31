import { describe, expect, it } from 'vitest';
import { LINEAR_LIST } from '../../physicslab/learning/registry';
import { replayWith } from '../../physicslab/learning/experiment';
import { benchHash, checkScience } from '../../physicslab/learning/verify';
import { lessonPlan, timings } from './lessonPlan';
import { MODULES } from './training';
import { standing, type Task } from './tasks';
import { totals, type School } from './RegionScience';
import { needSupport } from './TeachScience';
import * as server from '../../../supabase/functions/_shared/science/engine.js';

/** Presses the first offered actions a few times, like a learner trying things. */
function tryOut(id: string, seed: number) { const e = LINEAR_LIST.find((x) => x.id === id)!; const actions: unknown[] = [...(e.opening ?? [])]; let s = replayWith(e, seed, actions); for (let i = 0; i < 12; i++) { const list = e.actions(s); if (!list.length) break; const a = list[(i * 5 + seed) % list.length], act = a.build(a.amount?.initial ?? 0); actions.push(act); s = e.step(s, act).state; } return { e, s, actions }; }

describe('work for a teacher', () => {
  it('the server copy sees the same bench and gives the same marks as the device, for every practical', () => {
    for (const { id } of LINEAR_LIST) { const { e, s, actions } = tryOut(id, 11), i = { experimentId: id, seed: 11, actions: JSON.parse(JSON.stringify(actions)), answer: 1.5, hash: benchHash(s) }, r = server.checkScience(i); if (!r.ok) throw new Error(`${id}: ${r.reason}`); expect(r, id).toEqual(checkScience(i)); expect(r.rubric.map((q) => q.awarded), id).toEqual(e.rubric(s, 1.5).map((q) => q.awarded)); expect(r.max).toBeGreaterThan(0); }
  });
  it('changed work is refused, whatever was changed', () => {
    const { s, actions } = tryOut('PL-05', 3), base = { experimentId: 'PL-05', seed: 3, actions, answer: null, hash: benchHash(s) };
    if (s.measurements.length) expect(checkScience({ ...base, seed: 4 }).ok).toBe(false);
    expect(checkScience({ ...base, hash: 'f'.repeat(16) }).ok).toBe(false); expect(checkScience({ ...base, actions: [{ nope: 1 }] }).ok).toBe(false); expect(checkScience({ ...base, experimentId: 'PL-99' }).ok).toBe(false);
  });
  it('knows where a task stands', () => {
    const t = { id: 'a', opens_at: '2027-01-10T00:00:00Z', closes_at: '2027-01-20T00:00:00Z', status: null } as Task, now = (d: string) => Date.parse(`2027-01-${d}T00:00:00Z`), mine = { submittedAt: undefined } as never, done = { submittedAt: 'x' } as never, sent = { submittedAt: 'x', sent: {} } as never;
    expect([standing(t, null, now('01')), standing(t, null, now('12')), standing(t, mine, now('12')), standing(t, done, now('12')), standing(t, sent, now('12')), standing(t, null, now('25')), standing(t, mine, now('25')), standing(t, done, now('25'))]).toEqual(['soon', 'open', 'working', 'waiting', 'done', 'closed', 'working', 'waiting']);
    expect(standing({ ...t, status: 'verified' }, null, now('12'))).toBe('done');
  });
});
describe('teaching tools', () => {
  it('writes a full lesson plan for every practical', () => { for (const e of LINEAR_LIST) { const p = lessonPlan(e.id, 45, 'groups')!; expect(p, e.id).toBeTruthy(); for (const h of ['Plan of the lesson', 'Wrong ideas to listen for', 'Questions, with answers']) { const s = p.sections.find((x) => x.h === h)!; expect((s.table?.rows ?? s.list ?? []).length, `${e.id} ${h}`).toBeGreaterThan(0); } expect(JSON.stringify(p), e.id).not.toMatch(/undefined|NaN|\. \.|\.\./); expect(p.note).toMatch(/has not been approved/); } });
  it('lesson times add up', () => { for (const m of [30, 35, 40, 45, 60, 90]) { const t = timings(m); expect(t.reduce((a, b) => a + b, 0)).toBe(m); expect(Math.min(...t)).toBeGreaterThan(2); } });
  it('training questions have one marked answer each', () => { for (const m of MODULES) for (const q of m.check) { expect(q.options[q.answer], m.id).toBeTruthy(); expect(new Set(q.options).size).toBe(q.options.length); } });
  it('lists a learner for support only with a stated reason', () => { const l = { name: 'A', learner_user_id: '1', handed_in: 1, overdue: 0, average: 60 }; expect(needSupport(l)).toBeNull(); expect(needSupport({ ...l, overdue: 2 })).toBe('2 pieces of work not handed in'); expect(needSupport({ ...l, average: 40 })).toMatch(/40%/); expect(needSupport({ ...l, average: null })).toBeNull(); });
});
describe('district view', () => { it('adds only what is shown', () => { const s = (o: Partial<School>): School => ({ name: 'S', province: 'Limpopo', district: 'D', laboratory: 'none', electricity: 'reliable', internet: 'none', learner_devices: 1, updated_at: '', learners: null, active_learners: null, assigned: null, handed_in: null, average: null, educators: 2, educators_trained: 1, ...o }); expect(totals([s({}), s({ active_learners: 12, assigned: 20, handed_in: 10, laboratory: 'full', internet: 'reliable' })])).toEqual({ schools: 2, noLab: 1, noNet: 1, active: 12, activeFrom: 1, handedIn: 50, trained: 2, educators: 4 }); expect(totals([s({})]).handedIn).toBeNull(); }); });
