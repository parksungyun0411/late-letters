// 씨앗으로 판을 만든다. 만든 판은 풀이기로 확인한 것만 내보낸다.
import { MAPS, LINKS } from './format.js';
import { TURN_OVER, validate, start, deliver, isSettled, status } from './engine.js';
import { solve } from './solver.js';
import { randomFrom, seedOf } from './random.js';
import { dateText, dailyNumber } from './score.js';

/**
 * 규칙에 맞는 판 하나를 그린다(풀 수 있는지는 아직 모른다).
 * spec: { maps, kinds, letters:[최소,최대], flags, bridges, tides, copies, turnOver, twoWay, density }
 */
export function sketch(random, spec) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const between = ([lo, hi]) => lo + Math.floor(random() * (hi - lo + 1));
  const map = pick(spec.maps);
  const n = MAPS[map].length;
  const flags = spec.flags ?? 2;

  const roads = [];
  for (const [a, b] of LINKS[map]) {
    if (random() > (spec.density ?? 0.85)) continue;
    const both = random() < (spec.twoWay ?? 0.4);
    const [from, to] = random() < 0.5 ? [a, b] : [b, a];
    roads.push({ from, to });
    if (both) roads.push({ from: to, to: from });
  }
  if (roads.length === 0) return null;

  const kinds = Array(n).fill('plain');
  for (const kind of spec.kinds ?? []) {
    const free = kinds.flatMap((k, i) => {
      if (k !== 'plain') return [];
      if (kind === 'careful' && roads.filter((r) => r.to === i).length < 2) return [];
      return [i];
    });
    if (free.length === 0) return null;
    kinds[pick(free)] = kind;
  }
  const dated = kinds.includes('dated');
  const houses = kinds.map((kind, i) => {
    const house = { kind, flag: Math.floor(random() * flags), x: MAPS[map][i][0], y: MAPS[map][i][1] };
    if (kind === 'dated') house.day = between([1, 3]);
    return house;
  });

  const tide = spec.bridges ? [...pick(spec.tides)].map(Number) : null;
  if (spec.bridges) {
    // 다리는 두 집 사이의 길에 놓인다. 왕복이면 양쪽 다 다리다.
    const pairs = [...new Set(roads.map((r) => [r.from, r.to].sort().join('')))];
    for (let k = 0; k < spec.bridges && pairs.length > 0; k += 1) {
      const [chosen] = pairs.splice(Math.floor(random() * pairs.length), 1);
      for (const r of roads) if ([r.from, r.to].sort().join('') === chosen) r.bridge = true;
    }
  }

  const letters = [];
  const count = between(spec.letters);
  for (let k = 0; k < count; k += 1) {
    const road = pick(roads);
    const letter = { from: road.from, to: road.to, say: Math.floor(random() * flags) };
    if (dated) letter.day = between([1, 4]);
    letters.push(letter);
  }
  for (let k = 0; k < (spec.turnOver ?? 0); k += 1) {
    const open = roads.filter((r) => kinds[r.to] === 'plain' || kinds[r.to] === 'boaster');
    if (open.length === 0) return null;
    const road = pick(open);
    const letter = { from: road.from, to: road.to, say: TURN_OVER };
    if (dated) letter.day = between([1, 4]);
    letters.push(letter);
  }
  return { map, houses, roads, letters, tide, copies: spec.copies ?? 0 };
}

/** 아무 길도 닿지 않는 집이 있으면 판이 허전해 보인다. */
export function allConnected(level) {
  const near = level.houses.map(() => []);
  for (const r of level.roads) { near[r.from].push(r.to); near[r.to].push(r.from); }
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length > 0) for (const v of near[queue.pop()]) if (!seen.has(v)) { seen.add(v); queue.push(v); }
  return seen.size === level.houses.length;
}

// 끝없는 우체국: 단계가 오를수록 집과 규칙이 늘어난다.
const STAGES = [
  { from: 1, cost: [4, 6], spec: { maps: ['tri', 'kite'], letters: [3, 4], twoWay: 0.35 } },
  { from: 4, cost: [6, 8], spec: { maps: ['kite', 'star'], letters: [3, 5], twoWay: 0.45 } },
  { from: 7, cost: [6, 9], spec: { maps: ['kite', 'star', 'tent'], letters: [3, 5], bridges: 1, tides: ['110', '10', '1100'] } },
  { from: 10, cost: [6, 10], spec: { maps: ['star', 'tent'], letters: [4, 5], kinds: ['careful'] } },
  { from: 13, cost: [6, 10], spec: { maps: ['star', 'kite'], letters: [3, 5], kinds: ['dated'], flags: 2 } },
  { from: 16, cost: [7, 11], spec: { maps: ['tent', 'hub'], letters: [4, 5], kinds: ['careful'], bridges: 1, tides: ['110', '1100'] } },
  { from: 20, cost: [7, 12], spec: { maps: ['tent', 'hub'], letters: [4, 6], kinds: ['careful', 'dated'], flags: 2 } },
  { from: 25, cost: [8, 13], spec: { maps: ['tent', 'hub', 'dock'], letters: [4, 6], kinds: ['careful', 'dated'], bridges: 1, tides: ['110', '1100', '10'], flags: 2 } },
];

export function stageFor(number) {
  return STAGES.filter((s) => s.from <= number).at(-1);
}

/** choose 가 고르는 편지만 배달했을 때 limit 번 안에 풀리는가. */
export function playsOut(level, choose, limit) {
  let state = start(level);
  for (let k = 0; k < limit && status(state) === 'playing'; k += 1) {
    state = deliver(level, state, choose(state).id).state;
  }
  return isSettled(state);
}

/** 오래된 편지부터, 새 편지부터, 다수 쪽 편지부터. 생각 없이 따라 할 수 있는 세 가지 방법. */
export const HABITS = [
  (state) => state.bag[0],
  (state) => state.bag.at(-1),
  (state) => {
    const votes = [0, 0, 0, 0];
    for (const f of state.flags) if (f !== null) votes[f] += 1;
    return state.bag.slice().sort((a, b) => votes[b.say] - votes[a.say])[0];
  },
];

export function yieldsToHabit(level, best) {
  return HABITS.some((habit) => playsOut(level, habit, best * 2 + 4));
}

/** 말도 날짜도 똑같은 편지가 두 통 있으면 헷갈리기만 한다. */
export function hasTwins(level) {
  return new Set(level.letters.map((l) => JSON.stringify(l))).size < level.letters.length;
}

/**
 * 씨앗 글자와 단계로 풀 수 있는 판을 만든다. 같은 입력이면 언제 어디서나 같은 판이다.
 * 무작위 판의 약 2/3 이 풀리므로 tries 안에 조건에 맞는 판이 나온다(test/generator.test.mjs).
 */
export function generate(seedText, number, { tries = 6000 } = {}) {
  const stage = stageFor(number);
  const random = randomFrom(seedOf(`${seedText}/${number}`));
  for (let k = 0; k < tries; k += 1) {
    const level = sketch(random, stage.spec);
    if (!level || validate(level).length > 0 || !allConnected(level) || hasTwins(level) || isSettled(start(level))) continue;
    const answer = solve(level, start(level), { limit: 2000 });
    if (answer.result !== 'solved' || answer.cost < stage.cost[0] || answer.cost > stage.cost[1]) continue;
    if (yieldsToHabit(level, answer.cost)) continue;
    return { ...level, id: `${seedText}/${number}`, best: answer.cost };
  }
  throw new Error(`판을 만들지 못함: ${seedText}/${number}`);
}

/** 그 날짜의 판. 누가 어디서 열어도 같다. */
export const dailyLevel = (date) => generate(`day-${dateText(date)}`, dailyNumber(date));
