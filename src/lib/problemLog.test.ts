import { describe, expect, it } from 'vitest';
import { cleanProblem } from './problemLog';
describe('problem log', () => { it('takes out what could be personal and keeps the fault', () => { expect(cleanProblem('TypeError: x.map is not a function')).toBe('TypeError: x.map is not a function'); expect(cleanProblem('Failed for a.b@c.co.za at https://x.y/z?token=1 id 123e4567-e89b-12d3-a456-426614174000 value "Amahle M"')).toBe('Failed for [address] at [link] id [id] value [text]'); expect(cleanProblem('a '.repeat(300)).length).toBeLessThanOrEqual(160); }); });
