// Mathematics widget models, Grades 1–12. Pure and deterministic.
import { defineWidget } from '../catalogueTypes.ts';
import { num, deg, rad } from '../format.ts';
import { add, format, frac, sub, toNumber, eq, exactSqrt, type Fraction } from '../rational.ts';

// ---------- Place value (Foundation Phase) ----------
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export function numberWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999) throw new RangeError('0 to 999 only');
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  const rest = n % 100;
  return ONES[Math.floor(n / 100)] + ' hundred' + (rest ? ' and ' + numberWords(rest) : '');
}
export const placeValue = defineWidget({
  key: 'math.place_value', version: '0.1.0', subject: 'mathematics', grades: [1, 3], title: 'Place value: hundreds, tens and ones', kind: 'widget',
  params: { n: { label: 'Number', min: 0, max: 999, step: 1 } },
  defaults: { n: 245 },
  assumptions: ['Whole numbers 0 to 999', 'Number names in English; home-language names need a separate reviewed version'],
  compute: ({ n }) => ({ h: Math.floor(n / 100), t: Math.floor((n % 100) / 10), o: n % 10 }),
  describe: ({ n }, c) => `${n} is ${c.h} hundreds, ${c.t} tens and ${c.o} ones: ${[c.h * 100, c.t * 10, c.o].filter(v => v).join(' + ') || '0'}. In words: ${numberWords(n)}.`,
  facts: ({ n }, c) => [['Hundreds', String(c.h)], ['Tens', String(c.t)], ['Ones', String(c.o)], ['Expanded', [c.h * 100, c.t * 10, c.o].filter(v => v).join(' + ') || '0'], ['In words', numberWords(n)]],
});

// ---------- Number line addition and subtraction ----------
export const numberLine = defineWidget({
  key: 'math.number_line', version: '0.1.0', subject: 'mathematics', grades: [1, 7], title: 'Number line: adding and subtracting', kind: 'widget',
  params: { start: { label: 'Start at', min: -20, max: 20, step: 1 }, change: { label: 'Add (negative = subtract)', min: -20, max: 20, step: 1 } },
  defaults: { start: 3, change: 5 },
  assumptions: ['Integers from -40 to 40', 'Negative numbers are introduced in later grades; younger learners use the positive range'],
  compute: ({ start, change }) => ({ end: start + change }),
  describe: ({ start, change }, { end }) => change === 0
    ? `Start at ${start}, move 0 steps: stay at ${start}.`
    : `Start at ${start} and move ${Math.abs(change)} steps to the ${change > 0 ? 'right' : 'left'}: ${start} ${change > 0 ? '+' : '-'} ${Math.abs(change)} = ${end}.`,
  facts: ({ start, change }, { end }) => [['Number sentence', `${start} ${change >= 0 ? '+' : '-'} ${Math.abs(change)} = ${end}`], ['Direction', change > 0 ? 'Right (bigger)' : change < 0 ? 'Left (smaller)' : 'No move']],
});

// ---------- Fractions ----------
export type FractionsResult = { f1: Fraction; f2: Fraction; sum: Fraction; diff: Fraction; compare: '<' | '=' | '>' };
export const fractions = defineWidget({
  key: 'math.fraction_bars', version: '0.1.0', subject: 'mathematics', grades: [4, 7], title: 'Fraction bars: compare, simplify and add', kind: 'widget',
  params: {
    a: { label: 'First numerator', min: 0, max: 12, step: 1 }, b: { label: 'First denominator', min: 1, max: 12, step: 1 },
    c: { label: 'Second numerator', min: 0, max: 12, step: 1 }, d: { label: 'Second denominator', min: 1, max: 12, step: 1 },
  },
  defaults: { a: 1, b: 2, c: 2, d: 4 },
  assumptions: ['Common fractions with denominators 1 to 12', 'Bars show proper fractions; values above 1 extend past the whole bar'],
  compute: ({ a, b, c, d }): FractionsResult => {
    const f1 = frac(a, b), f2 = frac(c, d), diff = sub(f1, f2);
    return { f1, f2, sum: add(f1, f2), diff, compare: diff.n === 0 ? '=' : diff.n > 0 ? '>' : '<' };
  },
  describe: ({ a, b, c, d }, r) => `${a}/${b} ${r.compare} ${c}/${d}. ${a}/${b} in simplest form is ${format(r.f1)}; ${c}/${d} is ${format(r.f2)}.${eq(r.f1, r.f2) ? ' They are equivalent fractions.' : ''} Sum: ${format(r.sum)}.`,
  facts: ({ a, b, c, d }, r) => [['Compare', `${a}/${b} ${r.compare} ${c}/${d}`], ['Simplest forms', `${format(r.f1)} and ${format(r.f2)}`], ['Sum', format(r.sum)], ['Difference', format(r.diff)], ['As decimals', `${num(toNumber(r.f1), 3)} and ${num(toNumber(r.f2), 3)}`]],
});

// ---------- Area and perimeter ----------
export const areaPerimeter = defineWidget({
  key: 'math.area_perimeter', version: '0.1.0', subject: 'mathematics', grades: [4, 6], title: 'Area and perimeter of a rectangle', kind: 'widget',
  params: { l: { label: 'Length', min: 1, max: 12, step: 1, unit: 'units' }, w: { label: 'Width', min: 1, max: 12, step: 1, unit: 'units' } },
  defaults: { l: 6, w: 4 },
  assumptions: ['Lengths in whole units; each grid square is 1 square unit'],
  compute: ({ l, w }) => ({ area: l * w, perimeter: 2 * (l + w) }),
  describe: ({ l, w }, c) => `A ${l} by ${w} rectangle covers ${c.area} squares, so its area is ${c.area} square units. The distance around it is ${l} + ${w} + ${l} + ${w} = ${c.perimeter} units.`,
  facts: ({ l, w }, c) => [['Area', `${l} × ${w} = ${c.area} square units`], ['Perimeter', `2 × (${l} + ${w}) = ${c.perimeter} units`], ['Shape', l === w ? 'Square' : 'Rectangle']],
});

// ---------- Linear function ----------
export const linearFunction = defineWidget({
  key: 'math.linear_function', version: '0.1.0', subject: 'mathematics', grades: [8, 10], title: 'Straight-line graph y = mx + c', kind: 'widget',
  params: { m: { label: 'm: gradient', min: -5, max: 5, step: 0.5 }, c: { label: 'c: y-intercept', min: -8, max: 8, step: 0.5 } },
  defaults: { m: 2, c: -3 },
  assumptions: ['Graph window is -10 to 10 on both axes'],
  compute: ({ m, c }) => ({ xIntercept: m === 0 ? null : -c / m }),
  describe: ({ m, c }, r) => `y = ${num(m)}x ${c < 0 ? '-' : '+'} ${num(Math.abs(c))}. The line ${m > 0 ? 'rises' : m < 0 ? 'falls' : 'is horizontal'}${m !== 0 ? `: for every 1 step right, y changes by ${num(m)}` : ''}. It cuts the y-axis at (0; ${num(c)})${r.xIntercept === null ? (c === 0 ? ' and lies on the x-axis' : ' and never cuts the x-axis') : ` and the x-axis at (${num(r.xIntercept)}; 0)`}.`,
  facts: ({ m, c }, r) => [['Gradient', num(m)], ['y-intercept', `(0; ${num(c)})`], ['x-intercept', r.xIntercept === null ? (c === 0 ? 'Every point' : 'None') : `(${num(r.xIntercept)}; 0)`]],
});

// ---------- Theorem of Pythagoras ----------
export function hypotenuse(a: number, b: number): { exact: string; value: number } {
  const s = a * a + b * b; const r = exactSqrt(frac(s));
  return { exact: r ? format(r) : `√${s}`, value: Math.sqrt(s) };
}
export const pythagoras = defineWidget({
  key: 'math.pythagoras', version: '0.1.0', subject: 'mathematics', grades: [8, 9], title: 'Theorem of Pythagoras', kind: 'widget',
  params: { a: { label: 'Side a', min: 1, max: 12, step: 1, unit: 'cm' }, b: { label: 'Side b', min: 1, max: 12, step: 1, unit: 'cm' } },
  defaults: { a: 3, b: 4 },
  assumptions: ['Right-angled triangles with whole-number legs'],
  compute: ({ a, b }) => hypotenuse(a, b),
  describe: ({ a, b }, h) => `In a right-angled triangle with sides ${a} cm and ${b} cm: ${a}² + ${b}² = ${a * a} + ${b * b} = ${a * a + b * b}, so the hypotenuse is ${h.exact} cm${h.exact.startsWith('√') ? `, about ${num(h.value)} cm` : ''}.`,
  facts: ({ a, b }, h) => [['a² + b²', `${a * a} + ${b * b} = ${a * a + b * b}`], ['Hypotenuse c', `${h.exact} cm${h.exact.startsWith('√') ? ` ≈ ${num(h.value)} cm` : ''}`]],
});

// ---------- Trigonometry: unit circle ----------
const SPECIAL: Record<number, [string, string]> = { 0: ['0', '1'], 30: ['1/2', '√3/2'], 45: ['√2/2', '√2/2'], 60: ['√3/2', '1/2'], 90: ['1', '0'] };
export function exactTrig(theta: number): { sin: string; cos: string; tan: string } | null {
  const t = ((theta % 360) + 360) % 360;
  const ref = t <= 90 ? t : t <= 180 ? 180 - t : t <= 270 ? t - 180 : 360 - t;
  const s = SPECIAL[ref]; if (!s) return null;
  const sSign = t > 180 && t < 360 ? '-' : ''; const cSign = t > 90 && t < 270 ? '-' : '';
  const sv = s[0] === '0' ? '0' : sSign + s[0]; const cv = s[1] === '0' ? '0' : cSign + s[1];
  const tanMap: Record<number, string> = { 0: '0', 30: '√3/3', 45: '1', 60: '√3' };
  const tan = ref === 90 ? 'undefined' : ref === 0 ? '0' : ((sSign === '-') !== (cSign === '-') ? '-' : '') + tanMap[ref];
  return { sin: sv, cos: cv, tan };
}
export const unitCircle = defineWidget({
  key: 'math.unit_circle', version: '0.1.0', subject: 'mathematics', grades: [10, 11], title: 'Trigonometry on the unit circle', kind: 'widget',
  params: { theta: { label: 'Angle θ', min: 0, max: 360, step: 5, unit: '°' } },
  defaults: { theta: 30 },
  assumptions: ['Angles in degrees from 0° to 360°, measured anticlockwise from the positive x-axis', 'Point P on a circle of radius 1, so x = cos θ and y = sin θ'],
  compute: ({ theta }) => {
    const x = Math.cos(rad(theta)), y = Math.sin(rad(theta));
    const q = theta % 90 === 0 ? 'on an axis' : theta < 90 ? 'quadrant 1 (all positive)' : theta < 180 ? 'quadrant 2 (sin positive)' : theta < 270 ? 'quadrant 3 (tan positive)' : 'quadrant 4 (cos positive)';
    return { x, y, exact: exactTrig(theta), quadrant: q };
  },
  describe: ({ theta }, r) => `θ = ${theta}°, ${r.quadrant}. P is at (${num(r.x, 3)}; ${num(r.y, 3)}), so cos θ = ${r.exact?.cos ?? num(r.x, 3)} and sin θ = ${r.exact?.sin ?? num(r.y, 3)}.`,
  facts: ({ theta }, r) => [['θ', `${theta}°`], ['sin θ', r.exact?.sin ?? num(r.y, 4)], ['cos θ', r.exact?.cos ?? num(r.x, 4)], ['tan θ', r.exact?.tan ?? (Math.abs(r.x) < 1e-12 ? 'undefined' : num(r.y / r.x, 4))], ['Where', r.quadrant], ['Reference angle', `${num(deg(Math.atan2(Math.abs(r.y), Math.abs(r.x))), 1)}°`]],
});

export const MATHEMATICS = [placeValue, numberLine, fractions, areaPerimeter, linearFunction, pythagoras, unitCircle] as const;
