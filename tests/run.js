// Loads every test file, runs them, and reports: on the page in a browser, on the console
// (with a failing exit code) in Node.
import { run } from './harness.js';
import './targets.test.js';
import './energy.test.js';
import './phase.test.js';
import './stats.test.js';
import './safety.test.js';
import './pattern.test.js';
import './photo.test.js';
import './recipe.test.js';
import './shopping.test.js';
import './barcode.test.js';
import './drift.test.js';
import './lapse.test.js';
import './comeback.test.js';
import './pause.test.js';
import './why.test.js';
import './weighOnly.test.js';
import './timing.test.js';
import './health.test.js';
import './foodMatch.test.js';
import './family.test.js';
import './portion.test.js';
import './combos.test.js';
import './meals.test.js';
import './quality.test.js';
import './nutrients.test.js';
import './chatText.test.js';
import './rewards.test.js';
import './labs.test.js';
import './tips.test.js';
import './articles.test.js';
import './golden.test.js';
import './fit.test.js';
import './clinical.test.js';
import './store.test.js';
import './mcp.test.js';
import './mcpProxy.test.js';

const results = await run();
const failed = results.filter(r => !r.ok);
const summary = `${results.length - failed.length} of ${results.length} passed`;

if (typeof document !== 'undefined') {
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  document.title = `${failed.length ? '✗' : '✓'} ${summary}`;
  document.body.innerHTML = `<h1 id="summary" data-failed="${failed.length}">${failed.length ? '✗' : '✓'} ${summary}</h1><ul>${results.map(r =>
    `<li class="${r.ok ? 'ok' : 'bad'}">${r.ok ? '✓' : '✗'} ${esc(r.name)}${r.ok ? '' : `<pre>${esc(r.error)}</pre>`}</li>`).join('')}</ul>`;
} else {
  for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `\n    ${r.error}`}`);
  console.log(summary);
  if (failed.length) globalThis.process?.exit(1);
}
