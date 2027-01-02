// Prepares an update of the web pages (REL-023). Run after every change to js/, css/ or a page's list of files:
//   node views/Cycling/ridevideo/tools/release.mjs
//
// Why: browsers and reelmetry.pages.dev keep each file for about 10 minutes. With fixed names, a page could get
// some files from before an update and some from after it, and stop working. So the pages never load js/app.js itself:
// they load a copy in a folder named after its content (js/r-1a2b3c4d5e/app.js). A folder never changes once it is
// live, so a page always gets one complete version, old or new.
//
// Edit only js/*.js and css/*.css, never the r- folders. The last KEEP folders stay, because a page kept in a cache
// still asks for its own folder. For the same reason, undo an update by restoring js/ and css/ and running this again:
// a plain "git revert" would delete the folder that kept pages still use.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PAGES = ['home.html', 'index.html', 'pro.html', 'quick-start.html'];
export const KEEP = 3;
const DIRS = ['js', 'css'], LIST = 'releases.json';
const LINK = /\b(src|href)="(js|css)\/(?:r-[0-9a-f]+\/)?([\w-]+\.(?:js|css))(?:\?v=\d+)?"/g;

/** the copies sit one folder deeper, so "../img" and "../music" become "../../img" and "../../music" */
const deeper = text => text.replace(/(['"`(])\.\.\//g, '$1../../');

/** what the newest folder must hold: { name, files: Map('js/app.js' → text) } */
export function wanted(root) {
  const files = new Map(), hash = createHash('sha256');
  for (const d of DIRS) for (const f of readdirSync(join(root, d)).filter(f => f.endsWith('.' + d)).sort()) {
    const text = deeper(readFileSync(join(root, d, f), 'utf8'));
    files.set(`${d}/${f}`, text);
    hash.update(`${d}/${f}\0${text}\0`);
  }
  return { name: 'r-' + hash.digest('hex').slice(0, 10), files };
}

const copyOf = (name, file) => file.replace('/', `/${name}/`);
const relink = (html, name) => html.replace(LINK, (_, attr, dir, file) => `${attr}="${dir}/${name}/${file}"`);
const listOf = root => existsSync(join(root, LIST)) ? JSON.parse(readFileSync(join(root, LIST), 'utf8')) : [];

export function release(root) {
  const { name, files } = wanted(root);
  for (const d of DIRS) { rmSync(join(root, d, name), { recursive: true, force: true }); mkdirSync(join(root, d, name)); }
  for (const [file, text] of files) writeFileSync(join(root, copyOf(name, file)), text);
  for (const p of PAGES) writeFileSync(join(root, p), relink(readFileSync(join(root, p), 'utf8'), name));
  const keep = [name, ...listOf(root).filter(n => n !== name)].slice(0, KEEP);
  writeFileSync(join(root, LIST), JSON.stringify(keep) + '\n');
  for (const d of DIRS) for (const f of readdirSync(join(root, d))) if (/^r-/.test(f) && !keep.includes(f)) rmSync(join(root, d, f), { recursive: true });
  return name;
}

/** what is not ready to publish, in words; empty when all is well */
export function problems(root) {
  const { name, files } = wanted(root), out = [];
  if (listOf(root)[0] !== name) out.push(`js/ or css/ changed since the last release: run tools/release.mjs`);
  for (const [file, text] of files) {
    const at = join(root, copyOf(name, file));
    if (!existsSync(at) || readFileSync(at, 'utf8') !== text) out.push(`${copyOf(name, file)} is missing or was edited by hand`);
  }
  for (const p of PAGES) { const html = readFileSync(join(root, p), 'utf8'); if (relink(html, name) !== html) out.push(`${p} does not load ${name}`); }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  console.log('Pages now load', release(root));
}
