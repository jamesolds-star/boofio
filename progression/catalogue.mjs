// Stats are authored UI ratings on a 0–100 scale. The host owns the shot solver.
export const ATTRIBUTES = ['Power', 'Accuracy', 'Spin', 'Touch'];
export const FINISHES = [
  {id: 'seed', name: 'Seed', cost: 0},
  {id: 'sprout', name: 'Sprout', cost: 30},
  {id: 'flower', name: 'Flower', cost: 65},
  {id: 'acapulco-gold', name: 'Acapulco Gold', cost: 110},
  {id: 'diamond-dust', name: 'Diamond Dust', cost: 175}
];
export const FAMILIES = {
  'hybrid-lie': {name: 'Hybrid Lie', adjustments: [0, 0, 0, 0]},
  'sativa-flight': {name: 'Sativa Flight', adjustments: [5, -2, 0, -2]},
  'indica-touch': {name: 'Indica Touch', adjustments: [-3, 2, -1, 4]}
};
export const CLUBS = {
  driver: {name: 'High Driver', hostName: 'Driver', model: 'driver', ratings: [85, 56, 45, 38]},
  '5-iron': {name: 'Pineapple Express 5 Iron', hostName: '5 Iron', model: 'iron', ratings: [73, 67, 58, 54]},
  '7-iron': {name: '7 Iron', hostName: '7 Iron', model: null, ratings: [63, 71, 65, 60]},
  wedge: {name: 'Kief Catcher', hostName: 'Wedge', model: 'wedge', ratings: [37, 74, 83, 77]},
  putter: {name: 'Pre-Roll', hostName: 'Putter', model: 'putter', ratings: [24, 82, 14, 89]}
};
export const WARDROBE = {
  'founding-buds': {name: 'Founding Buds', slot: 'hat', cost: 30},
  'purple-haze': {name: 'Purple Haze', slot: 'outerwear', cost: 95},
  'acapulco-gold': {name: 'Acapulco Gold', slot: 'outerwear', cost: 165}
};

export function requiredBP(level) {
  if (!Number.isSafeInteger(level) || level < 1) throw new RangeError('Invalid level');
  return 50 * (level - 1) * level;
}
export function getLevel(bp) {
  if (!Number.isSafeInteger(bp) || bp < 0) throw new RangeError('Invalid BP');
  const level = Math.floor((1 + Math.sqrt(1 + 4 * bp / 50)) / 2);
  return {level, floorBP: requiredBP(level), nextBP: requiredBP(level + 1)};
}
function ratings(values) {
  return Object.fromEntries(ATTRIBUTES.map((name, index) =>
    [name, Math.min(100, Math.max(0, values[index]))]));
}
export function playerRatings(profile) {
  const gain = Math.min(12, getLevel(profile.bp).level - 1);
  return ratings([64, 68, 64, 69].map(value => value + gain));
}
export function clubCard(profile, id) {
  if (!Object.hasOwn(CLUBS, id)) throw new RangeError('Unknown club');
  const club = CLUBS[id];
  const {tier, family} = profile.bag[id];
  const adjustments = FAMILIES[family].adjustments;
  const stats = ratings(club.ratings.map((base, i) => base + tier * 2 + adjustments[i]));
  const finish = FINISHES[tier];
  return {id, name: club.name, family: FAMILIES[family].name, finish: finish.name, stats,
    modelFile: club.model ? `equipment/${club.model}_${finish.id}.glb` : null,
    nextUpgrade: FINISHES[tier + 1] ?? null};
}

const courseClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit'
});
export function courseDay(instant = new Date()) {
  const parts = Object.fromEntries(courseClock.formatToParts(instant).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const goals = [
  {id: 'clean-card', label: 'Hole out without a penalty'},
  {id: 'par-or-better', label: 'Make par or better'},
  {id: 'first-fairway', label: 'Finish your opening shot on the fairway, green or in the cup'},
  {id: 'green-in-regulation', label: 'Reach the green or cup in regulation'}
];
const winds = [[1.4,0.2],[-2.4,0.8],[1.6,-1.3],[-0.9,-0.5],[0.6,1.8],[0,0],[2.5,-0.7]];
export function dailyGrind(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day))
    throw new RangeError('Expected YYYY-MM-DD');
  const date = new Date(`${day}T12:00:00Z`);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0,10) !== day)
    throw new RangeError('Invalid calendar date');
  const key = `richmond-princes-8/daily-v1/${day}`;
  let seed = 2166136261;
  for (const char of key) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  const wind = winds[(seed >>> 8) % winds.length];
  return {key, day, seed, goal: {...goals[seed % goals.length]}, course: 'richmond-princes-8',
    par: 4, conditions: {wind: [...wind], wetness: [0.06,0.14,0.24][(seed >>> 15) % 3]}};
}
