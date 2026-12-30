import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, LEVELS } from '../js/levels.js';
import { start, deliver, validate, isSettled } from '../js/engine.js';
import { solve, solveByLayers } from '../js/solver.js';
import { allConnected, yieldsToHabit } from '../js/generator.js';
import { MAPS, formatLevel, parseLevel } from '../js/format.js';

const answers = new Map(LEVELS.map((l) => [l.id, solve(l)]));

/** 가장 짧은 답을 따라가며 생긴 일을 모은다. */
function story(level) {
  let s = start(level);
  const log = [];
  let peak = s.bag.length;
  for (const m of answers.get(level.id).moves) {
    const step = deliver(level, s, m.letterId, m);
    log.push(...step.events.map((e) => ({ ...e, copy: m.copy })));
    s = step.state;
    peak = Math.max(peak, s.bag.length);
  }
  return { end: s, log, peak };
}

test('판은 40개가 넘고 id 가 겹치지 않는다', () => {
  assert.ok(LEVELS.length > 40);
  assert.equal(new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
});

for (const level of LEVELS) {
  test(`${level.id} 은 풀 수 있고 최소 배달 수가 ${level.best} 번이다`, () => {
    assert.deepEqual(validate(level), []);
    const answer = answers.get(level.id);
    assert.equal(answer.result, 'solved');
    assert.equal(answer.cost, level.best);
    assert.ok(isSettled(story(level).end));
    // 추정을 쓰지 않는 탐색으로 한 번 더 확인
    assert.equal(solveByLayers(level).cost, level.best);
  });
}

test('모든 판은 집이 다 이어져 있고 가방이 넘치지 않는다', () => {
  for (const l of LEVELS) {
    assert.ok(allConnected(l), l.id);
    assert.ok(story(l).peak <= 8, l.id);
  }
});

test('둘째 장부터 첫 판을 빼면 습관대로 배달해서는 풀리지 않는다', () => {
  for (const c of CHAPTERS.slice(1)) {
    for (const l of c.levels.slice(1)) assert.equal(yieldsToHabit(l, l.best), false, l.id);
  }
});

test('장마다 새 규칙이 모든 판의 가장 짧은 답에서 쓰인다', () => {
  const uses = {
    tide: (log) => log.some((e) => e.type === 'washed'),
    careful: (log) => log.some((e) => e.why === 'alone'),
    copy: (log) => log.some((e) => e.copy),
    boast: (log, l) => log.some((e) => e.type === 'write' && l.houses[e.house].kind === 'boaster'),
  };
  for (const c of CHAPTERS) {
    if (!uses[c.id]) continue;
    for (const l of c.levels) assert.ok(uses[c.id](story(l).log, l), l.id);
  }
});

test('달력 장의 판은 달력 규칙을 지우면 다른 판이 된다', () => {
  for (const l of CHAPTERS.find((c) => c.id === 'dates').levels.slice(1)) {
    const plain = {
      ...l,
      houses: l.houses.map(({ day, ...h }) => ({ ...h, kind: 'plain' })),
      letters: l.letters.map(({ day, ...rest }) => rest),
    };
    const other = solve(plain, undefined, { limit: 20000 });
    let s = start(plain);
    let same = other.cost === l.best;
    for (const m of answers.get(l.id).moves) {
      if (!s.bag.some((b) => b.id === m.letterId)) { same = false; break; }
      s = deliver(plain, s, m.letterId, m).state;
    }
    assert.ok(!(same && isSettled(s)), l.id);
  }
});

test('먹지 장의 판은 먹지 없이는 풀 수 없다', () => {
  for (const l of CHAPTERS.find((c) => c.id === 'copy').levels) {
    assert.notEqual(solve({ ...l, copies: 0 }, undefined, { limit: 50000 }).result, 'solved', l.id);
  }
});

test('제목은 두 언어로 다 있고 새 규칙이 나오는 첫 판에는 설명이 있다', () => {
  for (const l of LEVELS) assert.ok(l.title.ko && l.title.en, l.id);
  for (const c of CHAPTERS.slice(0, -1)) assert.ok(c.levels[0].note.ko && c.levels[0].note.en, c.id);
});

test('짧은 표기로 적었다 읽으면 같은 판이다', () => {
  for (const l of LEVELS) {
    const again = parseLevel(formatLevel(l));
    for (const k of ['houses', 'roads', 'letters', 'tide', 'copies']) assert.deepEqual(again[k], l[k], `${l.id} ${k}`);
  }
});

test('집 자리는 화면 안에 있고 서로 겹치지 않는다', () => {
  for (const [name, spots] of Object.entries(MAPS)) {
    for (const [i, [x, y]] of spots.entries()) {
      assert.ok(x >= 50 && x <= 310 && y >= 50 && y <= 350, `${name} ${i}`);
      for (const [x2, y2] of spots.slice(i + 1)) assert.ok(Math.hypot(x - x2, y - y2) > 110, `${name} ${i}`);
    }
  }
});
