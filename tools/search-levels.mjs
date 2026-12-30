// 레벨 후보 찾기. 판을 많이 그려 보고 풀이기로 잰 값으로 거른다.
//   node tools/search-levels.mjs <장> [판 수] [씨앗]
// 무작위로 배달해도 풀리는 판, 순진한 방법으로 풀리는 판, 새 규칙을 쓰지 않는 판은 버린다.
import { start, deliver, isSettled, validate } from '../js/engine.js';
import { solve, solveByLayers } from '../js/solver.js';
import { formatLevel } from '../js/format.js';
import { sketch, allConnected, hasTwins, playsOut, yieldsToHabit } from '../js/generator.js';
import { randomFrom } from '../js/random.js';

const CHAPTERS = {
  order: { cost: [3, 6], spec: { maps: ['bend', 'tri', 'kite'], letters: [3, 4], twoWay: 0 } },
  rumor: { cost: [5, 10], spec: { maps: ['tri', 'kite', 'star'], letters: [2, 4], twoWay: 0.55 } },
  tide: { cost: [4, 10], uses: 'washed', spec: { maps: ['tri', 'kite', 'star', 'tent'], letters: [2, 5], twoWay: 0.35, bridges: 1, tides: ['110', '10', '1100', '1110', '011'] } },
  careful: { cost: [5, 11], uses: 'alone', spec: { maps: ['kite', 'star', 'tent', 'hub'], letters: [3, 5], twoWay: 0.35, kinds: ['careful'] } },
  careful2: { cost: [6, 12], uses: 'alone', spec: { maps: ['star', 'tent', 'hub'], letters: [3, 5], twoWay: 0.4, kinds: ['careful', 'careful'] } },
  copy: { cost: [4, 9], uses: 'copy', spec: { maps: ['tri', 'kite', 'star'], letters: [2, 3], twoWay: 0.35, copies: 1, turnOver: 1, flags: 3 } },
  dates: { cost: [4, 11], uses: 'old', spec: { maps: ['tri', 'kite', 'star', 'tent'], letters: [3, 5], twoWay: 0.35, kinds: ['dated'] } },
  dates2: { cost: [5, 12], uses: 'old', spec: { maps: ['kite', 'star', 'tent'], letters: [3, 5], twoWay: 0.4, kinds: ['dated', 'dated'] } },
  boast: { cost: [4, 12], uses: 'boast', spec: { maps: ['kite', 'star', 'tent'], letters: [3, 5], twoWay: 0.35, kinds: ['boaster', 'careful'], flags: 3 } },
  far: { cost: [8, 15], uses: 'mix', spec: { maps: ['tent', 'hub', 'dock'], letters: [3, 5], twoWay: 0.35, kinds: ['careful', 'dated'], bridges: 1, tides: ['110', '1100', '10'] } },
  far2: { cost: [8, 15], uses: 'mix', spec: { maps: ['tent', 'hub', 'dock'], letters: [3, 5], twoWay: 0.35, kinds: ['careful', 'boaster'], flags: 3, bridges: 1, tides: ['110', '1100', '10'] } },
};

function measure(level, answer, random) {
  const limit = answer.cost * 2 + 4;
  let wins = 0;
  for (let k = 0; k < 200; k += 1) wins += playsOut(level, (s) => s.bag[Math.floor(random() * s.bag.length)], limit);
  let s = start(level);
  const tags = {};
  let peak = s.bag.length;
  for (const m of answer.moves) {
    const step = deliver(level, s, m.letterId, m);
    for (const e of step.events) {
      if (e.type === 'washed') tags.washed = (tags.washed ?? 0) + 1;
      if (e.type === 'same' && e.why !== 'known') tags[e.why] = (tags[e.why] ?? 0) + 1;
      if (e.type === 'write' && level.houses[e.house].kind === 'boaster') tags.boast = (tags.boast ?? 0) + 1;
    }
    if (m.copy) tags.copy = 1;
    s = step.state;
    peak = Math.max(peak, s.bag.length);
  }
  return { luck: wins / 200, tags, peak };
}

const [, , name, countText = '3000', seedText = '1'] = process.argv;
const chapter = CHAPTERS[name];
const random = randomFrom(Number(seedText));
const found = [];
for (let i = 0; i < Number(countText); i += 1) {
  const level = sketch(random, chapter.spec);
  if (!level || validate(level).length > 0 || !allConnected(level) || hasTwins(level) || isSettled(start(level))) continue;
  const answer = solve(level, start(level), { limit: 5000 });
  if (answer.result !== 'solved' || answer.cost < chapter.cost[0] || answer.cost > chapter.cost[1]) continue;
  if (yieldsToHabit(level, answer.cost)) continue;
  const m = measure(level, answer, random);
  if (m.luck > 0.25 || m.peak > 8) continue;
  if (chapter.uses === 'mix' ? Object.keys(m.tags).length < 2 : chapter.uses && !m.tags[chapter.uses]) continue;
  if (chapter.uses === 'copy' && solve({ ...level, copies: 0 }, undefined, { limit: 5000 }).result === 'solved') continue;
  found.push({ level, cost: answer.cost, ...m });
}
found.sort((a, b) => a.luck - b.luck);
const perCost = {};
for (const f of found) {
  perCost[f.cost] = (perCost[f.cost] ?? 0) + 1;
  if (perCost[f.cost] > 4) continue;
  const layers = solveByLayers(f.level, { limit: 60000 });
  console.log(f.cost, `luck ${f.luck}`, `ways ${layers.ways ?? '?'}`, `peak ${f.peak}`, JSON.stringify(f.tags), JSON.stringify(formatLevel(f.level)));
}
console.log(`${name}: 후보 ${found.length}`);
