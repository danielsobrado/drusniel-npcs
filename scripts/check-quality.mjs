/** What config/quality*.yaml must hold to. Throws with the place that is wrong. */
const need = (fine, words) => {
  if (!fine) throw new Error(`config/quality: ${words}`);
};
const number = (value, name, least = 0, most = Infinity) => need(typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most, `${name} has to be a number from ${least} to ${most}, not ${value}`);
const whole = (value, name, least) => need(Number.isInteger(value) && value >= least, `${name} has to be a whole number from ${least}, not ${value}`);
const rising = (values, names) => need(values.every((value, i) => i === 0 || value > values[i - 1]), `${names} have to rise`);

export function checkQuality({ crowd, close, builder }) {
  for (const key of ['simpler', 'flat', 'gone', 'margin', 'shadowRoom', 'shadowWithin']) number(crowd[key], `crowd.${key}`);
  number(crowd.band, 'crowd.band', 0, 0.2);
  whole(crowd.copies, 'crowd.copies', 1);
  number(close.near, 'close.near');
  whole(close.most, 'close.most', 0);
  rising([close.near, close.far, crowd.simpler * (1 - crowd.band)], 'close.near, close.far and crowd.simpler');
  rising([crowd.simpler * (1 + crowd.band), crowd.flat * (1 - crowd.band)], 'crowd.simpler and crowd.flat, with their band,');
  rising([crowd.flat * (1 + crowd.band), crowd.gone], 'crowd.flat, with its band, and crowd.gone');
  need(close.retry?.length === 2 && close.retry[0] > 0 && close.retry[1] >= close.retry[0], 'close.retry has to be a first wait and a longest one');
  number(builder.cacheMegabytes, 'builder.cacheMegabytes', 0, 1024);
}

export function checkQualityTests({ budgets, sweep, pairs, extremes }) {
  for (const group of ['trade', 'creature']) {
    for (const level of ['near', 'middle', 'far']) {
      const { most, p95 } = budgets[group]?.[level] ?? {};
      whole(most, `budgets.${group}.${level}.most`, 1);
      whole(p95, `budgets.${group}.${level}.p95`, 1);
      need(p95 <= most, `budgets.${group}.${level}.p95 is over most`);
    }
    rising(['far', 'middle', 'near'].map((level) => budgets[group][level].most), `budgets.${group}`);
  }
  whole(sweep.phases, 'sweep.phases', 8);
  const ids = [...pairs, ...extremes].map(({ id }) => id);
  need(new Set(ids).size === ids.length, 'an id is there twice');
}
