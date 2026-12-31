const required = ['sow','harvest','dig','chop','craft','inspect','buy','sell','strike','block','dodge','greet','hurt','fall'];
const pairs = ['practice','market'];
const solos = ['farm','field','workshop','wood'];

export function checkActivities({seconds, once, blow, routines, plaza, contact, street, marketItem}) {
  if (!(marketItem?.radius > 0 && marketItem.radius <= 0.1 && Number.isInteger(marketItem.color) &&
        marketItem.color >= 0 && marketItem.color <= 0xffffff && marketItem.roughness >= 0 && marketItem.roughness <= 1)) {
    throw new Error('Invalid market item.');
  }
  if (Object.keys(seconds).length !== required.length || !required.every(id => Number.isFinite(seconds[id]) && seconds[id]>=0.8 && seconds[id]<=20)) {
    throw new Error('Invalid activity names or durations.');
  }
  if (!Array.isArray(once) || !once.every(id => required.includes(id))) throw new Error('Unknown activity that is done once.');
  if (!(blow?.drawn > 0 && blow.lands > blow.drawn && blow.lands < 1)) throw new Error('Invalid moments of a blow.');
  if (!(street.minimumDistance > 0 && street.maximumDistance > street.minimumDistance && street.maximumRise >= 0 && street.turnSpeed > 0)) throw new Error("Invalid street activity limits.");
  const clips = new Set([...required,'talk','idle','guard']);
  for (const id of [...pairs,...solos]) {
    const beats = routines[id];
    const count = pairs.includes(id) ? 2 : 1;
    if (!Array.isArray(beats) || !beats.length || beats.some(row=>!Array.isArray(row) || row.length!==count || !row.every(clip=>clips.has(clip)))) {
      throw new Error('Invalid activity sequence for '+id);
    }
  }
  if (routines.market.filter(([a,b])=>a==='buy' && b==='sell').length!==1) throw new Error('Expected one market exchange.');
  if (Object.keys(routines).length !== pairs.length+solos.length) throw new Error('Unknown activity routine.');
  for (const field of ['stallDistance','practiceSpacing','gardenWidth','gardenDepth','plants','rest','guard']) {
    if (!Number.isFinite(plaza[field]) || plaza[field]<=0) throw new Error('Invalid activity setting '+field);
  }
  if (!(contact.soil > contact.penetration && contact.penetration >= 0 && contact.soil < 0.4 &&
        contact.stumpShare >= 0.2 && contact.stumpShare <= 0.55)) throw new Error('Invalid tool contacts.');
  if (!Number.isInteger(plaza.plants) || plaza.plants>64) throw new Error('Invalid crop count.');
}
