// src → 저장소 맨 위(GitHub Pages 배포용): core·sqlite·drive·app·views_asset.js + style.css를 index.html 하나로 합치고 PWA 파일을 복사한다.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';

const strip = (s) => s.replace(/^import .*$/gm, '').replace(/^export\s+/gm, '');
const core = strip(await readFile('src/core.js', 'utf8'));
const sqlite = strip(await readFile('src/sqlite.js', 'utf8'));
const views = (await readFile('src/views_asset.js', 'utf8')) + '\n' + (await readFile('src/views_main.js', 'utf8'));
const drive = await readFile('src/drive.js', 'utf8');
const app = await readFile('src/app.js', 'utf8');
const css = await readFile('src/style.css', 'utf8');
const tpl = await readFile('src/index.template.html', 'utf8');
const html = tpl.replace('/*CSS*/', () => css).replace('/*JS*/', () => `${core}\n${sqlite}\n${drive}\n${app}\n${views}`);
const OUT = process.argv[2] || '.';
await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/index.html`, html);
for (const f of ['manifest.webmanifest', 'sw.js', 'icon.svg']) await copyFile(`src/${f}`, `${OUT}/${f}`);
console.log(`${OUT}/index.html ${(html.length / 1024).toFixed(1)} KB`);
