// src → 저장소 맨 위(GitHub Pages 배포용): core·sqlite·broker·history·drive·app·views_asset·views_main·period·views_period·views_history.js + style.css를 index.html 하나로 합치고 PWA 파일을 복사한다.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';

const strip = (s) => s.replace(/^import .*$/gm, '').replace(/^export\s+/gm, '');
const core = strip(await readFile('src/core.js', 'utf8'));
const sqlite = strip(await readFile('src/sqlite.js', 'utf8'));
const broker = strip(await readFile('src/broker.js', 'utf8'));
const history = strip(await readFile('src/history.js', 'utf8'));
const views = ['views_asset', 'views_main', 'period', 'views_period', 'invest_month', 'invest_v2', 'views_history', 'estate_board', 'estate_auto'].map((f) => readFile(`src/${f}.js`, 'utf8'));
const viewsJs = (await Promise.all(views)).join('\n');
const drive = (await readFile('src/drive.js', 'utf8')) + '\n' + (await readFile('src/secret.js', 'utf8')) + '\n' + (await readFile('src/detail.js', 'utf8'));
const app = await readFile('src/app.js', 'utf8');
const css = await readFile('src/style.css', 'utf8');
const tpl = await readFile('src/index.template.html', 'utf8');
const html = tpl.replace('/*CSS*/', () => css).replace('/*JS*/', () => `${core}\n${sqlite}\n${broker}\n${history}\n${drive}\n${app}\n${viewsJs}`);
const OUT = process.argv[2] || '.';
await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/index.html`, html);
const VER = (await readFile('src/app.js', 'utf8')).match(/APP_VERSION = '([^']+)'/)[1];
await writeFile(`${OUT}/version.json`, JSON.stringify({ version: VER }) + '\n');
for (const f of ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) await copyFile(`src/${f}`, `${OUT}/${f}`);
// PDF 읽기(pdf.js, Apache-2.0): 증권사 PDF를 가져올 때만 불러온다
await mkdir(`${OUT}/vendor`, { recursive: true });
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs', 'pdfjs-LICENSE.txt']) await copyFile(`src/vendor/${f}`, `${OUT}/vendor/${f}`);
console.log(`${OUT}/index.html ${(html.length / 1024).toFixed(1)} KB`);

// 서비스 워커 캐시 이름을 앱 버전에 맞춤(버전만 올리면 캐시도 새로 받음)
await writeFile(`${OUT}/sw.js`, (await readFile('src/sw.js', 'utf8')).replace(/jasan-app-v[0-9.]+/, `jasan-app-v${VER}`));
