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

test('도움말은 지금 먹지가 켜져 있는지에 맞춰 권한다', () => {
  const start = (lang, copy, on) => TEXT[lang].hintMove('편지', 3, copy, on).split(/[.。]/)[0];
  assert.equal(start('ko', false, false), '표시한 편지를 배달하세요');
  assert.equal(start('ko', true, false), '먹지를 켜고 표시한 편지를 배달하세요');
  assert.equal(start('ko', false, true), '먹지를 끄고 표시한 편지를 배달하세요');
  assert.equal(start('ko', true, true), '먹지를 켠 채로 표시한 편지를 배달하세요');
  assert.equal(new Set([[0, 0], [0, 1], [1, 0], [1, 1]].map(([copy, on]) => start('en', copy === 1, on === 1))).size, 4);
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
