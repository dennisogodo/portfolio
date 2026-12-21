// Regenerates the sound effects and app icons: node scripts/assets.mjs (icons need Playwright's Chromium).
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const RATE = 22050;
const out = (name) => new URL(`../assets/${name}`, import.meta.url);
function wav(name, seconds, fn) {
  const n = Math.floor(RATE * seconds), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-1, Math.min(1, fn(i / RATE))) * 32000 | 0, 44 + i * 2);
  writeFileSync(out(`sounds/${name}.wav`), b);
}
const tone = (t, f, at, len, v = 0.3) => (t < at || t > at + len ? 0 : Math.sin(2 * Math.PI * f * (t - at)) * v * Math.exp((-4 * (t - at)) / len) * Math.min(1, (t - at) * 200));
let seed = 7; const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
wav('move', 0.12, (t) => tone(t, 190, 0, 0.1, 0.5) + noise() * 0.25 * Math.exp(-t * 90));
wav('dice', 0.45, (t) => [0, 0.09, 0.16, 0.25, 0.33].reduce((a, h) => a + (t > h ? noise() * 0.4 * Math.exp(-(t - h) * 70) : 0), 0));
wav('turn', 0.4, (t) => tone(t, 587, 0, 0.18) + tone(t, 784, 0.13, 0.26));
wav('win', 1.1, (t) => tone(t, 523, 0, 0.3) + tone(t, 659, 0.15, 0.3) + tone(t, 784, 0.3, 0.35) + tone(t, 1047, 0.48, 0.6, 0.35));
wav('end', 0.7, (t) => tone(t, 392, 0, 0.3) + tone(t, 311, 0.2, 0.5));

const mark = (bg, pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">${bg ? '<rect width="100" height="100" fill="#123C32"/>' : ''}
<g transform="translate(${pad} ${pad}) scale(${(100 - pad * 2) / 100})"><rect x="12" y="12" width="76" height="76" rx="14" fill="#F5F0E6"/>
<path d="M12 50h38V12H26a14 14 0 0 0-14 14zM50 50h38v24a14 14 0 0 1-14 14H50z" fill="#D6A84F"/>
<path d="M37 27h17c9 0 14 4.5 14 11 0 5-2.5 8.5-7 10 6 1.2 9.5 5.3 9.5 11C70.5 67.5 64 73 54 73H37zM47 35v10h6c3.5 0 5.5-1.7 5.5-5S56.5 35 53 35zm0 17.500V65h7c4 0 6.3-2.2 6.3-6.200S58 52.5 54 52.500z" fill="#123C32"/></g></svg>`;
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
for (const [file, size, bg, pad] of [['icon', 1024, true, 6], ['adaptive', 1024, false, 20], ['splash', 512, false, 0], ['favicon', 64, true, 0]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>${mark(bg, pad)}`);
  await page.screenshot({ path: out(`${file}.png`).pathname, omitBackground: true });
}
await browser.close();
