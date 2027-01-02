// Old cached files next to new ones (REL-023). Run: node --test views/Cycling/ridevideo/tests/release.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, problems, release } from '../tools/release.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const copy = from => { const to = mkdtempSync(join(tmpdir(), 'reel-')); for (const f of ['js', 'css', ...PAGES]) if (existsSync(join(from, f))) cpSync(join(from, f), join(to, f), { recursive: true }); return to; };
/** every file of a site: address → text */
const filesOf = (root, dir = root, out = new Map()) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) filesOf(root, p, out); else out.set(relative(root, p).replaceAll('\\', '/'), readFileSync(p, 'utf8')); } return out; };

/** all script and style addresses a page asks for, following the imports, when the page and its files come from `site` */
function needs(site, page) {
  const seen = new Set(), todo = [...site.get(page).matchAll(/\b(?:src|href)="((?:js|css)\/[^"?]+)/g)].map(m => m[1]);
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
    for (const m of (site.get(f) ?? '').matchAll(/^import\b[^;]*?['"](\.[^'"]+)['"]/gm)) todo.push(posix.join(posix.dirname(f), m[1]));
  }
  return seen;
}
/** Files that can reach a page in the wrong version. A cache may answer each address with the old or the new site, so a
    page is safe only if every address it needs exists and reads the same in whichever site has it. */
function mixable(before, after) {
  const bad = [];
  for (const [which, site] of [['old', before], ['new', after]]) for (const page of PAGES) for (const f of needs(site, page)) {
    if (!after.has(f) || (before.has(f) && before.get(f) !== after.get(f))) bad.push(`${which} ${page}: ${f}`);
  }
  return bad;
}
/** the update that broke the editor on 2 Jan 2027: route.js gets a new export and other files use it at once */
function change(root, n = 1) {
  appendFileSync(join(root, 'js/route.js'), `\nexport const added${n} = ${n};\n`);
  writeFileSync(join(root, 'js/looks.js'), `import { added${n} } from './route.js';\n` + readFileSync(join(root, 'js/looks.js'), 'utf8'));
  appendFileSync(join(root, 'css/app.css'), `\n.added${n} { color: red; }\n`);
}

test('the pages are ready to publish', () => assert.deepEqual(problems(ROOT), []));

test('every file a page needs exists, pictures and music included', () => {
  const site = filesOf(ROOT);
  for (const page of PAGES) {
    const all = needs(site, page); assert.ok(all.size > 1, page);
    for (const f of all) {
      assert.ok(site.has(f), f); assert.match(f, /^(js|css)\/r-[0-9a-f]{10}\//);
      for (const m of site.get(f).matchAll(/['"`(](\.\.\/[^'"`)$]+)/g)) assert.ok(existsSync(join(ROOT, posix.join(posix.dirname(f), m[1]))), `${f}: ${m[1]}`);
    }
  }
});

test('with fixed file names an update can mix old and new files', () => {
  const root = copy(ROOT);
  for (const p of PAGES) writeFileSync(join(root, p), readFileSync(join(root, p), 'utf8').replace(/\/r-[0-9a-f]+\//g, '/'));
  const before = filesOf(root); change(root);
  const bad = mixable(before, filesOf(root));
  assert.ok(bad.includes('new index.html: js/route.js') && bad.includes('new pro.html: js/looks.js'), bad.join());
  rmSync(root, { recursive: true });
});

test('after an update no page can mix old and new files, whatever a cache kept', () => {
  const root = copy(ROOT), live = filesOf(root);
  for (let n = 1; n <= 5; n++) { // also five runs before one merge, or five merges in ten minutes
    const before = filesOf(root); change(root, n);
    assert.notDeepEqual(problems(root), []); // forgetting the script is noticed
    release(root);
    assert.deepEqual(problems(root), []);
    assert.deepEqual(mixable(before, filesOf(root)), []);
    assert.deepEqual(mixable(live, filesOf(root)), []);
  }
  const before = filesOf(root); release(root);
  assert.deepEqual(filesOf(root), before); // running it twice changes nothing
  rmSync(root, { recursive: true });
});

test('going back to an earlier version is safe too', () => {
  const root = copy(ROOT), saved = copy(ROOT), first = release(root);
  change(root); release(root); const before = filesOf(root);
  for (const f of ['js/route.js', 'js/looks.js', 'css/app.css']) cpSync(join(saved, f), join(root, f));
  assert.equal(release(root), first);
  assert.deepEqual(mixable(before, filesOf(root)), []);
  rmSync(root, { recursive: true }); rmSync(saved, { recursive: true });
});

test('mistakes that would bring fixed names back are noticed', () => {
  const html = (find, put) => r => { const at = join(r, 'index.html'), t = readFileSync(at, 'utf8'); assert.match(t, find); writeFileSync(at, t.replace(find, put)); };
  const js = line => r => appendFileSync(join(r, 'js/app.js'), line);
  for (const spoil of [html(/src="js\/r-\w+\/pro\.js"/, "src='js/pro.js'"), html(/src="js\/r-\w+\/pro\.js"/, 'src="./js/pro.js"'), js("\nexport { hav } from './telemetry.js';\n"), js("\nimport('./pro.js');\n"), js("\nfetch('js/pro.js');\n")]) {
    const root = copy(ROOT); spoil(root); release(root); assert.notDeepEqual(problems(root), [], String(spoil)); rmSync(root, { recursive: true });
  }
  const root = copy(ROOT), old = release(root); change(root); release(root);
  appendFileSync(join(root, 'js', old, 'route.js'), '// edited'); assert.notDeepEqual(problems(root), []); rmSync(root, { recursive: true });
});
