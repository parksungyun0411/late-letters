// 설계 단계에서 견준 세 후보의 프로토타입. docs/design.md 표의 숫자가 여기서 나온다.
//   node tools/prototypes.mjs
import { randomFrom } from '../js/random.js';

const percent = (x) => `${(x * 100).toFixed(1)}%`;

// 가. 늦은 방송: 중계소 두 곳에서 명령을 방송한다. 집마다 도착이 늦는 정도가 다르다.
{
  const OPS = [(v) => (v + 1) % 6, (v) => (v * 2) % 6, (v) => (6 - v) % 6];
  const random = randomFrom(7);
  const dice = (n) => Math.floor(random() * n);
  const draw = () => ({
    values: [0, 1, 2].map(() => dice(6)),
    delay: [0, 1].map(() => [0, 1, 2].map(() => 1 + dice(3))),
    hand: [0, 1, 2].map(() => dice(3)),
  });

  const solveBroadcast = (board) => {
    let layer = [{ v: board.values, fly: [], hand: board.hand, used: [] }];
    const seen = new Set();
    for (let turn = 0; turn <= 7; turn += 1) {
      const next = [];
      const answers = [];
      for (const s of layer) {
        if (s.fly.length === 0 && s.hand.length < board.hand.length && s.v.every((x) => x === s.v[0])) {
          answers.push(s.used);
          continue;
        }
        const moves = s.fly.length > 0 ? [null] : [];
        s.hand.forEach((op, i) => { if (s.hand.indexOf(op) === i) moves.push([i, 0], [i, 1]); });
        for (const m of moves) {
          let fly = s.fly.slice();
          let hand = s.hand;
          if (m) {
            hand = hand.filter((_, i) => i !== m[0]);
            board.delay[m[1]].forEach((d, house) => fly.push([d, house, s.hand[m[0]]]));
          }
          fly = fly.map(([d, house, op]) => [d - 1, house, op]);
          const v = s.v.slice();
          for (const [d, house, op] of fly) if (d === 0) v[house] = OPS[op](v[house]);
          fly = fly.filter(([d]) => d > 0);
          const key = JSON.stringify([v, fly.slice().sort(), hand]);
          if (seen.has(key)) continue;
          seen.add(key);
          next.push({ v, fly, hand, used: m ? [...s.used, m[1]] : s.used });
        }
      }
      if (answers.length > 0) return answers;
      layer = next;
    }
    return [];
  };

  let solved = 0;
  let oneRelay = 0;
  for (let i = 0; i < 400; i += 1) {
    const answers = solveBroadcast(draw());
    if (answers.length === 0) continue;
    solved += 1;
    if (answers.some((used) => new Set(used).size === 1)) oneRelay += 1;
  }
  console.log(`가. 늦은 방송: 풀리는 판 ${percent(solved / 400)}, 그중 중계소 하나로 풀리는 판 ${percent(oneRelay / solved)}`);
}

// 나. 연못의 물결: 5x5 연못, 등불 넷, 돌 셋(0번 색, 1번 색, 다음 색).
{
  const random = randomFrom(5);
  const W = 5;
  const dice = (n) => Math.floor(random() * n);
  const cells = [];
  for (let x = 0; x < W; x += 1) for (let y = 0; y < W; y += 1) cells.push([x, y]);
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]; // 2 는 "다음 색"
  const far = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
  let same = 0;
  let pattern = 0;
  const boards = 20;
  for (let i = 0; i < boards; i += 1) {
    const lamps = [];
    while (lamps.length < 4) {
      const p = [dice(W), dice(W)];
      if (!lamps.some((q) => far(p, q) === 0)) lamps.push(p);
    }
    const colors = lamps.map(() => dice(3));
    const goal = lamps.map(() => dice(3));
    let total = 0;
    let hitSame = 0;
    let hitGoal = 0;
    for (const order of orders) for (const a of cells) for (const b of cells) for (const gap of [1, 2]) for (const c of cells) {
      const stones = [[a, 0], [b, gap], [c, gap + 1]];
      const end = lamps.map((lamp, k) => {
        const hits = stones.map(([at, t], j) => [t + far(at, lamp), j]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
        return hits.reduce((v, [, j]) => (order[j] === 2 ? (v + 1) % 3 : order[j]), colors[k]);
      });
      total += 1;
      hitSame += end.every((v) => v === end[0]);
      hitGoal += end.every((v, k) => v === goal[k]);
    }
    same += hitSame / total;
    pattern += hitGoal / total;
  }
  console.log(`나. 연못의 물결: 아무 데나 던져서 모두 같아질 확률 ${percent(same / boards)}, 무늬를 맞출 확률 ${percent(pattern / boards)}`);
}

// 다. 배달 순서: 본편과 같은 기본 규칙. 네 집, 편지 3~4통.
{
  const random = randomFrom(3);
  const dice = (n) => Math.floor(random() * n);
  const draw = (count) => {
    const roads = [];
    for (let a = 0; a < 4; a += 1) for (let b = 0; b < 4; b += 1) if (a !== b && random() < 0.45) roads.push([a, b]);
    if (roads.length < 4) return draw(count);
    const flags = [0, 1, 2, 3].map(() => dice(2));
    const bag = Array.from({ length: count }, () => [...roads[dice(roads.length)], dice(2)]);
    return { roads, flags, bag };
  };
  const keyOf = (s) => `${s.flags.join('')}|${s.bag.map((l) => l.join('')).sort().join()}`;
  const settled = (s) => s.flags.every((f) => f === s.flags[0]) && s.bag.every((l) => l[2] === s.flags[0]);
  const step = (board, s, i) => {
    const [, to, say] = s.bag[i];
    const bag = s.bag.filter((_, k) => k !== i);
    const flags = s.flags.slice();
    if (flags[to] !== say) {
      flags[to] = say;
      for (const [a, b] of board.roads) if (a === to) bag.push([a, b, say]);
    }
    return { flags, bag };
  };
  const shortest = (board) => {
    let layer = [{ flags: board.flags, bag: board.bag }];
    const seen = new Set([keyOf(layer[0])]);
    for (let cost = 0; layer.length > 0; cost += 1) {
      if (layer.some(settled)) return cost;
      const next = [];
      for (const s of layer) {
        s.bag.forEach((_, i) => {
          const t = step(board, s, i);
          const key = keyOf(t);
          if (!seen.has(key)) { seen.add(key); next.push(t); }
        });
      }
      if (seen.size > 20000) return null;
      layer = next;
    }
    return Infinity;
  };

  const costs = {};
  const luck = [];
  let boards = 0;
  let solved = 0;
  for (let i = 0; i < 1500; i += 1) {
    const board = draw(3 + dice(2));
    if (settled(board)) continue;
    boards += 1;
    const cost = shortest(board);
    if (cost === null || cost === Infinity) continue;
    solved += 1;
    costs[cost] = (costs[cost] ?? 0) + 1;
    if (cost < 7) continue;
    let wins = 0;
    for (let k = 0; k < 300; k += 1) {
      let s = board;
      for (let n = 0; n < cost + 4 && s.bag.length > 0 && !settled(s); n += 1) s = step(board, s, dice(s.bag.length));
      wins += settled(s);
    }
    luck.push(wins / 300);
  }
  luck.sort((a, b) => a - b);
  console.log(`다. 배달 순서: 판 ${boards}개 중 풀리는 판 ${percent(solved / boards)}`);
  console.log(`   최소 배달 수별 판 수 ${JSON.stringify(costs)}`);
  console.log(`   7번 이상 걸리는 판 ${luck.length}개에서 아무렇게나 배달해 풀릴 확률의 중앙값 ${percent(luck[luck.length >> 1])}`);
}
