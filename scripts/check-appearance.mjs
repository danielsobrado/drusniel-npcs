export function checkAppearance({ face, cloth, motion, cuts, grip, wear, atlas }, cultures) {
  const valid = (ok, field) => {
    if (!ok) throw new Error(`Invalid appearance setting: ${field}`);
  };
  valid(Object.keys(cuts).length === Object.keys(cultures).length, 'cuts');
  for (const key of Object.keys(cultures)) {
    const cut = cuts[key];
    valid(cut?.length === 5 && cut.every(Number.isFinite) && Math.abs(cut[0]) <= 0.1 && cut.slice(1).every(v => v > 0 && v <= 0.2), key);
  }
  for (const key of ['chin', 'jaw', 'cheeks', 'nose']) {
    const row = face.correlations[key];
    valid(row?.length === 4 && row.reduce((sum, n) => sum + Math.abs(n), 0) <= 0.801, key);
  }
  const { correlations, ...dimensions } = face;
  for (const group of [dimensions, cloth, motion, grip, wear, atlas]) {
    for (const [k,v] of Object.entries(group)) valid(Number.isFinite(v) && v > 0, k);
  }
  for (const value of [face.columns, face.rows]) valid(Number.isInteger(value) && value % 2 === 0 && value >= 40 && value <= 100, 'face grid');
  valid(Number.isInteger(wear.count) && wear.count <= 16 && wear.strength <= 1, "wear");
  valid(Number.isInteger(grip.samples) && grip.samples <= 24, 'grip samples');
  valid([grip.pole, grip.shield, grip.hammer, grip.pick].every(r => r >= 0.005 && r < 0.04), 'grip radius');
  valid(Number.isInteger(cloth.folds) && cloth.folds <= 24, 'folds');
  valid(motion.anticipation < motion.impact && motion.impact < motion.rebound && motion.rebound < 1, 'impact');
}
