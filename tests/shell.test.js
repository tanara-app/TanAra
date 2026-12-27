// There is no build step, so nothing else notices a file that is gone or a name that is no longer exported: every module the app
// loads must exist, export what is asked of it, and be in the offline list of sw.js, and that list must hold nothing that is gone.
import { suite, test, eq } from './harness.js';

const node = typeof process !== 'undefined' && !!process.versions?.node;
const root = new URL('../', import.meta.url);
const read = async path => {
  if (node) { const { readFile } = await import('node:fs/promises'); return readFile(new URL(path, root), 'utf8').catch(() => null); }
  const res = await fetch(new URL(path, root)); return res.ok ? res.text() : null;
};
const bare = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const join = (from, to) => new URL(to, new URL(from, 'http://x/')).pathname.slice(1);
const FROM = /(?:import|export)\s+(?:([\w$]+)\s*,?\s*)?(?:\*\s+as\s+[\w$]+|\{([^}]*)\})?\s*from\s*['"](\.[^'"]+)['"]/g;
const LAZY = /import\(\s*['"](\.[^'"]+)['"]\s*\)/g;

// everything reachable from a page: path → { code, asks: [[path, names]] }
const graphs = {};
async function walk(from = 'index.html') {
  if (graphs[from]) return graphs[from];
  const graph = graphs[from] = new Map(), page = await read(from), todo = [...page.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)"/g)].map(m => m[1]);
  while (todo.length) {
    const path = todo.pop();
    if (graph.has(path)) continue;
    const text = await read(path), code = text && bare(text), asks = [];
    graph.set(path, { code, asks });
    if (!code || !path.endsWith('.js')) continue;
    for (const [, , names, to] of code.matchAll(FROM)) asks.push([join(path, to), (names || '').split(',').map(n => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)]);
    for (const [, to] of code.matchAll(LAZY)) asks.push([join(path, to), []]);
    todo.push(...asks.map(a => a[0]));
  }
  return graph;
}
const shell = async () => [...(await read('sw.js')).match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g)].map(m => m[1]);

suite('The app\'s files', () => {
  // the sign-in page of the MCP is a page of its own, opened online only
  const both = async () => new Map([...await walk(), ...await walk('oauth.html')]);
  test('every file the app loads exists', async () => {
    eq([...await both()].filter(([, f]) => f.code == null).map(([p]) => p), []);
  });
  test('every name a module asks for is exported by the other', async () => {
    const files = await both(), missing = [];
    for (const [path, { asks }] of files) for (const [to, names] of asks) {
      const code = files.get(to)?.code || '';
      for (const n of names) if (!new RegExp(`export\\s+(?:async\\s+)?(?:function\\*?|class)\\s+${n.replace('$', '\\$')}\\b|export\\s+(?:const|let)\\s[^;]*?(?<![\\w$.])${n.replace('$', '\\$')}\\s*[=,}]|export\\s*\\{[^}]*\\b${n.replace('$', '\\$')}\\b[^}]*\\}`).test(code)) missing.push(`${path}: ${n} of ${to}`);
    }
    eq(missing, []);
  });
  test('all of it is in the offline list', async () => {
    const list = await shell();
    eq([...(await walk()).keys()].filter(p => !list.includes(p)), []);
  });
  test('the offline list has nothing that is gone, and nothing twice', async () => {
    const list = await shell(), gone = [];
    for (const p of list) if (p && !(node ? await import('node:fs').then(fs => fs.existsSync(new URL(p, root))) : (await fetch(new URL(p, root), { method: 'HEAD' })).ok)) gone.push(p);
    eq([gone, list.filter((p, i) => list.indexOf(p) !== i)], [[], []]);
  });
});
