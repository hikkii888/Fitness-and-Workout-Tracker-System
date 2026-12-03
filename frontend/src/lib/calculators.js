/** Estimated one-rep max from a set of `reps` at `weight`, using three common formulas. */
export function oneRepMax(weight, reps) {
  const w = Number(weight);
  const r = Math.round(Number(reps));
  if (!(w > 0) || !(r >= 1) || r > 30) return null;
  if (r === 1) return { epley: w, brzycki: w, lombardi: w, average: w };
  const epley = w * (1 + r / 30);
  const brzycki = r < 37 ? w * (36 / (37 - r)) : epley;
  const lombardi = w * r ** 0.1;
  return { epley, brzycki, lombardi, average: (epley + brzycki + lombardi) / 3 };
}

/** Rough reps you can do at a given percentage of your 1RM (inverse Epley), for training zones. */
export const PERCENT_TABLE = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50].map((percent) => ({
  percent,
  reps: percent === 100 ? 1 : Math.max(1, Math.round(30 * (100 / percent - 1))),
}));

export const DEFAULT_PLATES = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};
export const DEFAULT_BAR = { kg: 20, lb: 45 };

/**
 * Plates to load on EACH side of the bar to reach `target`, using the largest plates first.
 * `available` is a list of plate sizes (unlimited pairs of each).
 */
export function platesPerSide(target, bar, available) {
  const total = Number(target);
  const barWeight = Number(bar);
  if (!(total > 0) || !(barWeight >= 0)) return { error: 'Enter a target weight.' };
  if (total < barWeight) return { error: 'The target is lighter than the bar.' };
  const plates = [...new Set(available.map(Number).filter((plate) => plate > 0))].sort((a, b) => b - a);
  let remaining = Math.round(((total - barWeight) / 2) * 1000) / 1000;
  const perSide = [];
  for (const plate of plates) {
    const count = Math.floor((remaining + 1e-9) / plate);
    if (count > 0) {
      perSide.push({ plate, count });
      remaining = Math.round((remaining - count * plate) * 1000) / 1000;
    }
  }
  const loadedPerSide = perSide.reduce((sum, item) => sum + item.plate * item.count, 0);
  return {
    perSide,
    achieved: Math.round((barWeight + loadedPerSide * 2) * 1000) / 1000,
    leftoverPerSide: remaining,
  };
}
