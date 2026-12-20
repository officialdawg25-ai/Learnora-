// Maths Workspace (L-11): checks a learner's working line by line and finds the
// first step that does not follow from the one before it.
//
// Each line is compared with the previous line using the Learnora answer checker
// (cas.ts, a byte copy of the server-tested supabase/functions/_shared/cas.ts).
// Equations must stay equivalent (same solutions up to a non-zero multiple);
// expressions must keep the same value. The checker never guesses: a line it
// cannot read is reported as "could not check", not as wrong.
// Runs entirely on the device: no network, no personal data.
import { checkAnswer } from './cas.ts'

export type StepStatus = 'start' | 'follows' | 'does_not_follow' | 'could_not_check' | 'empty'
export type StepResult = { line: number; text: string; status: StepStatus; reason: string }
export type StepsReport = { steps: StepResult[]; firstWrong: number | null; finalMatchesTarget: boolean | null }

export function checkSteps(lines: string[], target?: string): StepsReport {
  const steps: StepResult[] = []
  let prev: string | null = null, firstWrong: number | null = null
  lines.forEach((raw, i) => {
    const text = raw.trim()
    if (!text) { steps.push({ line: i + 1, text, status: 'empty', reason: '' }); return }
    if (prev === null) { steps.push({ line: i + 1, text, status: 'start', reason: 'First line' }); prev = text; return }
    const r = checkAnswer(text, prev)
    const status: StepStatus = r.verdict === 'equivalent' ? 'follows' : r.verdict === 'not_equivalent' ? 'does_not_follow' : 'could_not_check'
    if (status === 'does_not_follow' && firstWrong === null) firstWrong = i + 1
    steps.push({ line: i + 1, text, status, reason: r.reason })
    prev = text
  })
  let finalMatchesTarget: boolean | null = null
  if (target?.trim() && prev !== null) {
    const r = checkAnswer(prev, target.trim())
    finalMatchesTarget = r.verdict === 'equivalent' ? true : r.verdict === 'not_equivalent' ? false : null
  }
  return { steps, firstWrong, finalMatchesTarget }
}
