#!/usr/bin/env node
/*
 * Generates Learnora's Android brand resources from the official mark:
 *   - res/drawable/splash_learnora_animated.xml : Android 12+ animated splash icon
 *     (the toy-brick assembly, 1 000 ms, same choreography as the web intro)
 *   - launcher icons (legacy, round, adaptive foreground) for every density
 *   - legacy full-screen splash.png images (Android 11 and below)
 *   - optional: an HTML preview that plays the SAME keyframes in a browser
 *
 * Usage:  node scripts/brand/generate-android-brand.cjs [--preview out.html]
 * Requires the pre-installed Playwright Chromium to rasterise PNGs.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const RES = path.join(ROOT, 'android/app/src/main/res');
const INK = '#171817';
const PAPER = '#FFFFFF';

// Must stay identical to src/components/brand/LearnoraBlocks.tsx
const P = {
  pillar: 'M0 0H194V436.19H136.56C91.81 427.79 45.53 433.39 0 433Z',
  base: 'M193 433H436V484C435.73 484.86 435.47 485.72 435.19 486.6C424.17 525.72 431.11 615.58 431 628H193Z',
  right: 'M428 252H624V434H428Z',
  jointL: 'M194 436H136.56C152.92 439.75 170.17 450.91 179.37 465.13C179.92 466.11 180.46 467.05 181 468C187.86 480.04 192.39 492.1 192.56 506.11C192.6 520 192.6 530 192.6 540H194Z',
  jointR: 'M430 433H624V434C560 434.25 560 434.25 539.88 434.3C533.86 434.33 527.85 434.37 527.85 434.37C525.2 434.38 522.54 434.39 519.89 434.39C492.16 434.29 492.16 434.29 467 445C466.01 445.65 465.03 446.3 464.01 446.96C451.21 455.96 440.57 468.85 436 484C435.73 484.86 435.47 485.72 435.19 486.6H430Z',
};
const studPath = (x, y) => `M${x + 9} ${y}H${x + 49}Q${x + 58} ${y} ${x + 58} ${y + 9}V${y + 40}H${x}V${y + 9}Q${x} ${y} ${x + 9} ${y}Z`;
const STUDS = {
  pillar: studPath(28, -34) + studPath(108, -34),
  right: studPath(456, 218) + studPath(538, 218),
};

// ---- Native choreography (ms, 1 000 ms total). Values are the END state at t. ----
// Each property: [[t, value, easing]] ; easing applies to the segment ending at t.
const ACC = 'accel', DEC = 'decel', STD = 'std';
const TIMELINE = {
  base: {
    pivot: [312, 628],
    translateY: [[0, -900], [220, 0, ACC], [290, 0], [360, -20, DEC], [430, 0, ACC], [480, 0], [500, 6, STD], [540, 0, STD]],
    scaleX: [[0, 1], [220, 1], [260, 1.06, DEC], [330, 0.97, STD], [400, 1, STD]],
    scaleY: [[0, 1], [220, 1], [260, 0.9, DEC], [330, 1.04, STD], [400, 1, STD]],
  },
  pillar: {
    pivot: [97, 436],
    translateY: [[0, -1000], [100, -1000], [330, 0, ACC], [370, 0], [440, -24, DEC], [510, 0, ACC], [560, 0], [650, -44, DEC], [740, 0, ACC]],
    rotation: [[0, 0], [560, 0], [650, -4, DEC], [740, 0, ACC]],
    scaleX: [[0, 1], [330, 1], [360, 1.05, DEC], [420, 1, STD]],
    scaleY: [[0, 1], [330, 1], [360, 0.92, DEC], [420, 1, STD]],
  },
  right: {
    pivot: [526, 434],
    translateX: [[0, 620], [200, 620], [480, 0, DEC]],
    translateY: [[0, -980], [200, -980], [480, 0, ACC], [530, 0], [600, 12, STD], [700, -38, DEC], [790, 0, ACC]],
    rotation: [[0, 28], [200, 28], [480, 0, DEC], [600, 0], [700, 4, DEC], [790, 0, ACC]],
    scaleX: [[0, 1], [480, 1], [510, 1.06, DEC], [570, 1, STD]],
    scaleY: [[0, 1], [480, 1], [510, 0.9, DEC], [570, 1, STD]],
  },
  studsPillar: { pivot: [0, 0], translateY: [[0, 40], [340, 40], [400, 0, DEC], [780, 0], [880, 40, ACC]] },
  studsRight: { pivot: [0, 0], translateY: [[0, 40], [490, 40], [550, 0, DEC], [820, 0], [920, 40, ACC]] },
  jointL: { pivot: [194, 436], scaleX: [[0, 0], [860, 0], [940, 1.12, DEC], [1000, 1, STD]], scaleY: [[0, 0], [860, 0], [940, 1.12, DEC], [1000, 1, STD]] },
  jointR: { pivot: [430, 433], scaleX: [[0, 0], [860, 0], [940, 1.12, DEC], [1000, 1, STD]], scaleY: [[0, 0], [860, 0], [940, 1.12, DEC], [1000, 1, STD]] },
};
const FINAL = { translateX: 0, translateY: 0, rotation: 0, scaleX: 1, scaleY: 1 };
const STATIC_OVERRIDES = { studsPillar: { translateY: 40 }, studsRight: { translateY: 40 } };
const staticValue = (name, prop) => (STATIC_OVERRIDES[name] && STATIC_OVERRIDES[name][prop] !== undefined ? STATIC_OVERRIDES[name][prop] : FINAL[prop]);

const INTERP = { accel: '@android:interpolator/accelerate_quad', decel: '@android:interpolator/decelerate_quad', std: '@android:interpolator/fast_out_slow_in' };

// ---- Splash icon geometry: 288dp canvas, logo inside the 192dp safe circle ----
const VP = 1152; // viewport units (4 per dp)
const LOGO_SCALE = 0.78;
const LOGO_TX = (VP - 624 * LOGO_SCALE) / 2;
const LOGO_TY = (VP - 628 * LOGO_SCALE) / 2;

const num = (v) => Number(v.toFixed(3)).toString();

function groupAttrs(name) {
  const t = TIMELINE[name];
  const a = [`android:name="${name}"`, `android:pivotX="${t.pivot[0]}"`, `android:pivotY="${t.pivot[1]}"`];
  for (const prop of ['translateX', 'translateY', 'rotation', 'scaleX', 'scaleY']) {
    if (t[prop]) a.push(`android:${prop}="${num(staticValue(name, prop))}"`);
  }
  return a.join(' ');
}

function vectorXml() {
  const path_ = (d) => `<path android:fillColor="${INK}" android:pathData="${d}"/>`;
  return `<vector android:width="288dp" android:height="288dp" android:viewportWidth="${VP}" android:viewportHeight="${VP}">
      <group android:translateX="${num(LOGO_TX)}" android:translateY="${num(LOGO_TY)}" android:scaleX="${LOGO_SCALE}" android:scaleY="${LOGO_SCALE}">
        <group ${groupAttrs('base')}>
          ${path_(P.base)}
          <group ${groupAttrs('jointL')}>${path_(P.jointL)}</group>
          <group ${groupAttrs('jointR')}>${path_(P.jointR)}</group>
        </group>
        <group ${groupAttrs('pillar')}>
          <group android:name="pillar_stud_clip">
            <clip-path android:pathData="M-20 -120H214V0H-20Z"/>
            <group ${groupAttrs('studsPillar')}>${path_(STUDS.pillar)}</group>
          </group>
          ${path_(P.pillar)}
        </group>
        <group ${groupAttrs('right')}>
          <group android:name="right_stud_clip">
            <clip-path android:pathData="M408 132H644V252H408Z"/>
            <group ${groupAttrs('studsRight')}>${path_(STUDS.right)}</group>
          </group>
          ${path_(P.right)}
        </group>
      </group>
    </vector>`;
}

function propertySet(prop, frames) {
  const segs = [];
  for (let i = 1; i < frames.length; i++) {
    const [t0, v0] = frames[i - 1];
    const [t1, v1, ease] = frames[i];
    const dur = t1 - t0;
    if (dur <= 0) continue;
    segs.push(`<objectAnimator android:propertyName="${prop}" android:duration="${dur}" android:valueFrom="${num(v0)}" android:valueTo="${num(v1)}" android:valueType="floatType"${v0 !== v1 ? ` android:interpolator="${INTERP[ease || STD]}"` : ''}/>`);
  }
  return `<set android:ordering="sequentially">${segs.join('')}</set>`;
}

function avdXml() {
  const targets = Object.entries(TIMELINE).map(([name, t]) => {
    const sets = ['translateX', 'translateY', 'rotation', 'scaleX', 'scaleY'].filter((p) => t[p]).map((p) => propertySet(p, t[p]));
    return `  <target android:name="${name}">
    <aapt:attr name="android:animation">
      <set android:ordering="together">${sets.join('')}</set>
    </aapt:attr>
  </target>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- GENERATED by scripts/brand/generate-android-brand.cjs. Do not edit by hand. -->
<animated-vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt">
  <aapt:attr name="android:drawable">
    ${vectorXml()}
  </aapt:attr>
${targets.join('\n')}
</animated-vector>
`;
}

// ---- Browser preview using the same keyframes (verifies the choreography) ----
function previewHtml() {
  const css = { accel: 'cubic-bezier(.55,0,1,.45)', decel: 'cubic-bezier(0,.55,.45,1)', std: 'cubic-bezier(.4,0,.2,1)' };
  const anims = {};
  for (const [name, t] of Object.entries(TIMELINE)) {
    const times = [...new Set(Object.entries(t).filter(([k]) => k !== 'pivot').flatMap(([, f]) => f.map((x) => x[0])))].sort((a, b) => a - b);
    const valAt = (frames, time) => {
      if (!frames) return null;
      for (let i = 1; i < frames.length; i++) if (time <= frames[i][0]) {
        const [t0, v0] = frames[i - 1], [t1, v1] = frames[i];
        return t1 === t0 ? v1 : v0 + (v1 - v0) * ((time - t0) / (t1 - t0)); // linear approximation between keys
      }
      return frames[frames.length - 1][1];
    };
    anims[name] = times.map((time) => {
      const tx = valAt(t.translateX, time) ?? 0, ty = valAt(t.translateY, time) ?? 0, r = valAt(t.rotation, time) ?? 0, sx = valAt(t.scaleX, time) ?? 1, sy = valAt(t.scaleY, time) ?? 1;
      return { offset: Math.min(time / 1000, 1), transform: `translate(${tx}px,${ty}px) translate(${t.pivot[0]}px,${t.pivot[1]}px) rotate(${r}deg) scale(${sx},${sy}) translate(${-t.pivot[0]}px,${-t.pivot[1]}px)` };
    });
    if (anims[name][anims[name].length - 1].offset < 1) anims[name].push({ ...anims[name][anims[name].length - 1], offset: 1 });
  }
  void css;
  return `<!doctype html><html><body style="margin:0;background:${PAPER}">
<svg id="s" width="288" height="288" viewBox="0 0 ${VP} ${VP}"><circle cx="576" cy="576" r="384" fill="none" stroke="#e33" stroke-dasharray="8 8"/>
<g transform="translate(${LOGO_TX} ${LOGO_TY}) scale(${LOGO_SCALE})" fill="${INK}">
<clipPath id="cp"><path d="M-20 -120H214V0H-20Z"/></clipPath><clipPath id="cr"><path d="M408 132H644V252H408Z"/></clipPath>
<g id="base"><path d="${P.base}"/><g id="jointL"><path d="${P.jointL}"/></g><g id="jointR"><path d="${P.jointR}"/></g></g>
<g id="pillar"><g clip-path="url(#cp)"><g id="studsPillar"><path d="${STUDS.pillar}"/></g></g><path d="${P.pillar}"/></g>
<g id="right"><g clip-path="url(#cr)"><g id="studsRight"><path d="${STUDS.right}"/></g></g><path d="${P.right}"/></g>
</g></svg>
<script>const A=${JSON.stringify(anims)};window.players=Object.entries(A).map(([id,k])=>document.getElementById(id).animate(k,{duration:1000,fill:'both'}));window.players.forEach(p=>p.pause());</script>
</body></html>`;
}

async function rasterise() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // Raster assets use the official mark verbatim.
  const official = fs.readFileSync(path.join(ROOT, 'public/brand/learnora-mark.svg'), 'utf8').match(/ d="([^"]+)"/)[1];
  const logo = (fill) => `<path fill="${fill}" d="${official}"/>`;
  async function png(file, w, h, { logoFrac, round = false, bg = PAPER, transparent = false }) {
    const s = Math.min(w, h) * logoFrac;
    const html = `<html><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      ${transparent ? '' : round ? `<circle cx="${w / 2}" cy="${h / 2}" r="${w / 2}" fill="${bg}"/>` : `<rect width="${w}" height="${h}" fill="${bg}"/>`}
      <g transform="translate(${(w - s) / 2} ${(h - s * 628 / 624) / 2}) scale(${s / 624})">${logo(INK)}</g></svg></body></html>`;
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(html);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
  }
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, f] of Object.entries(dens)) {
    const icon = Math.round(48 * f), fg = Math.round(108 * f);
    await png(path.join(RES, `mipmap-${d}/ic_launcher.png`), icon, icon, { logoFrac: 0.62 });
    await png(path.join(RES, `mipmap-${d}/ic_launcher_round.png`), icon, icon, { logoFrac: 0.52, round: true });
    // adaptive foreground: keep the mark inside the 66dp safe zone of the 108dp layer
    await png(path.join(RES, `mipmap-${d}/ic_launcher_foreground.png`), fg, fg, { logoFrac: 0.42, transparent: true });
    const port = [Math.round(320 * f), Math.round(480 * f)];
    await png(path.join(RES, `drawable-port-${d}/splash.png`), port[0], port[1], { logoFrac: 0.3 });
    await png(path.join(RES, `drawable-land-${d}/splash.png`), port[1], port[0], { logoFrac: 0.3 });
  }
  await png(path.join(RES, 'drawable/splash.png'), 480, 320, { logoFrac: 0.3 });
  await browser.close();
}

(async () => {
  fs.writeFileSync(path.join(RES, 'drawable/splash_learnora_animated.xml'), avdXml());
  const i = process.argv.indexOf('--preview');
  if (i > 0) fs.writeFileSync(process.argv[i + 1], previewHtml());
  if (!process.argv.includes('--no-png')) await rasterise();
  console.log('Android brand resources generated.');
})();
