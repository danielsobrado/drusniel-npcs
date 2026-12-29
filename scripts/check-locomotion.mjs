import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { bakeMotion, resolveBeing, placeBones, skeletonOf, NpcMotion, NPC_BONES } from '../package-dist/index.js';
import { fixtures } from './realism-audit.mjs';
import { Vector3, Quaternion } from 'three';
const { checks } = JSON.parse(readFileSync(new URL('../src/config/locomotion.generated.json', import.meta.url)));
const digest = createHash('sha256')
  .update(readFileSync(new URL('../src/config/locomotion.generated.json', import.meta.url)))
  .digest('hex');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--all') continue;
  if (!['--fixture', '--clip'].includes(args[i]) || !args[i + 1] || args[i + 1].startsWith('--')) {
    console.error('Expected --all, --fixture ID or --clip NAME');
    process.exit(2);
  }
  i++;
}
const records = [];
const choose = (key) => (args.includes(key) ? args[args.indexOf(key) + 1] : null);
const percentile = (v, p) => v[Math.ceil(v.length * p) - 1];
function passes(metric, mode, values, threshold) {
  const max = values.at(-1),
    p95 = percentile(values, 0.95);
  return (
    values.length > 0 &&
    values.every(Number.isFinite) &&
    max <= threshold &&
    !(metric === 'slide' && mode === 'live' && p95 > checks.p95)
  );
}
function record(context, metric, values, threshold, unit) {
  const samples = values.length;
  values.sort((a, b) => a - b);
  const max = values.at(-1),
    p95 = percentile(values, 0.95);
  const pass = passes(metric, context.mode, values, threshold);
  records.push({ ...context, commit, digest, metric, unit, samples, p50: percentile(values, 0.5), p95, max, threshold, pass });
  if (!pass) process.exitCode = 1;
}
const q = new Quaternion(),
  r = new Quaternion(),
  v = new Vector3();
function angle(a, b, i) {
  q.fromArray(a, i).normalize();
  r.fromArray(b, i).normalize();
  return (q.angleTo(r) * 180) / Math.PI;
}
function measurePin(pins, track, t, ball, v, slides) {
  const old = pins.get(track);
  if (!old || old.ball !== ball || t < old.t) pins.set(track, { x: v.x, z: v.z, t, ball });
  else {
    slides.push(Math.hypot(v.x - old.x, v.z - old.z));
    old.t = t;
  }
}
function checkFaults() {
  const pins = new Map(),
    slides = [];
  measurePin(pins, 0, 0, false, { x: 0, z: 0 }, slides);
  measurePin(pins, 0, 0.1, false, { x: 0, z: 0.04 }, slides);
  assert.deepEqual(slides, [0.04]);
  assert(!passes('slide', 'live', slides, checks.slide));
  assert(!passes('slide', 'live', [], checks.slide));
  assert(!passes('slide', 'live', [NaN], checks.slide));
  const base = [0, 0, 0, 1],
    turn = (degrees) =>
      angle(base, new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (degrees * Math.PI) / 180).toArray(), 0);
  assert(!passes('snap', 'live', [turn(45) * checks.hz], checks.snap));
  assert(!passes('loop', 'live', [turn(3)], checks.seam));
  assert.equal(angle(base, [0, 0, 0, -1], 0), 0);
}
checkFaults();
function measure(recipe) {
  const dna = resolveBeing({ ...recipe, revision: 4 });
  const motion = new NpcMotion(dna),
    { joints, rig } = skeletonOf(dna),
    baked = bakeMotion(dna);
  const indices = rig.levels.middle,
    width = indices.length * 12;
  const leg = joints[rig.index('LeftUpLeg')][1] - joints[rig.index('LeftFoot')][1];
  for (const name of [...motion.clips, 'slow', 'sprint']) {
    if (choose('--clip') && name !== choose('--clip')) continue;
    const clip = name === 'slow' ? 'walk' : name === 'sprint' ? 'run' : name;
    const speed = motion.locomotion.speeds[name];
    const g = speed ? motion.locomotion.sample(clip, speed) : null;
    const bg = g && motion.locomotion.sample(clip, name === 'slow' ? motion.pace : speed);
    const duration = g ? 1 / g.rate : motion.seconds(clip);
    const period = bg ? bg.stride / speed : duration;
    const block = name === 'sprint' ? motion.clips.length : motion.clips.indexOf(clip);
    const pins = new Map(),
      slides = [[], []],
      penetration = [[], []],
      rates = [],
      seams = [];
    const context = {
      surface: 'flat',
      recipe,
      wear: dna.wear,
      seconds: duration,
      speed: speed ?? 0,
      cycles: checks.cycles,
      fixture: recipe.npcId,
      race: dna.race,
      clip: name,
      mode: 'live'
    };
    let previous,
      first,
      worst = 0,
      worstTime = 0,
      joint = '';
    motion.at({ periodic: true, clip, phase: 0, time: 0, speed, speaking: false });
    const n = Math.ceil(duration * checks.hz);
    for (let i = 0; i <= n * checks.cycles; i++) {
      const phase = (i % n) / n;
      const elapsed = i / n;
      const pose = motion.at({ periodic: true, clip, phase: elapsed, time: duration * elapsed, speed, speaking: false });
      const world = placeBones(joints, pose, rig);
      if (!first) first = pose.turns;
      if (previous)
        for (let b = 0; b < NPC_BONES.length; b++) {
          const a = (angle(pose.turns, previous, b * 4) * n) / duration;
          rates.push(a);
          if (a > worst) {
            worst = a;
            worstTime = duration * elapsed;
            joint = NPC_BONES[b];
          }
          if (a > checks.snap && process.env.TRACE) console.log(name, NPC_BONES[b], phase.toFixed(3), a.toFixed(0));
          if (i % n === 0) seams.push(angle(pose.turns, first, b * 4));
        }
      previous = pose.turns;
      for (const side of ['Left', 'Right']) {
        const bone = rig.index(side + 'Foot'),
          foot = world[bone],
          local = joints[bone];
        const t = g ? (phase + (side === 'Left' ? 0 : 0.5)) % 1 : 0;
        for (const mode of [0, 1]) {
          const profile = mode ? bg : g;
          const stance = profile?.stance ?? 1;
          const track = side + mode;
          if (t >= stance) {
            pins.delete(track);
            continue;
          }
          const ball = name === 'sprint' || t / stance > 0.4;
          const z = (ball ? 0.13 : -0.07) * leg;
          if (!mode)
            v.set(0, -0.1 * leg, z)
              .applyQuaternion(q.fromArray(foot.turn))
              .add(new Vector3(...foot.at));
          else {
            const frame = phase * 32,
              row = Math.floor(frame) % 32;
            const pos = (r, k) => {
              const j = (block * 32 + r) * width + indices.indexOf(bone) * 12 + k * 4;
              return baked[j] * local[0] + baked[j + 1] * (local[1] - 0.1 * leg) + baked[j + 2] * z + baked[j + 3];
            };
            v.fromArray([0, 1, 2].map((k) => pos(row, k) + (pos((row + 1) % 32, k) - pos(row, k)) * (frame % 1)));
          }
          v.z += elapsed * (speed ?? 0) * (mode ? period : duration);
          measurePin(pins, track, t, ball, v, slides[mode]);
          penetration[mode].push(Math.max(0, -v.y));
        }
      }
    }
    record({ ...context, worstTime, joint }, 'snap', rates, checks.snap, 'deg/s');
    record(context, 'loop', seams, checks.seam, 'deg');
    for (const mode of [0, 1]) {
      const key = { ...context, mode: mode ? 'baked' : 'live' };
      record(key, 'slide', slides[mode], mode ? checks.baked : checks.slide, 'm');
      record(key, 'penetration', penetration[mode], mode ? 0.008 : checks.penetration, 'm');
    }
  }
}
for (const recipe of fixtures(args.includes('--all')))
  if (!choose('--fixture') || recipe.npcId === choose('--fixture')) measure(recipe);
if (!records.length) {
  console.error('No matching fixtures or clips');
  process.exit(2);
}
mkdirSync('artifacts/realism', { recursive: true });
writeFileSync('artifacts/realism/motion.jsonl', records.map((r) => JSON.stringify(r)).join('\n') + '\n');
const failed = records.filter((r) => !r.pass);
console.log(records.length, 'metrics,', failed.length, 'failures');
for (const r of failed.slice(0, 24))
  console.log(r.mode, r.metric, r.max, 'npm run check:locomotion -- --all --fixture', r.fixture, '--clip', r.clip);
