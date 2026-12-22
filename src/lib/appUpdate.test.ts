import { describe, expect, it } from 'vitest';
import { busyNow, isNewBuild } from './appUpdate';

describe('isNewBuild (reload only onto a different, real deploy)', () => {
  it('spots a different deployed build', () => expect(isNewBuild('b2', 'b1')).toBe(true));
  it('ignores the same build', () => expect(isNewBuild('b1', 'b1')).toBe(false));
  it('ignores a missing or broken version file', () => {
    expect(isNewBuild(null, 'b1')).toBe(false);
    expect(isNewBuild('', 'b1')).toBe(false);
    expect(isNewBuild(42, 'b1')).toBe(false);
  });
  it('never reloads a development copy', () => expect(isNewBuild('b2', 'dev')).toBe(false));
});

describe('busyNow (never reload while someone is typing, in a dialog or watching)', () => {
  const doc = (active: unknown, selectors: Record<string, unknown> = {}, media: unknown[] = []) => ({
    activeElement: active,
    querySelector: (s: string) => (s.includes('dialog') ? selectors.dialog ?? null : null),
    querySelectorAll: () => media,
  }) as unknown as Document;
  const field = (sel: string) => ({ matches: (q: string) => q.includes(sel) });
  it('is busy while a text field has focus', () => expect(busyNow(doc(field('textarea')))).toBe(true));
  it('is busy while a dialog is open', () => expect(busyNow(doc(null, { dialog: {} }))).toBe(true));
  it('is busy while media plays', () => expect(busyNow(doc(null, {}, [{ paused: false }]))).toBe(true));
  it('is free when nothing is going on', () => expect(busyNow(doc({ matches: () => false }, {}, [{ paused: true }]))).toBe(false));
});
