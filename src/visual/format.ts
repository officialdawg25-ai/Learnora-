// Number formatting for learner-facing text: rounded, no "-0", and thousands
// grouped with a space as in South African print (1 234 567.5).
export function num(v: number, dp = 2): string {
  if (!Number.isFinite(v)) return 'undefined';
  const f = 10 ** dp;
  let r = Math.round(v * f) / f;
  if (Object.is(r, -0)) r = 0;
  const [int, dec] = Math.abs(r).toFixed(dp).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').split('.');
  const grouped = int.length > 4 ? int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : int;
  return (r < 0 ? '-' : '') + grouped + (dec ? '.' + dec : '');
}

export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;
