// Short training for educators, with a check at the end of each module. Everything here is about how Learnora itself
// works and how to run a practical lesson with it. It is not an accredited course, and the page says so.
export interface Module { id: string; title: string; minutes: number; body: string[]; tryIt: string; check: { ask: string; options: string[]; answer: number; why: string }[] }
export const MODULES: Module[] = [
  { id: 'first-lesson', title: 'Your first lesson with the virtual laboratory', minutes: 8, body: [
    'Choose one practical and do it yourself first, from start to report. You will meet the same questions your learners will.',
    'Begin the lesson with a prediction. Learners write what they think will happen before anyone touches the bench. A wrong prediction is useful: it gives them something to find out.',
    'Let learners take the readings. The science engine gives every reading a little scatter, as a real instrument does, so two learners will not get exactly the same numbers. That is correct.',
    'End with the graph. Ask what its shape says before you say what the law is.'], tryIt: 'Open “Show the whole class”, choose a practical and take two readings.', check: [
    { ask: 'Two learners have slightly different readings for the same setting. What do you tell them?', options: ['One of them made a mistake', 'Real instruments scatter, so take more readings and look at the pattern', 'Copy the reading that is closest to the textbook'], answer: 1, why: 'Every reading has a small random scatter. The pattern over many readings is what matters.' },
    { ask: 'When should learners write a prediction?', options: ['Before the first reading', 'After the graph', 'Only if they are unsure'], answer: 0, why: 'A prediction made first gives the result something to be compared with.' },
    { ask: 'What comes before stating the law?', options: ['The answer from the textbook', 'What the shape of the graph says', 'The mark'], answer: 1, why: 'The law should come from the learners’ own data.' }] },
  { id: 'few-devices', title: 'Teaching with few devices', minutes: 6, body: [
    'With one screen, use “Show the whole class”. Ask for hands before every reading, and let a different learner choose the next setting.',
    'With a few devices, use groups of up to four and give each learner a job. Change jobs after every two readings, so nobody only watches.',
    'On a shared device each learner signs in to their own account. Work is kept separately for each account. Learners must sign out when they finish.',
    'If the 3D view is slow, choose “Simplified: no 3D view” under Display quality. Every action, reading and report is the same.'], tryIt: 'Make a lesson plan for “Groups share devices” and read the part called Do.', check: [
    { ask: 'Four learners share one phone. How do you keep all of them busy?', options: ['Give each a job and change jobs often', 'Let the fastest learner do it', 'Let them take turns on different days only'], answer: 0, why: 'Jobs that change mean everyone controls, reads, records and checks.' },
    { ask: 'A phone shows the 3D room slowly. What do you do?', options: ['Send the learner home', 'Choose the simplified view, which gives the same readings', 'Skip the practical'], answer: 1, why: 'The simplified view leaves out only the picture. The science engine is the same.' },
    { ask: 'What must a learner do before passing on a shared device?', options: ['Delete the app', 'Sign out', 'Nothing'], answer: 1, why: 'Signing out keeps the next learner’s work apart from theirs.' }] },
  { id: 'no-connection', title: 'When there is no connection', minutes: 5, body: [
    'Open each practical once while the device is online. After that it opens with no connection.',
    'Practicals and investigations you have set can be started and finished with no connection. The work stays on the device and is handed in when the learner next opens Science Labs online.',
    'An assessment needs a connection to begin, because each learner’s own values come from the server. After it has begun it can be finished with no connection.',
    'You see when work arrived. If it arrived after the closing time it is marked late, so you can decide what is fair.'], tryIt: 'Open “This device” and check that it is ready to work with no connection.', check: [
    { ask: 'Which work needs a connection to begin?', options: ['A guided practical', 'An investigation', 'An assessment'], answer: 2, why: 'The server gives each learner their own values when the assessment begins.' },
    { ask: 'A learner finished at home with no connection. What happens to the work?', options: ['It is lost', 'It waits on the device and is handed in when they are next online', 'They must do it again'], answer: 1, why: 'Finished work waits on the device until it can be sent.' }] },
  { id: 'reading-results', title: 'Reading results and giving help', minutes: 7, body: [
    'Learnora marks technique only: the range of readings, whether each reading was taken properly, whether the answer fits the learner’s own data. You mark the thinking: the conclusion, the plan and the evaluation.',
    'A learner whose answer fits their own readings can have good technique even if the answer is not the textbook value.',
    '“Checks most often missed” shows what the class found hard. Start the next lesson there.',
    'Learners listed under “May need support” have work not handed in, or a low technique average. It is a reason to talk to them. It is not a judgement of them.'], tryIt: 'Open “Results” for a class and compare two practicals.', check: [
    { ask: 'What does Learnora not mark?', options: ['The range of readings', 'The conclusion', 'Whether the answer fits the readings'], answer: 1, why: 'Conclusions need a person who knows the learners.' },
    { ask: 'Most of the class missed “readings spread over the range”. What next?', options: ['Lower everyone’s mark', 'Start the next lesson by asking why a wide range helps', 'Ignore it'], answer: 1, why: 'A check most learners missed is something to teach again.' },
    { ask: 'A learner is listed under “May need support”. What does it mean?', options: ['They cannot do science', 'There is a reason to talk to them', 'They must repeat the grade'], answer: 1, why: 'It counts missing work and low averages. You find out why.' }] },
  { id: 'real-bench', title: 'From the screen to a real bench', minutes: 5, body: [
    'A virtual practical prepares learners for real apparatus. It does not replace it. If your school has the apparatus, do the real one afterwards and compare.',
    'The screen cannot teach how a burette tap feels or how hot glass looks. Say this to learners.',
    'Safety rules in the app are for a real bench. Read them together before any real practical, and follow your school’s own rules first.',
    'Good questions after both: what was the same? What was harder? Where did the real readings scatter more, and why?'], tryIt: 'Choose one practical your school can also do for real, and write down two differences to ask about.', check: [
    { ask: 'What is a virtual practical for?', options: ['Replacing the laboratory', 'Preparing for real apparatus, and doing what the school cannot', 'Entertainment'], answer: 1, why: 'It prepares learners, and it gives access where there is no apparatus.' },
    { ask: 'Whose safety rules come first on a real bench?', options: ['The app’s', 'Your school’s', 'Nobody’s'], answer: 1, why: 'Your school’s rules fit your room and your apparatus.' }] },
];
