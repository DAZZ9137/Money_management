// src → 저장소 맨 위(GitHub Pages 배포용): core.js + app.js + style.css를 index.html 하나로 합치고 PWA 파일을 복사한다.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';

const core = (await readFile('src/core.js', 'utf8')).replace(/^export\s+/gm, '');
const drive = await readFile('src/drive.js', 'utf8');
const app = await readFile('src/app.js', 'utf8');
const css = await readFile('src/style.css', 'utf8');
const tpl = await readFile('src/index.template.html', 'utf8');
const html = tpl.replace('/*CSS*/', () => css).replace('/*JS*/', () => `${core}\n${drive}\n${app}`);
const OUT = process.argv[2] || '.';
await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/index.html`, html);
for (const f of ['manifest.webmanifest', 'sw.js', 'icon.svg']) await copyFile(`src/${f}`, `${OUT}/${f}`);
console.log(`${OUT}/index.html ${(html.length / 1024).toFixed(1)} KB`);
