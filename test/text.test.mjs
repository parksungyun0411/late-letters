import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXT, houseName, shapeMark, tell } from '../js/text.js';
import { MAPS } from '../js/format.js';
import { CHAPTERS } from '../js/levels.js';
import { board, run } from './helpers.mjs';

test('두 언어의 문구 열쇠와 종류가 같다', () => {
  assert.deepEqual(Object.keys(TEXT.en), Object.keys(TEXT.ko));
  for (const k of Object.keys(TEXT.ko)) {
    assert.equal(typeof TEXT.en[k], typeof TEXT.ko[k], k);
    if (typeof TEXT.ko[k] === 'function') assert.equal(TEXT.en[k].length, TEXT.ko[k].length, k);
  }
});

test('집 이름은 가장 큰 마을을 채우고도 겹치지 않는다', () => {
  const most = Math.max(...Object.values(MAPS).map((m) => m.length));
  for (const lang of ['ko', 'en']) {
    const names = Array.from({ length: most }, (_, i) => houseName(lang, i));
    assert.ok(names.every(Boolean));
    assert.equal(new Set(names).size, most);
  }
});

test('보이는 글에 줄표를 쓰지 않는다', () => {
  const all = JSON.stringify(TEXT, (_, v) => (typeof v === 'function' ? v.toString() : v)) + JSON.stringify(CHAPTERS);
  assert.doesNotMatch(all, /[–—]/);
});

test('배달 결과마다 알맞은 문장을 고른다', () => {
  const say = (b, script, when = 'did') => tell('ko', b, run(b, script).events, when);
  assert.equal(say(board('tri', 'p0 p1 p1', '01 12 10', '01:0'), '01:0'), `우물: 깃발을 ${shapeMark('ko', 0)}로 바꾸고 편지 2통을 썼습니다.`);
  assert.match(say(board('pair', 'p0 p0', '01', '01:0'), '01:0'), /이미 아는 소식/);
  assert.match(say(board('tri', 'p0 p0 c1', '02 12', '02:0'), '02:0'), /한 사람 말/);
  assert.match(say(board('pair', 'p0 d0@3', '01', '01:1@2'), '01:1@2'), /더 새로운 날짜/);
  assert.match(say(board('pair', 'p0 d0@3', '01', '01:0@4'), '01:0@4'), /날짜만/);
  assert.equal(say(board('pair', 'p0 p0', '01~', '01:1', { tide: '0' }), '01:1', 'will'), TEXT.ko.willWash);
});
