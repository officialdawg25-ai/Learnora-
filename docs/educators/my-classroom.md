# My classroom

For an educator who belongs to a class. No academy, course or publication review is needed, because only that class sees the work.

| Tab | What it does |
|---|---|
| Class work | Notes, links, approved official documents, and up to 30 questions: a choice, a number or a written answer. For each wrong choice the educator can write the mistake it shows |
| Results | Questions to teach again, the most common wrong answer, each learner, marking, and a follow-up check |
| Register | Present, absent, late or excused, for today or the past 14 days. It writes to the attendance record families already see |
| Topics | What was planned and taught, beside what learners have shown on it. Needs a published curriculum |
| What they understand | The existing class insights and reteaching groups |

Learners find it under **Class work**. Parents with consent to see assessment reports find it under **Academics**.

## Rules the server keeps
- Only active educators and assistants of the class can write, set, mark or read results.
- Learners never receive the answers or reasons before handing in. The educator can hold them back until the work closes.
- A learner hands in once. Sending again after a lost connection does not count twice.
- Work cannot be changed once it is set. Its closing time can.
- Work with a topic adds one piece of evidence to what the learner has shown on that topic. Marking again corrects it.
- A follow-up compares only learners who did both pieces.
- Families get a message when a learner is absent, late or excused, and not for an ordinary day.

## What it does not show
It shows what learners did. It does not show that Learnora raises pass rates. That needs a pilot with a comparison, agreed with schools. See the pilot kit.

## Checks
`supabase/tests/behaviour/140_class_work.sql`, `src/components/educator/classroom/shared.test.ts` and `tests/e2e/classroom.cjs`. The browser test can also run against the real database functions (`E2E_RPC`).
