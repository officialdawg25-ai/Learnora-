// Verifies that the toy-brick pieces used by the animated logo (web and Android)
// reassemble into exactly the official Learnora mark.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const official = fs.readFileSync(path.join(root, 'public/brand/learnora-mark.svg'), 'utf8').match(/ d="([^"]+)"/)[1];
const tsx = fs.readFileSync(path.join(root, 'src/components/brand/LearnoraBlocks.tsx'), 'utf8');
const gen = fs.readFileSync(path.join(root, 'scripts/brand/generate-android-brand.cjs'), 'utf8');
const pieces = (src) => Object.fromEntries([...src.matchAll(/(pillar|base|right|jointL|jointR): '([^']+)'/g)].map((m) => [m[1], m[2]]));
const web = pieces(tsx), native = pieces(gen);
if (Object.keys(web).length !== 5) throw new Error('Expected 5 pieces in LearnoraBlocks.tsx');
for (const k of Object.keys(web)) if (web[k] !== native[k]) throw new Error(`Piece ${k} differs between web and Android generator`);
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 624, height: 628 } });
  const shot = async (inner) => { await page.setContent(`<body style="margin:0"><svg width="624" height="628" viewBox="0 0 624 628">${inner}</svg></body>`); return (await page.screenshot()).toString('base64'); };
  const a = await shot(`<path d="${official}"/>`);
  const b = await shot(Object.values(web).map((d) => `<path d="${d}"/>`).join(''));
  const bad = await page.evaluate(async ([A, B]) => {
    const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s; });
    const [ia, ib] = await Promise.all([load(A), load(B)]);
    const c = document.createElement('canvas'); c.width = 624; c.height = 628; const x = c.getContext('2d');
    x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, 624, 628).data; x.clearRect(0, 0, 624, 628); x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, 624, 628).data;
    let n = 0; for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) > 128) n++; return n;
  }, [a, b]);
  await browser.close();
  if (bad > 0) { console.error(`FAIL logo pieces differ from the official mark at ${bad} pixels`); process.exit(1); }
  console.log('PASS logo pieces reassemble into the official mark (web and Android identical)');
})();
