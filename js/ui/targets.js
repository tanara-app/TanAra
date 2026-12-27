// Working the targets out again from what is known now.
import * as store from '../data/store.js';
import { nextTargets } from '../domain/energy.js';
import { sortedWeights, logMarks } from '../domain/stats.js';
import { today } from '../lib/dates.js';

export function latestWeight() {
  const w = sortedWeights(store.get().weights);
  return w.length ? Number(w[w.length - 1].kg) : null;
}

// From the latest logged weight, and from the measured energy use once the log is long enough for one (see energy.js). Manual
// overrides are cleared.
export function recalcTargets() {
  const p = store.profile(), s = store.get(), kg = latestWeight() ?? p.targets?.baseWeight;
  const { t } = nextTargets(p, s.entries, s.weights, kg, today(), logMarks(s.ai_notes));
  store.saveProfile({ ...p, targets: { kcal: t.kcal, protein: t.protein, baseWeight: kg, computedAt: today(), tdee: t.tdee, source: t.measured ? 'measured' : 'formula' } });
  return t;
}
