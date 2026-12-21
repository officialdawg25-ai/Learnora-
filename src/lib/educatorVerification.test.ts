import { describe, expect, it } from 'vitest'
import { CATEGORIES, PLANS, itemState, planProgress, requirementNote } from './educatorVerification'

describe('educator verification plans', () => {
  it('has a plan for every category the database allows, each with proof of identity', () => {
    expect(CATEGORIES.map(c => c.id).sort()).toEqual(Object.keys(PLANS).sort())
    for (const plan of Object.values(PLANS)) expect(plan.some(r => r.id === 'identity' && r.required)).toBe(true)
  })
  it('asks SACE-registered educators for their SACE number, and tutors for more independent evidence', () => {
    const sace = PLANS.registered_educator.find(r => r.id === 'sace')!
    expect(sace.required && sace.referenceRequired && sace.types).toEqual(['sace_registration'])
    const tutorRequired = PLANS.private_tutor.filter(r => r.required).map(r => r.id)
    expect(tutorRequired).toEqual(['identity', 'qualification', 'reference'])
    expect(PLANS.private_tutor.some(r => r.types.includes('sace_registration'))).toBe(false)
  })
  it('requires an expiry date where the document is time-limited', () => {
    expect(PLANS.provisionally_registered_educator.find(r => r.id === 'sace')!.askExpiry).toBe('required')
  })
})

describe('checklist state', () => {
  const id = PLANS.private_tutor[0]
  it('matches a submission tagged with its item', () => {
    expect(itemState(id, [])).toBe('missing')
    expect(itemState(id, [{ credential_type: 'identity_evidence', status: 'pending', notes: requirementNote(id) }])).toBe('pending')
    expect(itemState(id, [{ credential_type: 'identity_evidence', status: 'verified', notes: requirementNote(id) }])).toBe('verified')
    expect(itemState(id, [{ credential_type: 'identity_evidence', status: 'rejected', notes: requirementNote(id) }])).toBe('action')
  })
  it('counts older untagged submissions by document type, and treats expired evidence as needing action', () => {
    expect(itemState(id, [{ credential_type: 'identity_evidence', status: 'pending', notes: null }])).toBe('pending')
    expect(itemState(id, [{ credential_type: 'identity_evidence', status: 'verified', notes: null, expires_at: '2020-01-01' }], '2026-12-21')).toBe('expired')
  })
  it('does not let one item answer another', () => {
    const ref = PLANS.private_tutor.find(r => r.id === 'reference')!
    expect(itemState(ref, [{ credential_type: 'experience_reference', status: 'pending', notes: 'requirement:clearance · Police clearance certificate' }])).toBe('missing')
  })
  it('summarises progress over required items only', () => {
    const plan = PLANS.private_tutor
    const p = planProgress(plan, [{ credential_type: 'identity_evidence', status: 'verified', notes: requirementNote(plan[0]) }, { credential_type: 'other', status: 'pending', notes: requirementNote(plan[3]) }])
    expect(p).toEqual({ required: 3, submitted: 1, verified: 1, needsAction: 0 })
  })
})
