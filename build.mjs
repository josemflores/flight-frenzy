// Bundles and minifies everything into one self-contained file: dist/index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync, brotliCompressSync } from 'node:zlib';

const { outputFiles } = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false });
const js = outputFiles[0].text.trim().replace(/<\/script/gi, '<\\/script');
const html = readFileSync('index.html', 'utf8')
  .replace(/<style>([\s\S]*?)<\/style>/, (_, css) => `<style>${css.trim().replace(/\n/g, '')}</style>`)
  .replace('<script type="module" src="src/main.js"></script>', () => `<script>${js}</script>`);
if (!html.includes(js)) throw Error('index.html no longer has the script tag this build replaces');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
const kb = n => (n / 1024).toFixed(1) + ' KB';
console.log(`dist/index.html  ${kb(html.length)}  gzip ${kb(gzipSync(html, { level: 9 }).length)}  brotli ${kb(brotliCompressSync(html).length)}`);
