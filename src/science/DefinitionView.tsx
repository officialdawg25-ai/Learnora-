// A practical's scientific definition, the same layout everywhere it is shown.
import { rich } from '../physicslab/ui/rich';
import type { FullDef } from '../physicslab/learning/definitions';

const List = ({ items }: { items: string[] }) => <ul>{items.map((t) => <li key={t}>{rich(t)}</li>)}</ul>;
/** `plan` hides what an investigator must work out alone: the variables, the expected result and the sources of error. */
export function DefinitionView({ def, plan }: { def: FullDef; plan?: boolean }) {
  return <dl className="sd">
    <dt>Principle</dt><dd>{rich(def.principle)}</dd>
    <dt>Equations</dt><dd className="sd-eq"><List items={def.equations} /></dd>
    <dt>Starting point</dt><dd>{rich(def.start)}</dd>
    {!plan && <><dt>You change</dt><dd>{rich(def.independent)}</dd><dt>You measure</dt><dd>{rich(def.dependent)}</dd><dt>You keep the same</dt><dd><List items={def.controlled} /></dd></>}
    <dt>Works for</dt><dd>{rich(def.valid)}</dd>
    {!plan && <><dt>What to expect</dt><dd>{rich(def.expected)}</dd></>}
    <dt>Instruments</dt><dd>{def.instruments.join(', ')}. {rich(def.tolerance)}</dd>
    {!plan && <><dt>Sources of error</dt><dd><List items={def.errors} /></dd></>}
    <dt>What this model assumes</dt><dd><List items={def.assumptions} /></dd>
  </dl>;
}
