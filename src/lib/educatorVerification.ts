// What each educator category must submit before Learnora's reviewers can approve it.
// Every category needs proof of identity plus evidence a reviewer can check against an issuer.
// Categories without a statutory register (tutors, specialists, facilitators) are asked for more
// independent evidence, not less. This list guides the applicant; the decision stays with a
// human reviewer on the server.

export type CategoryId =
  | 'registered_educator' | 'provisionally_registered_educator' | 'student_educator' | 'private_tutor'
  | 'subject_specialist' | 'learning_facilitator' | 'institution_affiliated_educator' | 'international_educator'

export type Requirement = {
  id: string
  title: string
  why: string
  required: boolean
  /** credential_type values that satisfy this item; the first is used for new submissions. */
  types: string[]
  issuerHint: string
  issuerDefault?: string
  referenceLabel: string
  referencePlaceholder: string
  referenceRequired: boolean
  askExpiry: 'required' | 'optional' | 'no'
}

export type Category = { id: CategoryId; title: string; summary: string; register: string | null }

export const CATEGORIES: Category[] = [
  { id: 'registered_educator', title: 'SACE-registered educator', summary: 'Fully registered with the South African Council for Educators.', register: 'SACE' },
  { id: 'provisionally_registered_educator', title: 'Provisionally registered educator', summary: 'Holding provisional SACE registration.', register: 'SACE' },
  { id: 'student_educator', title: 'Student educator', summary: 'Studying towards a teaching qualification.', register: null },
  { id: 'private_tutor', title: 'Private tutor', summary: 'Tutoring independently, without SACE registration.', register: null },
  { id: 'subject_specialist', title: 'Subject specialist', summary: 'Qualified or certified in the subject you teach.', register: null },
  { id: 'learning_facilitator', title: 'Learning facilitator', summary: 'Accredited to facilitate training or programmes.', register: null },
  { id: 'institution_affiliated_educator', title: 'Institution-affiliated educator', summary: 'Teaching for a school, college or centre.', register: null },
  { id: 'international_educator', title: 'International educator', summary: 'Qualified or registered outside South Africa.', register: null },
]

const identity: Requirement = {
  id: 'identity', title: 'Proof of identity', required: true, types: ['identity_evidence'],
  why: 'Lets reviewers confirm that the credentials below belong to you.',
  issuerHint: 'Department of Home Affairs or passport authority', issuerDefault: 'Department of Home Affairs',
  referenceLabel: 'Last 4 digits of your ID or passport number', referencePlaceholder: 'e.g. 4082', referenceRequired: true, askExpiry: 'optional',
}
const reference = (required: boolean, title = 'Professional reference', why = 'A letter from a school, centre or employer who can confirm your teaching. Reviewers may contact them.'): Requirement => ({
  id: 'reference', title, required, types: ['experience_reference'], why,
  issuerHint: 'School, tutoring centre or employer', referenceLabel: 'Referee name and contact number', referencePlaceholder: 'e.g. Mrs N. Dlamini, 012 345 6789', referenceRequired: required, askExpiry: 'no',
})
const clearance: Requirement = {
  id: 'clearance', title: 'Police clearance certificate', required: false, types: ['other'],
  why: 'Recommended for anyone teaching children one-to-one. Families can be told that it was checked.',
  issuerHint: 'South African Police Service', issuerDefault: 'South African Police Service',
  referenceLabel: 'Certificate reference', referencePlaceholder: 'As printed on the certificate', referenceRequired: false, askExpiry: 'optional',
}

export const PLANS: Record<CategoryId, Requirement[]> = {
  registered_educator: [
    { id: 'sace', title: 'SACE registration certificate', required: true, types: ['sace_registration'], why: 'Reviewers check your number against the SACE register.', issuerHint: 'South African Council for Educators', issuerDefault: 'South African Council for Educators', referenceLabel: 'SACE registration number', referencePlaceholder: 'As shown on your certificate', referenceRequired: true, askExpiry: 'optional' },
    { id: 'qualification', title: 'Teaching qualification', required: true, types: ['teaching_qualification'], why: 'The qualification your registration is based on (B.Ed, PGCE or equivalent).', issuerHint: 'University or college', referenceLabel: 'Qualification or student number', referencePlaceholder: 'Optional', referenceRequired: false, askExpiry: 'no' },
    identity,
  ],
  provisionally_registered_educator: [
    { id: 'sace', title: 'Provisional SACE registration', required: true, types: ['provisional_sace_registration'], why: 'Provisional registration has an end date, so reviewers record it.', issuerHint: 'South African Council for Educators', issuerDefault: 'South African Council for Educators', referenceLabel: 'SACE registration number', referencePlaceholder: 'As shown on your letter', referenceRequired: true, askExpiry: 'required' },
    { id: 'qualification', title: 'Qualification or proof of current studies', required: true, types: ['teaching_qualification', 'academic_qualification'], why: 'Shows the qualification you hold or are completing.', issuerHint: 'University or college', referenceLabel: 'Student or qualification number', referencePlaceholder: 'Optional', referenceRequired: false, askExpiry: 'no' },
    identity,
  ],
  student_educator: [
    { id: 'enrolment', title: 'Proof of registration for a teaching qualification', required: true, types: ['academic_qualification'], why: 'A current registration letter from your university or college.', issuerHint: 'University or college', referenceLabel: 'Student number', referencePlaceholder: 'Your student number', referenceRequired: true, askExpiry: 'required' },
    identity,
    reference(false, 'Teaching practice report or reference', 'From your mentor teacher or teaching-practice school, if you have one.'),
  ],
  private_tutor: [
    identity,
    { id: 'qualification', title: 'Qualification in the subject you tutor', required: true, types: ['academic_qualification', 'teaching_qualification', 'professional_certification'], why: 'A degree, diploma or certificate that covers your subject. A matric certificate alone is not enough.', issuerHint: 'University, college or professional body', referenceLabel: 'Qualification or certificate number', referencePlaceholder: 'If printed on the document', referenceRequired: false, askExpiry: 'no' },
    reference(true, 'Tutoring reference', 'From a school, tutoring centre or employer who can confirm your tutoring. Reviewers may contact them.'),
    clearance,
  ],
  subject_specialist: [
    identity,
    { id: 'qualification', title: 'Subject qualification or certification', required: true, types: ['professional_certification', 'academic_qualification'], why: 'Evidence of expertise in the subject you will teach.', issuerHint: 'University or professional body', referenceLabel: 'Certificate or membership number', referencePlaceholder: 'If applicable', referenceRequired: false, askExpiry: 'optional' },
    reference(false),
    clearance,
  ],
  learning_facilitator: [
    identity,
    { id: 'accreditation', title: 'Facilitator accreditation', required: true, types: ['professional_certification'], why: 'For example ETDP SETA facilitator registration or an equivalent accreditation.', issuerHint: 'SETA or accrediting body', referenceLabel: 'Registration number', referencePlaceholder: 'As shown on your certificate', referenceRequired: true, askExpiry: 'optional' },
    reference(false),
  ],
  institution_affiliated_educator: [
    identity,
    { id: 'affiliation', title: 'Confirmation from your institution', required: true, types: ['experience_reference'], why: 'A letter of appointment or confirmation on the institution’s letterhead. Reviewers may contact the institution.', issuerHint: 'Your school, college or centre', referenceLabel: 'Institution contact person and number', referencePlaceholder: 'e.g. Principal, 015 123 4567', referenceRequired: true, askExpiry: 'no' },
    { id: 'qualification', title: 'Teaching qualification', required: false, types: ['teaching_qualification', 'academic_qualification'], why: 'Optional, but speeds up review.', issuerHint: 'University or college', referenceLabel: 'Qualification number', referencePlaceholder: 'Optional', referenceRequired: false, askExpiry: 'no' },
  ],
  international_educator: [
    identity,
    { id: 'qualification', title: 'Teaching qualification or registration from your country', required: true, types: ['teaching_qualification', 'professional_certification'], why: 'Issued by a university or a national teaching council.', issuerHint: 'University or teaching council', referenceLabel: 'Registration or qualification number', referencePlaceholder: 'If applicable', referenceRequired: false, askExpiry: 'optional' },
    { id: 'evaluation', title: 'SAQA evaluation of a foreign qualification', required: false, types: ['foreign_qualification_evaluation'], why: 'Needed if you will teach South African learners in a regulated setting.', issuerHint: 'SAQA', issuerDefault: 'South African Qualifications Authority', referenceLabel: 'SAQA reference number', referencePlaceholder: 'As on the evaluation certificate', referenceRequired: false, askExpiry: 'no' },
  ],
}

export type SubmissionLike = { credential_type: string; status: string; notes?: string | null; expires_at?: string | null }
export type ItemState = 'missing' | 'pending' | 'verified' | 'action' | 'expired'

/** Note written on each submission so a reviewer (and this checklist) knows which item it answers. */
export const requirementNote = (r: Requirement) => `requirement:${r.id} · ${r.title}`

export function itemState(r: Requirement, submissions: SubmissionLike[], today = new Date().toISOString().slice(0, 10)): ItemState {
  const mine = submissions.filter(s => (s.notes ?? '').startsWith(`requirement:${r.id} `) || (!s.notes?.startsWith('requirement:') && r.types.includes(s.credential_type)))
  if (!mine.length) return 'missing'
  const live = mine.filter(s => !s.expires_at || s.expires_at >= today)
  if (live.some(s => s.status === 'verified')) return 'verified'
  if (live.some(s => s.status === 'pending')) return 'pending'
  if (mine.some(s => s.status === 'more_information_required')) return 'action'
  if (mine.some(s => s.expires_at && s.expires_at < today)) return 'expired'
  return 'action' // only rejected submissions: submit new evidence
}

export function planProgress(plan: Requirement[], submissions: SubmissionLike[]) {
  const req = plan.filter(r => r.required)
  const states = req.map(r => itemState(r, submissions))
  return {
    required: req.length,
    submitted: states.filter(s => s === 'pending' || s === 'verified').length,
    verified: states.filter(s => s === 'verified').length,
    needsAction: states.filter(s => s === 'action' || s === 'expired').length,
  }
}

export const splitList = (v: string) => v.split(',').map(x => x.trim()).filter(Boolean)
