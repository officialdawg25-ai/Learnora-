// Confidence Check (L-25): an optional "how sure are you?" before answering.
// The rating is stored with the answer and used only for the learner's own
// calibration view. It never changes the mark.
export type Confidence = 1 | 2 | 3 | null
const LABELS: [1 | 2 | 3, string][] = [[1, 'Guessing'], [2, 'Unsure'], [3, 'Sure']]

export default function ConfidencePicker({ value, onChange, name }: { value: Confidence; onChange: (c: Confidence) => void; name: string }) {
  return <fieldset className="confidence-picker">
    <legend>How sure are you? <span className="sp-muted">(optional)</span></legend>
    {LABELS.map(([v, label]) => <label key={v} className={value === v ? 'on' : ''}>
      <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)}/>{label}
    </label>)}
    {value !== null && <button type="button" className="link-button" onClick={() => onChange(null)}>Clear</button>}
  </fieldset>
}
