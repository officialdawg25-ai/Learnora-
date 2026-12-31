// "Go further: first-year level" under a finished report whose graph has a straight line.
import type { GraphSpec } from '../chemlab/learning/graphs';
import { rich } from '../physicslab/ui/rich';
import { lineFit, rounded } from './uncertainty';

export default function Uncertainty({ spec }: { spec: GraphSpec }) {
  if (!spec.fit) return null; const lines = spec.series.filter((s) => s.points.length >= 3); if (lines.length !== 1) return null;
  const origin = spec.fit.intercept === 0, p = lines[0].points, f = lineFit(p, origin); if (!f || Math.abs(f.slope - spec.fit.slope) > Math.abs(f.slope) * 0.01) return null;
  const s = rounded(f.slope, f.seSlope), w = rounded(f.slope, f.t95 * f.seSlope), c = f.intercept === null ? null : rounded(f.intercept, f.t95 * f.seIntercept!), unit = spec.y.unit || spec.x.unit ? ` (${spec.y.unit || '1'} per ${spec.x.unit || '1'})` : '', pct = (100 * f.seSlope) / Math.abs(f.slope);
  return <details className="un"><summary>Go further: first-year level. How sure is your gradient?</summary>
    <p>From your {f.n} points{unit && <> the gradient{unit}</>}:</p>
    <ul><li>Gradient with its standard error: <b>{s.value} ± {s.plus}</b>, which is {pct < 0.1 ? 'under 0.1' : pct.toFixed(pct < 10 ? 1 : 0)}% of the gradient.</li><li>95% range: <b>{w.value} ± {w.plus}</b> (Student’s t = {f.t95} for {f.free} degree{f.free === 1 ? '' : 's'} of freedom).</li>
      {c && <li>Intercept: {c.value} ± {c.plus} (95%). {Math.abs(f.intercept!) <= f.t95 * f.seIntercept! ? 'Zero lies inside this range.' : 'Zero lies outside this range, so a cause for the offset is worth looking for.'}</li>}<li>Typical distance of a point from the line: {Number(f.scatter.toPrecision(2))} {spec.y.unit}</li></ul>
    <div className="pl-scroll" tabIndex={0} role="region" aria-label="Residuals"><table className="pl-table"><thead><tr><th>{rich(spec.x.label)}</th><th>Residual: measured minus line</th></tr></thead><tbody>{p.map((q, i) => <tr key={i}><td>{Number(q.x.toPrecision(4))}</td><td>{f.residuals[i] > 0 ? '+' : ''}{Number(f.residuals[i].toPrecision(2))}</td></tr>)}</tbody></table></div>
    <p><b>Questions.</b> Do the residuals change sign at random, or do they bend? A bend means that a straight line is not the right model. Does your 95% range include the accepted value? If not, what could shift every reading the same way? Which one extra reading would narrow the range most?</p>
    <p className="tiny">The sum assumes that the horizontal values are known well, that the scatter is about the same everywhere, and that the readings are independent. {origin && 'The line is made to pass through the origin, as the theory says.'} It covers random scatter only: a systematic error does not show in it.</p></details>;
}
