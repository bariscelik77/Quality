// Prepares an update of the web pages (REL-023). Run after every change to js/, css/ or a page's list of files:
//   node views/Cycling/ridevideo/tools/release.mjs
//
// Why: browsers and reelmetry.pages.dev keep each file for about 10 minutes. With fixed names, a page could get
// some files from before an update and some from after it, and stop working. So the pages never load js/app.js itself:
// they load a copy in a folder named after its content (js/r-1a2b3c4d5e/app.js). A folder never changes once it is
// live, so a page always gets one complete version, old or new.
//
// Edit only js/*.js and css/*.css, never the r- folders. This script never deletes a folder, because a page kept in a
// cache still asks for its own one (about 0.5 MB each). A folder that was never merged to main may be deleted by hand.
// Undo an update by restoring js/ and css/ and running this again: a plain "git revert" would delete the folder in use.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PAGES = ['home.html', 'index.html', 'pro.html', 'quick-start.html'];
const DIRS = ['js', 'css'];
const LINK = /\b(src|href)="(js|css)\/(?:r-[0-9a-f]+\/)?([\w-]+\.(?:js|css))(?:\?v=\d+)?"/g;

/** the copies sit one folder deeper, so "../img" and "../music" become "../../img" and "../../music" */
const deeper = text => text.replace(/(['"`(])\.\.\//g, '$1../../');

const named = files => {
  const hash = createHash('sha256');
  for (const [file, text] of files) hash.update(`${file}\0${text}\0`);
  return 'r-' + hash.digest('hex').slice(0, 10);
};
const read = (root, folder, change) => new Map(DIRS.flatMap(d => {
  const at = join(root, d, folder); if (!existsSync(at)) return [];
  return readdirSync(at).filter(f => f.endsWith('.' + d)).sort().map(f => [`${d}/${f}`, change(readFileSync(join(at, f), 'utf8'))]);
}));

/** what the newest folder must hold: { name, files: Map('js/app.js' → text) } */
export function wanted(root) { const files = read(root, '', deeper); return { name: named(files), files }; }

const copyOf = (name, file) => file.replace('/', `/${name}/`);
const relink = (html, name) => html.replace(LINK, (_, attr, dir, file) => `${attr}="${dir}/${name}/${file}"`);

export function release(root) {
  const { name, files } = wanted(root);
  for (const d of DIRS) mkdirSync(join(root, d, name), { recursive: true });
  for (const [file, text] of files) writeFileSync(join(root, copyOf(name, file)), text);
  for (const p of PAGES) writeFileSync(join(root, p), relink(readFileSync(join(root, p), 'utf8'), name));
  return name;
}

/** what is not ready to publish, in words; empty when all is well */
export function problems(root) {
  const { name, files } = wanted(root), out = [];
  for (const d of DIRS) if (!existsSync(join(root, d, name))) out.push(`${d}/ has changes the pages do not load yet: run tools/release.mjs`);
  // a folder's name is made from its content, so a folder changed by hand, or half deleted, no longer fits its name
  const folders = new Set(DIRS.flatMap(d => readdirSync(join(root, d)).filter(f => f.startsWith('r-'))));
  for (const f of folders) if (named(read(root, f, t => t)) !== f) out.push(`folder ${f} was changed by hand`);
  // forms this script does not follow would quietly stay on a fixed name
  for (const [file, text] of files) if (/^export\b[^;'"]*\bfrom\s*['"]\./m.test(text) || /\bimport\(\s*['"`]\./.test(text) || /['"`]\.?\/?(js|css)\/[\w-]/.test(text)) out.push(`${file}: load other files only with a plain "import … from './x.js'"`);
  for (const p of PAGES) { const html = readFileSync(join(root, p), 'utf8'); if (relink(html, name) !== html) out.push(`${p} does not load ${name}`);
    for (const [, url] of html.matchAll(/\b(?:src|href)\s*=\s*["']?\s*((?:\.?\/)?(?:js|css)\/[^"'\s>]*)/g)) if (!url.startsWith(`js/${name}/`) && !url.startsWith(`css/${name}/`)) out.push(`${p}: write ${url} as src="js/…" or href="css/…"`); }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  console.log('Pages now load', release(root));
}
