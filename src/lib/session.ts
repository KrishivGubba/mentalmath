import { generate } from './generate';
import type { DrillConfig, Problem, Rng } from './types';

/**
 * Problem stream for one session: weighted draw from the mix, never repeating a
 * problem within the session unless the mix is too small to avoid it.
 */
export function createSource(config: DrillConfig, rng: Rng = Math.random): () => Problem | null {
  const seen = new Set<string>();
  let fixedIdx = 0;
  const entries = config.mix.filter((e) => e.weight > 0);
  const total = entries.reduce((s, e) => s + e.weight, 0);

  const draw = (): Problem => {
    let r = rng() * total;
    let entry = entries[entries.length - 1];
    for (const e of entries) {
      r -= e.weight;
      if (r < 0) {
        entry = e;
        break;
      }
    }
    return generate(entry.spec, rng, entry.missing ?? config.missingRate);
  };

  return () => {
    if (config.fixed) return config.fixed[fixedIdx++] ?? null;
    if (!entries.length) return null;
    for (let i = 0; i < 400; i++) {
      const p = draw();
      if (!seen.has(p.text)) {
        seen.add(p.text);
        return p;
      }
    }
    // Every problem this mix can make has been used; start a fresh cycle.
    seen.clear();
    const p = draw();
    seen.add(p.text);
    return p;
  };
}
