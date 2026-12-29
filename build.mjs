// card.js is the entry Home Assistant loads on every page; the card with three.js is a chunk next to it.
import { readdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const out = 'custom_components/floor_plan_3d/www';
for (const file of readdirSync(out)) if (file.endsWith('.js')) rmSync(`${out}/${file}`); // no old chunk stays
await build({ entryPoints: { card: 'src/loader.js' }, outdir: out, bundle: true, splitting: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'eof', chunkNames: '[name]-[hash]' });
