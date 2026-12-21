// Role-specific onboarding. Each account type gets its own short journey that ends on a real
// Learnora screen it can use straight away. Answers are saved to the person's own auth profile
// (user_metadata.onboarding) so the questions are not asked again on another device.
// Nothing here grants access: roles, verification and approvals stay with the server.

export const ONBOARDING_VERSION = 1;

export type Journey = 'learner' | 'parent' | 'educator' | 'institution';
export type Option = { id: string; label: string; hint?: string };
export type Step = { id: string; title: string; lead: string; kind: 'single' | 'multi'; options: Option[]; optional?: boolean };
export type Answers = Record<string, string[]>;
export type Destination = { view: string; tab?: string; title: string; body: string; cta: string; notes: string[] };
export type JourneyDef = { journey: Journey; eyebrow: string; welcome: string; intro: string; steps: Step[] };

type RoleState = { signupIntent?: string | null; activeRoles: string[]; pendingRoles: string[] };

/** Which journey fits this account. The role the person signed up for wins, then the roles the
 *  server has actually recorded. Platform administrators get no onboarding. */
export function journeyFor({ signupIntent, activeRoles, pendingRoles }: RoleState): Journey | null {
  const has = (r: string) => activeRoles.includes(r) || pendingRoles.includes(r);
  const intent = String(signupIntent ?? '');
  if (activeRoles.includes('platform_admin') && !intent) return null;
  if (intent === 'parent' && has('parent_guardian')) return 'parent';
  if (intent === 'educator' && has('educator')) return 'educator';
  if (intent === 'institution' && has('institution')) return 'institution';
  if (intent === 'learner' && has('learner')) return 'learner';
  if (has('parent_guardian')) return 'parent';
  if (has('educator')) return 'educator';
  if (has('institution')) return 'institution';
  if (has('learner')) return 'learner';
  return null;
}

/** True until the person finishes or skips onboarding for the current version. */
export function needsOnboarding(meta: Record<string, unknown> | null | undefined, local?: string | null): boolean {
  const o = (meta?.onboarding ?? null) as { version?: number; completed_at?: string; skipped_at?: string } | null;
  if (o && (o.completed_at || o.skipped_at) && (o.version ?? 0) >= ONBOARDING_VERSION) return false;
  if (local) return false; // finished on this device but the save to the account has not gone through yet
  return true;
}

const PHASES: Option[] = [
  { id: 'foundation', label: 'Foundation Phase', hint: 'Grade R–3' },
  { id: 'intermediate', label: 'Intermediate Phase', hint: 'Grade 4–6' },
  { id: 'senior', label: 'Senior Phase', hint: 'Grade 7–9' },
  { id: 'fet', label: 'FET Phase', hint: 'Grade 10–12' },
  { id: 'post_school', label: 'Post-school or adult learning' },
];
const SUBJECTS: Option[] = [
  { id: 'mathematics', label: 'Mathematics' },
  { id: 'mathematical_literacy', label: 'Mathematical Literacy' },
  { id: 'physical_sciences', label: 'Physical Sciences' },
  { id: 'life_sciences', label: 'Life Sciences' },
  { id: 'english', label: 'English' },
  { id: 'accounting', label: 'Accounting' },
  { id: 'geography', label: 'Geography' },
  { id: 'other', label: 'Something else' },
];

export const JOURNEYS: Record<Journey, JourneyDef> = {
  learner: {
    journey: 'learner', eyebrow: 'FOR LEARNERS', welcome: 'Let’s find where you start.',
    intro: 'Three quick questions so Learnora opens on something useful for you. You can change your mind at any time.',
    steps: [
      { id: 'phase', kind: 'single', title: 'Where are you in your studies?', lead: 'This helps us suggest the right level.', options: PHASES },
      { id: 'subjects', kind: 'multi', title: 'Which subjects matter most right now?', lead: 'Choose as many as you like.', options: SUBJECTS, optional: true },
      { id: 'goal', kind: 'single', title: 'What would help you most first?', lead: 'Pick one. Everything else stays available.', options: [
        { id: 'find_gaps', label: 'Find where I’m stuck', hint: 'A short check that traces gaps back to earlier topics' },
        { id: 'exams', label: 'Prepare for exams', hint: 'Timed practice papers with marking' },
        { id: 'experiments', label: 'Try science experiments', hint: 'ChemLab virtual chemistry lab' },
        { id: 'courses', label: 'Browse courses', hint: 'See what you can learn' },
      ] },
    ],
  },
  parent: {
    journey: 'parent', eyebrow: 'FOR PARENTS & GUARDIANS', welcome: 'Be part of their progress.',
    intro: 'A few questions so your family space shows what you care about. Your child stays in control of what is shared.',
    steps: [
      { id: 'family', kind: 'single', title: 'Who are you supporting?', lead: 'You can add more children later.', options: [
        { id: 'one', label: 'One child' }, { id: 'several', label: 'More than one child' }, { id: 'caregiver', label: 'I’m a guardian or caregiver' },
      ] },
      { id: 'focus', kind: 'multi', title: 'What matters most to you?', lead: 'Choose any that apply.', optional: true, options: [
        { id: 'progress', label: 'Seeing learning progress' }, { id: 'attendance', label: 'Classes and attendance' },
        { id: 'educators', label: 'Hearing from educators' }, { id: 'finance', label: 'Fees and payments' },
      ] },
      { id: 'child_account', kind: 'single', title: 'Does your child already have a Learnora account?', lead: 'This decides how you connect.', options: [
        { id: 'yes', label: 'Yes, they have an account', hint: 'They issue you a one-time code to connect' },
        { id: 'no', label: 'Not yet', hint: 'Create a learner account for them' },
        { id: 'unsure', label: 'I’m not sure' },
      ] },
    ],
  },
  educator: {
    journey: 'educator', eyebrow: 'FOR EDUCATORS', welcome: 'Empower the people who shape tomorrow.',
    intro: 'Tell us how you teach. Learnora verifies educators before Educator Studio opens, so learners know who they are learning from.',
    steps: [
      { id: 'phases', kind: 'multi', title: 'Which phases do you teach?', lead: 'Choose all that apply.', options: PHASES },
      { id: 'subjects', kind: 'multi', title: 'Which subjects do you teach?', lead: 'Choose all that apply.', options: SUBJECTS, optional: true },
      { id: 'setting', kind: 'single', title: 'Where do you teach?', lead: 'This helps us show the right tools.', options: [
        { id: 'school', label: 'At a school' }, { id: 'private', label: 'Privately, as a tutor' },
        { id: 'online', label: 'Online only' }, { id: 'centre', label: 'At a tutoring centre or academy' },
      ] },
    ],
  },
  institution: {
    journey: 'institution', eyebrow: 'FOR INSTITUTIONS', welcome: 'Bring your learning community together.',
    intro: 'A couple of questions about your organisation. Institution workspaces are approved by Learnora before management controls unlock.',
    steps: [
      { id: 'type', kind: 'single', title: 'What kind of organisation are you?', lead: 'Choose the closest match.', options: [
        { id: 'public_school', label: 'Public school' }, { id: 'independent_school', label: 'Independent school' },
        { id: 'tutoring', label: 'Tutoring centre or academy' }, { id: 'college', label: 'College or training provider' },
        { id: 'community', label: 'NGO or community programme' },
      ] },
      { id: 'size', kind: 'single', title: 'Roughly how many learners?', lead: 'An estimate is fine.', options: [
        { id: 'under_100', label: 'Fewer than 100' }, { id: '100_500', label: '100 to 500' },
        { id: '500_1500', label: '500 to 1 500' }, { id: 'over_1500', label: 'More than 1 500' },
      ] },
      { id: 'priorities', kind: 'multi', title: 'What do you want to set up first?', lead: 'Choose any that apply.', optional: true, options: [
        { id: 'classes', label: 'Classes and timetables' }, { id: 'staff', label: 'Educator team' },
        { id: 'families', label: 'Family communication' }, { id: 'reporting', label: 'Progress reporting' },
      ] },
    ],
  },
};

const label = (step: Step | undefined, ids: string[] = []) => ids.map(id => step?.options.find(o => o.id === id)?.label).filter(Boolean) as string[];

/** Where the journey ends: always a screen that exists for this account right now. */
export function destinationFor(journey: Journey, answers: Answers, roles: { activeRoles: string[]; pendingRoles: string[] }): Destination {
  const def = JOURNEYS[journey];
  const step = (id: string) => def.steps.find(s => s.id === id);
  if (journey === 'learner') {
    const goal = answers.goal?.[0];
    const subjects = label(step('subjects'), answers.subjects);
    const notes = subjects.length ? ['Your subjects: ' + subjects.join(', ') + '.'] : [];
    if (goal === 'exams') return { view: 'exam-practice', title: 'Start with exam practice.', body: 'Sit a practice paper under exam conditions, then see which topics cost you marks. Marks are estimates by Learnora, not official results.', cta: 'Open exam practice', notes };
    if (goal === 'experiments') return { view: 'chemlab', title: 'Step into ChemLab.', body: 'Run chemistry experiments in a virtual lab, safely, and see what happens and why.', cta: 'Open ChemLab', notes };
    if (goal === 'courses') return { view: 'discover', title: 'Find a course.', body: 'Browse published courses and enrol in the ones that fit.', cta: 'Browse courses', notes };
    return { view: 'starting-point', title: 'Find your starting point.', body: 'Pick a topic you find hard. A short check traces it back to where it first went wrong, and shows what to learn first.', cta: 'Find my starting point', notes };
  }
  if (journey === 'parent') {
    const has = answers.child_account?.[0];
    const focus = label(step('focus'), answers.focus);
    const notes = [
      'Your child stays in control: you only see the information categories they agree to share.',
      'A connection does not establish legal guardianship. Learnora verifies relationships before records appear.',
    ];
    if (focus.length) notes.unshift('You said you care about: ' + focus.join(', ').toLowerCase() + '.');
    if (has === 'yes') return { view: 'family', tab: 'children', title: 'Connect to your child’s account.', body: 'Ask your child to issue a one-time invitation code from their Family page, then enter it here. Codes expire after 72 hours and work once.', cta: 'Go to Children', notes };
    if (has === 'no') return { view: 'family', tab: 'children', title: 'Create their learner account.', body: 'Set up a learner account for your child from the Children page. They sign in with their own details.', cta: 'Go to Children', notes };
    return { view: 'family', tab: 'children', title: 'Set up your family space.', body: 'On the Children page you can create a learner account, or connect to an existing one with a code your child issues.', cta: 'Go to Children', notes };
  }
  if (journey === 'educator') {
    const phases = label(step('phases'), answers.phases), subjects = label(step('subjects'), answers.subjects);
    const notes = [phases.length ? 'Phases: ' + phases.join(', ') + '.' : '', subjects.length ? 'Subjects: ' + subjects.join(', ') + '.' : ''].filter(Boolean);
    if (roles.activeRoles.includes('educator')) return { view: 'teach', title: 'Open Educator Studio.', body: 'Your educator access is approved. Build a course, schedule a live class or review your classes.', cta: 'Open Educator Studio', notes };
    return { view: 'educator-application', title: 'Complete your verification.', body: 'Add your professional profile and credentials. Educator Studio unlocks once Learnora has verified and approved them.', cta: 'Complete my application', notes: [...notes, 'Until approval, you cannot publish courses or teach learners on Learnora.'] };
  }
  const type = label(step('type'), answers.type), prio = label(step('priorities'), answers.priorities);
  const notes = [type.length ? 'Organisation: ' + type[0] + '.' : '', prio.length ? 'First priorities: ' + prio.join(', ').toLowerCase() + '.' : ''].filter(Boolean);
  if (roles.activeRoles.includes('institution')) return { view: 'institution', title: 'Open your institution workspace.', body: 'Your institution is approved. Set up classes, invite your educators and connect families.', cta: 'Open workspace', notes };
  return { view: 'role-pending', title: 'Submit your institution application.', body: 'Tell us about your organisation and who is authorised to act for it. Management controls unlock after Learnora approves the application.', cta: 'Continue application', notes };
}

/** Answers may be skipped for optional steps; required single/multi steps need at least one choice. */
export function canContinue(step: Step, answers: Answers): boolean {
  return !!step.optional || (answers[step.id]?.length ?? 0) > 0;
}

export function toggleAnswer(step: Step, answers: Answers, id: string): Answers {
  const cur = answers[step.id] ?? [];
  if (step.kind === 'single') return { ...answers, [step.id]: [id] };
  return { ...answers, [step.id]: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id] };
}
