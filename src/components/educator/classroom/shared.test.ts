import { describe, expect, it } from 'vitest'
import { blank, commonWrong, problem, reteach, toDraft, toPayload, type Question } from './shared'

const q = (o: Partial<Question> = {}): Question => ({ id: 'q1', kind: 'choice', prompt: '1/2 + 1/4 = ?', marks: 2, options: [{ id: 'A', text: '2/6' }, { id: 'B', text: '3/4' }, { id: 'C', text: '1/8' }], answer: 'B', tolerance: 0, explanation: 'Use quarters.', option_notes: { A: 'Added tops and bottoms.' }, ...o })

describe('class work questions', () => {
  it('goes to the editor and back without changing', () => {
    const p = toPayload(toDraft(q()))
    expect(p).toMatchObject({ kind: 'choice', options: ['2/6', '3/4', '1/8'], answer: 'B', marks: 2, option_notes: { A: 'Added tops and bottoms.' } })
    expect(toPayload(toDraft(q({ kind: 'number', options: [], answer: '-0.75', tolerance: 0.01, option_notes: {} })))).toMatchObject({ answer: '-0.75', tolerance: 0.01 })
  })
  it('says what is missing', () => {
    const d = blank()
    expect(problem(d)).toBe('write the question')
    d.prompt = 'Pick one'; expect(problem(d)).toMatch(/every answer/)
    d.options = [{ text: 'Yes', note: '' }, { text: 'yes ', note: '' }]; expect(problem(d)).toMatch(/the same/)
    d.options[1].text = 'No'; expect(problem(d)).toMatch(/correct answer/)
    d.correct = 1; expect(problem(d)).toBeNull()
    expect(problem({ ...blank('number'), prompt: 'How many?', answer: 'lots' })).toMatch(/number/)
    expect(problem({ ...blank('number'), prompt: 'How many?', answer: '0,5' })).toBeNull()
    expect(problem({ ...blank('written'), prompt: 'Explain.', marks: '0' })).toMatch(/marks/)
  })
  it('does not attach a note to the correct answer', () => {
    const d = toDraft(q()); d.options[1].note = 'This is right'
    expect(toPayload(d).option_notes).toEqual({ A: 'Added tops and bottoms.' })
  })
})
describe('results', () => {
  it('names a common wrong answer only when two or more chose it', () => {
    expect(commonWrong(q(), { question_id: 'q1', answered: 5, full: 1, chosen: { A: 3, B: 1, C: 1 } })).toMatchObject({ count: 3, note: 'Added tops and bottoms.' })
    expect(commonWrong(q(), { question_id: 'q1', answered: 2, full: 1, chosen: { A: 1, B: 1, C: 0 } })).toBeNull()
  })
  it('lists what to teach again, hardest first, and ignores unmarked questions', () => {
    const qs = [q(), q({ id: 'q2' }), q({ id: 'q3' }), q({ id: 'q4' })]
    const items = [{ question_id: 'q1', answered: 10, full: 4, chosen: null }, { question_id: 'q2', answered: 10, full: 1, chosen: null }, { question_id: 'q3', answered: 0, full: 0, chosen: null }, { question_id: 'q4', answered: 10, full: 5, chosen: null }]
    expect(reteach(qs, items).map(x => x.n)).toEqual([2, 1])
  })
})
