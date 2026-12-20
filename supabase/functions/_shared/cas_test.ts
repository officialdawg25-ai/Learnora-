import { assertEquals } from 'jsr:@std/assert@1';
import { checkAnswer, type Verdict } from './cas.ts';

const cases: [string, string, Verdict][] = [
  // exact numbers
  ['0.5', '1/2', 'equivalent'],
  ['2/4', '1/2', 'equivalent'],
  ['0,5', '1/2', 'equivalent'], // decimal comma
  ['−3', '-3', 'equivalent'], // unicode minus
  ['3 × 4', '12', 'equivalent'],
  ['12 ÷ 4', '3', 'equivalent'],
  ['2^-1', '0.5', 'equivalent'],
  ['0.333', '1/3', 'not_equivalent'], // a rounded value is not the exact value
  ['13', '12', 'not_equivalent'],
  ['x = 3', '3', 'equivalent'],
  ['√16', '4', 'equivalent'],
  ['sqrt(2)*sqrt(2)', '2', 'equivalent'],
  ['2π', '2*pi', 'equivalent'],
  // algebra
  ['2(x+3)', '2x+6', 'equivalent'],
  ['(x+1)^2', 'x^2+2x+1', 'equivalent'],
  ['(x+1)(x-1)', 'x²-1', 'equivalent'],
  ['x^2+1', 'x^2+2x+1', 'not_equivalent'],
  ['3x', 'x3', 'equivalent'],
  ['2xy', '2*x*y', 'equivalent'],
  ['a/b + c/b', '(a+c)/b', 'equivalent'],
  ['a/(b+c)', 'a/b + a/c', 'not_equivalent'], // a classic misconception
  ['-x^2', '-(x^2)', 'equivalent'],
  ['(-x)^2', 'x^2', 'equivalent'],
  ['sqrt(x^2)', 'x', 'not_equivalent'], // differs for negative x
  ['sqrt(x^2)', '|x|', 'equivalent'],
  ['sin(x)^2 + cos(x)^2', '1', 'equivalent'],
  ['(x^2-1)/(x-1)', 'x+1', 'equivalent'], // documented limit: differ only at x = 1
  ['ln(x)', 'log(x)', 'not_equivalent'],
  // equations
  ['y = 2x + 1', '2x + 1 = y', 'equivalent'],
  ['2y = 4x + 2', 'y = 2x + 1', 'equivalent'],
  ['y = 2x + 2', 'y = 2x + 1', 'not_equivalent'],
  ['2x + 1', 'y = 2x + 1', 'not_equivalent'],
  // withhold rather than guess
  ['1,000', '1000', 'undetermined'], // a thousand, or 1.000?
  ['', '3', 'undetermined'],
  ['2x +', '2x', 'undetermined'],
  ['x = 2 = 3', '2', 'undetermined'],
  ['3 apples', '3', 'not_equivalent'], // letters are read as variables
  ['5 / 0', '1', 'undetermined'],
  ['sqrt(-1-x^2)', 'sqrt(-2-x^2)', 'undetermined'], // undefined everywhere
  ['x'.repeat(201), 'x', 'undetermined'],
  ['$3', '3', 'undetermined'],
];

for (const [answer, key, expected] of cases) {
  Deno.test(`checkAnswer(${JSON.stringify(answer.slice(0, 30))}, ${JSON.stringify(key)}) is ${expected}`, () => {
    assertEquals(checkAnswer(answer, key).verdict, expected, checkAnswer(answer, key).reason);
  });
}

Deno.test('answer key that cannot be parsed is undetermined, never a pass or fail', () => {
  assertEquals(checkAnswer('3', '3 +').verdict, 'undetermined');
});

Deno.test('same input gives the same verdict every time', () => {
  const v = new Set(Array.from({ length: 20 }, () => checkAnswer('(x+2)^3', 'x^3+6x^2+12x+8').verdict));
  assertEquals([...v], ['equivalent']);
});

Deno.test('decimal comma can be switched off', () => {
  assertEquals(checkAnswer('0,5', '0.5', { decimalComma: false }).verdict, 'undetermined');
});

Deno.test('deep nesting is refused rather than overflowing', () => {
  assertEquals(checkAnswer('('.repeat(90) + 'x' + ')'.repeat(90), 'x').verdict, 'undetermined');
});
