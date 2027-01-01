const requireValue = (ok, path) => {
  if (!ok) throw new Error('Invalid ' + path);
};
function fields(data, keys, path) {
  requireValue(data && Object.keys(data).sort().join(' ') === keys.split(' ').sort().join(' '), path);
}
function finite(data, path) {
  if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data)) finite(value, path + '.' + key);
  } else requireValue(Number.isFinite(data), path);
}
function basic(data, keys, name) {
  fields(data, 'version ' + keys, name);
  requireValue(data.version === 1, name + '.version');
  finite(data, name);
}
export function realism(data) {
  basic(data, 'morphology uneven muscle eyes groom surface cloth tiers panels', 'realism');
  fields(data.panels, 'linen wool leather mail plate', 'realism.panels');
  for (const [key, v] of Object.entries(data.panels))
    requireValue(v.length === 6 && v.every((n) => n >= 0) && v[3] > 0, 'realism.panels.' + key);
  fields(data.morphology, 'human elf darkElf dwarf goblin orc gnome giant rakhnid serpent', 'realism.morphology');
  for (const [race, v] of Object.entries(data.morphology))
    requireValue(
      v.length === 9 && v.every((n, i) => (i === 6 || i === 7 ? Math.abs(n) < 0.1 : n > 0 && n < 2)),
      'realism.morphology.' + race
    );
  for (const [section, keys] of Object.entries({
    uneven: 'nose mouth brow jaw',
    muscle: 'upper thigh calf tool',
    eyes: 'fixation micro blink',
    groom: 'taper variation',
    surface: 'warmth shadow wet',
    cloth: 'seam fold',
    tiers: 'dialogue near enter exit nearEnter nearExit highMs lowMs'
  })) {
    fields(data[section], keys, 'realism.' + section);
    for (const [k, n] of Object.entries(data[section])) requireValue(n > 0, 'realism.' + section + '.' + k);
  }
  const t = data.tiers;
  requireValue(
    t.dialogue === 2 && t.near >= 2 && t.enter < t.exit && t.exit < t.nearEnter && t.nearEnter < t.nearExit && t.lowMs < t.highMs,
    'realism.tiers'
  );
}
export function locomotion(data) {
  basic(data, 'gaits actions recovery limits checks', 'locomotion');
  fields(data.gaits, 'slow walk run sprint', 'locomotion.gaits');
  let speed = 0;
  for (const key of ['slow', 'walk', 'run', 'sprint']) {
    const g = data.gaits[key],
      path = 'locomotion.gaits.' + key;
    fields(g, 'cadence stride stance lift lean bob sway pelvis chest arm elbow lag elbowMs wristMs', path);
    requireValue(
      Object.values(g).every((v) => v > 0) && g.stance < 1 && g.elbowMs < g.wristMs && g.stride * g.cadence > speed,
      path
    );
    speed = g.stride * g.cadence;
  }
  fields(
    data.actions,
    'idle guard talk hammer tend pray sow harvest dig chop craft inspect buy sell strike block dodge greet',
    'locomotion.actions'
  );
  fields(data.recovery, 'walk run sprint', 'locomotion.recovery');
  for (const [k, v] of Object.entries(data.recovery))
    requireValue(
      v.length === 5 &&
        v[0][0] === 0 &&
        v.at(-1)[0] === 1 &&
        v.every((row, i) => row.length === 4 && (!i || row[0] > v[i - 1][0])),
      'locomotion.recovery.' + k
    );
  fields(data.limits, 'elbow knee wrist deviation ankle head yaw roll', 'locomotion.limits');
  for (const [k, v] of Object.entries(data.limits)) requireValue(v.length === 2 && v[0] < v[1], 'locomotion.limits.' + k);
  fields(data.checks, 'hz cycles slide p95 baked penetration snap seam', 'locomotion.checks');
  for (const [k, v] of Object.entries(data.checks)) requireValue(v > 0, 'locomotion.checks.' + k);
}
