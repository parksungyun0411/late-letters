import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seals, readProgress, emptyProgress, record, mergeProgress, replay, openChapters, dateText, dailyNumber, streak, trail, shareText, hashText,
} from '../js/score.js';
import { CHAPTERS } from '../js/levels.js';
import { start, deliver } from '../js/engine.js';
import { solve } from '../js/solver.js';
import { board } from './helpers.mjs';

test('도장은 최소 배달 수와 견줘 1개에서 3개', () => {
  assert.deepEqual([5, 6, 7, 8, 30].map((used) => seals(5, used)), [3, 2, 2, 1, 1]);
});

test('도움말을 보면 도장은 두 개까지', () => {
  assert.deepEqual([5, 7, 8].map((used) => seals(5, used, true)), [2, 2, 1]);
});

test('기록은 나아질 때만 바뀐다', () => {
  let r = record({}, 'a', 9, 1);
  r = record(r, 'a', 5, 3);
  r = record(r, 'a', 7, 2);
  assert.deepEqual(r, { a: { used: 5, seals: 3 } });
});

test('다른 탭이 그사이 저장한 진행과 합치면 양쪽 기록이 모두 남는다', () => {
  const mine = {
    ...emptyProgress(),
    levels: { a: { used: 5, seals: 2 }, b: { used: 4, seals: 3 } },
    daily: { '2026-12-29': { used: 6, seals: 3 } },
    endless: { seed: 'abc', number: 3, top: 2 },
  };
  const theirs = {
    ...emptyProgress(),
    levels: { a: { used: 7, seals: 3 }, c: { used: 9, seals: 1 } },
    daily: { '2026-12-30': { used: 8, seals: 2 } },
    endless: { seed: 'xyz', number: 2, top: 1 },
    playing: { id: 'c', moves: [{ letterId: 0, copy: false }], hinted: false },
    settings: { lang: 'en', sound: false },
  };
  assert.deepEqual(mergeProgress(mine, JSON.stringify(theirs)), {
    ...theirs, // 설정과 풀다 만 판은 나중에 저장된 쪽
    levels: { a: { used: 5, seals: 3 }, b: { used: 4, seals: 3 }, c: { used: 9, seals: 1 } },
    daily: { '2026-12-29': { used: 6, seals: 3 }, '2026-12-30': { used: 8, seals: 2 } },
    endless: { seed: 'xyz', number: 3, top: 2 },
  });
  assert.deepEqual(mergeProgress(mine, null), mine); // 저장이 막혔으면 이번 방문의 기록만 쓴다
});

test('저장 글이 깨졌거나 없으면 새로 시작한다', () => {
  for (const text of [null, '', '{', '[]', '{"version":9}', '"글"']) assert.deepEqual(readProgress(text), emptyProgress());
});

test('저장한 진행을 그대로 다시 읽는다', () => {
  const p = emptyProgress();
  p.levels = { 'order-1': { used: 2, seals: 3 } };
  p.endless = { seed: 'x', number: 7, top: 6 };
  p.settings = { lang: 'en', sound: false };
  assert.deepEqual(readProgress(JSON.stringify(p)), p);
});

test('풀다 만 판은 저장했다 읽어도 같은 상태로 이어진다', () => {
  const level = { ...board('pair', 'p0 p0', '01 10', '01:1 01:0', { copies: 1 }), id: 'x' };
  const first = start(level).bag[0].id;
  const moves = [{ letterId: first, copy: true }, { letterId: first, copy: false }];
  const p = { ...emptyProgress(), playing: { id: 'x', moves, hinted: true } };
  const { playing } = readProgress(JSON.stringify(p));
  assert.deepEqual(playing, p.playing);
  let state = start(level);
  for (const m of moves) state = deliver(level, state, m.letterId, m).state;
  const history = replay(level, playing.moves);
  assert.equal(history.length, 3);
  assert.deepEqual(history.at(-1), state);
});

test('배달하기 전에 도움말만 본 판도 도움말을 쓴 표시가 남는다', () => {
  const playing = { id: 'x', moves: [], hinted: true };
  assert.deepEqual(readProgress(JSON.stringify({ version: 1, playing })).playing, playing);
});

test('주소의 # 뒤를 읽고, 잘리거나 깨진 주소면 빈 글을 준다', () => {
  assert.deepEqual(['', '#daily', '#order-1', '#order%2D1'].map(hashText), ['', 'daily', 'order-1', 'order-1']);
  for (const broken of ['#%', '#%E0%A4%A', '#order-1%']) assert.equal(hashText(broken), '');
});

test('판과 맞지 않거나 깨진 이어 하기 기록은 버린다', () => {
  assert.equal(replay(board('pair', 'p0 p0', '01', '01:1'), [{ letterId: 999, copy: false }]), null);
  for (const playing of ['x', { id: 3, moves: [] }, { id: 'x' }, { id: 'x', moves: [] }, { id: 'x', moves: [{ letterId: 'a' }] }, { id: 'x', moves: [null] }]) {
    assert.equal(readProgress(JSON.stringify({ version: 1, playing })).playing, null);
  }
});

test('이미 끝난 수순은 이어서 풀 판으로 보지 않는다', () => {
  const level = CHAPTERS[0].levels[0];
  const { moves } = solve(level);
  assert.equal(replay(level, moves), null);
  assert.equal(replay(level, moves.slice(0, -1)).length, moves.length);
});

test('저장 글의 이상한 값은 버린다', () => {
  const p = readProgress(JSON.stringify({
    version: 1, levels: { a: { used: 'x', seals: 3 }, b: { used: 3, seals: 9 }, c: { used: 3, seals: 2 } }, endless: { number: -4, top: 'no' }, settings: { lang: 'xx' },
  }));
  assert.deepEqual(p.levels, { c: { used: 3, seals: 2 } });
  assert.deepEqual(p.endless, { seed: null, number: 1, top: 0 });
  assert.equal(p.settings.lang, 'ko');
});

test('앞 장에서 세 판을 풀면 다음 장이 열린다', () => {
  const done = (ids) => Object.fromEntries(ids.map((id) => [id, { used: 9, seals: 1 }]));
  assert.deepEqual(openChapters(CHAPTERS, {}).slice(0, 3), [true, false, false]);
  assert.equal(openChapters(CHAPTERS, done(['order-1', 'order-3']))[1], false);
  assert.equal(openChapters(CHAPTERS, done(['order-1', 'order-3', 'order-5']))[1], true);
  assert.equal(openChapters(CHAPTERS, done(['rumor-1', 'rumor-2', 'rumor-3']))[2], false);
});

test('날짜 글과 요일별 단계', () => {
  assert.equal(dateText(new Date(2027, 0, 5)), '2027-01-05');
  const week = [4, 5, 6, 7, 8, 9, 10].map((d) => dailyNumber(new Date(2027, 0, d))); // 1월 4일은 월요일
  assert.deepEqual(week, week.slice().sort((a, b) => a - b));
});

test('연속 기록은 어제나 오늘까지 이어진 날만 센다', () => {
  const on = (...days) => Object.fromEntries(days.map((d) => [d, { used: 5, seals: 3 }]));
  const today = new Date(2027, 0, 2, 23, 59);
  assert.equal(streak({}, today), 0);
  assert.equal(streak(on('2027-01-02', '2027-01-01', '2026-12-31', '2026-12-29'), today), 3);
  assert.equal(streak(on('2027-01-01'), today), 1);
  assert.equal(streak(on('2026-12-31'), today), 0);
});

test('공유 글에는 배달한 모양만 나오고 길은 나오지 않는다', () => {
  const b = board('pair', 'p0 p-', '01~', '01:1 01:0', { tide: '10' });
  const marks = trail(b, [{ letterId: 1, copy: false }, { letterId: 0, copy: false }]);
  assert.equal(marks, '▲~');
  const text = shareText({ title: '늦게 온 편지', used: 2, best: 2, marks, lang: 'ko', url: 'https://example.com/' });
  assert.equal(text, '늦게 온 편지\n배달 2번 (최소 2번)\n▲~\nhttps://example.com/');
  assert.match(shareText({ title: 'Late Letters', used: 3, best: 2, marks, lang: 'en', url: 'x' }), /3 deliveries \(best 2\)/);
});
