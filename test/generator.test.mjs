import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, dailyLevel, stageFor, yieldsToHabit, hasTwins, allConnected, playsOut } from '../js/generator.js';
import { solve, solveByLayers } from '../js/solver.js';
import { validate, start, isSettled } from '../js/engine.js';
import { formatLevel } from '../js/format.js';
import { randomFrom, seedOf } from '../js/random.js';
import { board } from './helpers.mjs';

// 겹겹 탐색이 범위를 넘는 큰 판은 답을 그대로 따라가 본다.
function answerFrom(level) {
  const { moves } = solve(level);
  let k = 0;
  return (s) => s.bag.find((l) => l.id === moves[k++].letterId);
}

test('난수는 씨앗이 같으면 같고 0 이상 1 미만이다', () => {
  const a = randomFrom(seedOf('편지'));
  const b = randomFrom(seedOf('편지'));
  for (let i = 0; i < 1000; i += 1) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
  assert.notEqual(seedOf('편지'), seedOf('지편'));
});

test('단계가 오르면 규칙이 바뀐다', () => {
  assert.equal(stageFor(1).from, 1);
  assert.equal(stageFor(3).from, 1);
  assert.equal(stageFor(4).from, 4);
  assert.equal(stageFor(999).from, 25);
});

test('같은 씨앗은 같은 판, 다른 씨앗은 다른 판', () => {
  assert.deepEqual(generate('가', 5), generate('가', 5));
  assert.notDeepEqual(formatLevel(generate('가', 5)), formatLevel(generate('나', 5)));
});

for (const number of [1, 4, 7, 10, 13, 16, 20, 25]) {
  test(`${number}단계에서 만든 판은 풀 수 있고 습관대로는 안 풀린다`, () => {
    for (const seed of ['가', '나', '다', '라']) {
      const level = generate(seed, number);
      assert.deepEqual(validate(level), []);
      assert.ok(allConnected(level) && !hasTwins(level) && !isSettled(start(level)));
      assert.equal(yieldsToHabit(level, level.best), false);
      const [lo, hi] = stageFor(number).cost;
      assert.ok(level.best >= lo && level.best <= hi);
      const check = solveByLayers(level, { limit: 150000 });
      if (check.result === 'solved') assert.equal(check.cost, level.best);
      else assert.ok(playsOut(level, answerFrom(level), level.best));
    }
  });
}

test('오늘의 판은 앞으로 넉 달 치가 모두 만들어진다', () => {
  for (let d = 0; d < 120; d += 1) {
    const level = dailyLevel(new Date(2026, 11, 30 + d));
    assert.equal(solve(level).cost, level.best);
  }
});

test('습관대로 풀리는 판을 알아본다', () => {
  assert.equal(yieldsToHabit(board('pair', 'p0 p-', '01', '01:1 01:0'), 2), true);
  assert.equal(yieldsToHabit(board('tri', 'p0 p0 p0', '01 10 21 20', '21:1 20:0'), 5), false);
});
