import test from 'node:test';
import assert from 'node:assert/strict';
import { start, deliver, isSettled, choices } from '../js/engine.js';
import { solve, solveByLayers, lowerBound, advise } from '../js/solver.js';
import { sketch } from '../js/generator.js';
import { validate } from '../js/engine.js';
import { randomFrom } from '../js/random.js';
import { board, run } from './helpers.mjs';

function replay(level, moves) {
  let s = start(level);
  for (const m of moves) s = deliver(level, s, m.letterId, m).state;
  return s;
}

const SPECS = [
  { maps: ['tri', 'kite'], letters: [2, 4], twoWay: 0.4 },
  { maps: ['tri', 'kite'], letters: [2, 4], bridges: 1, tides: ['10', '110', '011'] },
  { maps: ['kite', 'star'], letters: [2, 4], kinds: ['careful'] },
  { maps: ['tri', 'kite'], letters: [2, 4], kinds: ['dated'] },
  { maps: ['tri', 'kite'], letters: [2, 3], copies: 1, turnOver: 1, flags: 3 },
  { maps: ['kite'], letters: [2, 3], kinds: ['boaster'], flags: 3 },
];

test('이미 끝난 판은 0번', () => {
  assert.equal(solve(board('pair', 'p0 p0', '01', '01:0')).cost, 0);
});

test('풀 수 없는 판을 풀 수 없다고 말한다', () => {
  const b = board('pair', 'p0 p0', '01', '01:1');
  assert.equal(solve(b).result, 'impossible');
  assert.equal(solveByLayers(b).result, 'impossible');
});

test('찾는 범위를 넘으면 모른다고 말한다', () => {
  const b = board('kite', 'p0 p1 p0 p1', '01 10 21 12 32 30 31', '12:0 31:1 30:0 30:1');
  assert.equal(solve(b, undefined, { limit: 5 }).result, 'gave-up');
});

test('답대로 배달하면 정말 끝난다', () => {
  const b = board('kite', 'p0 p1 p0 p1', '01 12 03 30', '03:0 03:1');
  const answer = solve(b);
  assert.equal(answer.moves.length, answer.cost);
  assert.ok(isSettled(replay(b, answer.moves)));
});

for (const [i, spec] of SPECS.entries()) {
  test(`무작위 판에서 두 풀이기의 답이 같다 (${spec.kinds?.[0] ?? (spec.bridges ? 'bridge' : spec.copies ? 'copy' : 'plain')})`, () => {
    const random = randomFrom(100 + i);
    let compared = 0;
    for (let k = 0; k < 400 && compared < 40; k += 1) {
      const level = sketch(random, spec);
      if (!level || validate(level).length > 0) continue;
      const fast = solve(level, undefined, { limit: 3000 });
      if (fast.result !== 'solved') continue;
      const slow = solveByLayers(level, { limit: 60000 });
      if (slow.result === 'gave-up') continue;
      assert.equal(fast.cost, slow.cost);
      assert.ok(isSettled(replay(level, fast.moves)));
      compared += 1;
    }
    assert.ok(compared >= 25, `견준 판 ${compared}개`);
  });
}

test('추정값은 배달 한 번에 1보다 많이 줄지 않는다', () => {
  const random = randomFrom(9);
  for (let k = 0; k < 300; k += 1) {
    const level = sketch(random, SPECS[k % SPECS.length]);
    if (!level || validate(level).length > 0) continue;
    let s = start(level);
    for (let n = 0; n < 12 && s.bag.length > 0; n += 1) {
      const options = choices(s);
      const m = options[Math.floor(random() * options.length)];
      const next = deliver(level, s, m.letterId, m).state;
      assert.ok(lowerBound(next) >= lowerBound(s) - 1);
      s = next;
    }
  }
});

test('도움말은 길이 있으면 다음 편지를 알려 준다', () => {
  const b = board('pair', 'p0 p-', '01', '01:1 01:0');
  const tip = advise(b, [start(b)]);
  assert.deepEqual([tip.type, tip.move.letterId, tip.left], ['move', 0, 2]);
});

test('도움말은 길이 끊겼으면 되돌릴 횟수를 알려 준다', () => {
  const b = board('bend', 'p0 p- p-', '01 12', '01:1 01:0');
  const s0 = start(b);
  const s1 = run(b, '01:0').state; // 여기서 이미 틀렸다
  const s2 = run(b, '01:1', s1).state;
  assert.deepEqual(advise(b, [s0, s1, s2]), { type: 'undo', steps: 2, certain: true });
});

test('도움말은 끝난 판에서 할 일이 없다고 한다', () => {
  const b = board('pair', 'p0 p1', '01', '01:0');
  assert.equal(advise(b, [start(b), run(b, '01:0').state]).type, 'done');
});
