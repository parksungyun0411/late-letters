import test from 'node:test';
import assert from 'node:assert/strict';
import { start, deliver, status, isSettled, choices, stateKey, bridgeOpen, validate, nextFlag } from '../js/engine.js';
import { board, run, bagText } from './helpers.mjs';

test('깃발은 세 모양을 돈다', () => {
  assert.deepEqual([0, 1, 2].map(nextFlag), [1, 2, 0]);
});

test('늦게 배달한 편지가 깃발을 정한다', () => {
  const b = board('pair', 'p0 p-', '01', '01:1 01:0');
  assert.deepEqual(run(b, '01:1 01:0').state.flags, [0, 0]);
  assert.deepEqual(run(b, '01:0 01:1').state.flags, [0, 1]);
});

test('배달해도 원래 상태와 판은 그대로다', () => {
  const b = board('tri', 'p0 p1 c0', '01 12 02 20', '01:0 12:1 02:1');
  const before = start(b);
  const copy = structuredClone([b, before]);
  for (const l of before.bag) deliver(b, before, l.id);
  assert.deepEqual([b, before], copy);
});

test('깃발이 바뀐 집만 나가는 길마다 한 통씩 쓴다', () => {
  const b = board('tri', 'p0 p1 p1', '01 12 10', '01:0 01:1');
  assert.deepEqual(bagText(run(b, '01:0').state), ['01:1', '12:0', '10:0']);
  assert.deepEqual(bagText(run(b, '01:1').state), ['01:0'], '이미 아는 소식이면 아무것도 쓰지 않는다');
});

test('깃발이 없던 집도 첫 편지로 깃발을 건다', () => {
  const { state, events } = run(board('pair', 'p2 p-', '01', '01:2'), '01:2');
  assert.deepEqual(state.flags, [2, 2]);
  assert.deepEqual(events.map((e) => e.type), ['arrive', 'flag']);
});

test('모두 같고 남은 편지도 같은 말이면 끝난다', () => {
  const b = board('pair', 'p0 p1', '01 10', '01:0');
  const { state } = run(b, '01:0');
  assert.deepEqual(bagText(state), ['10:0']);
  assert.equal(status(state), 'settled');
});

test('모두 같아도 다른 말이 남아 있으면 끝나지 않는다', () => {
  const s = start(board('pair', 'p0 p0', '01', '01:1'));
  assert.equal(isSettled(s), false);
  assert.equal(status(s), 'playing');
});

test('깃발이 하나도 없으면 같은 것으로 치지 않는다', () => {
  const s = start(board('pair', 'p- p-', '01', ''));
  assert.equal(status(s), 'stuck');
});

test('가방이 비었는데 깃발이 다르면 막힌 것이다', () => {
  assert.equal(status(run(board('pair', 'p0 p0', '01', '01:1'), '01:1').state), 'stuck');
});

test('신중한 집은 한 이웃의 말만으로 바꾸지 않는다', () => {
  const b = board('tri', 'p0 p0 c1', '02 12', '02:0 12:0');
  const one = run(b, '02:0');
  assert.equal(one.state.flags[2], 1);
  assert.equal(one.events.at(-1).why, 'alone');
  assert.equal(run(b, '02:0 12:0').state.flags[2], 0);
});

test('신중한 집은 같은 이웃이 두 번 말해도 한 사람으로 센다', () => {
  const b = board('tri', 'p0 p0 c1', '02 12', '02:0 02:0 12:1');
  assert.equal(run(b, '02:0 02:0').state.flags[2], 1);
});

test('신중한 집은 이웃마다 마지막 말만 기억한다', () => {
  const b = board('tri', 'p0 p0 c2', '02 12', '02:0 02:1 12:0');
  const { state } = run(b, '02:0 02:1 12:0');
  assert.deepEqual(state.pins[2], { 0: 1, 1: 0 });
  assert.equal(state.flags[2], 2);
});

test('물이 찼을 때 다리로 보낸 편지는 읽히지 않고 사라진다', () => {
  const b = board('pair', 'p0 p0', '01~', '01:1', { tide: '01' });
  const { state, events } = run(b, '01:1');
  assert.deepEqual(events.map((e) => e.type), ['washed']);
  assert.deepEqual(state.flags, [0, 0]);
  assert.equal(state.bag.length, 0);
});

test('물때는 배달할 때만 움직이고 끝나면 되풀이된다', () => {
  const b = board('pair', 'p0 p0', '01~', '', { tide: '110' });
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((t) => bridgeOpen(b, t)), [true, true, false, true, true, false]);
});

test('물이 차도 다리가 아닌 길은 다닐 수 있다', () => {
  const b = board('tri', 'p0 p1 p0', '01 02~', '01:0', { tide: '0' });
  assert.deepEqual(run(b, '01:0').state.flags, [0, 0, 0]);
});

test('회전 편지는 지금 깃발을 다음 모양으로 돌린다', () => {
  assert.equal(run(board('pair', 'p0 p2', '01', '01:N'), '01:N').state.flags[1], 0);
});

test('먹지를 쓰면 편지가 가방에 남고 먹지는 줄어든다', () => {
  const b = board('pair', 'p0 p1', '01', '01:N', { copies: 1 });
  const { state } = run(b, '01:Nc');
  assert.deepEqual(bagText(state), ['01:N']);
  assert.equal(state.copies, 0);
  assert.throws(() => run(b, '01:Nc', state), /먹지/);
});

test('같은 편지를 두 번 받으면 보통 편지는 그대로, 회전 편지는 두 번 돈다', () => {
  const plain = board('pair', 'p0 p1', '01', '01:0', { copies: 1 });
  const turning = board('pair', 'p0 p1', '01', '01:N', { copies: 1 });
  assert.equal(run(plain, '01:0c').state.flags[1], run(plain, '01:0c 01:0').state.flags[1]);
  assert.notEqual(run(turning, '01:Nc').state.flags[1], run(turning, '01:Nc 01:N').state.flags[1]);
});

test('달력 집은 읽은 날짜보다 새 편지만 믿는다', () => {
  const b = board('pair', 'p0 d2@2', '01', '01:0@3 01:1@2');
  const old = run(b, '01:1@2');
  assert.equal(old.state.flags[1], 2, '같은 날짜도 묵은 편지다');
  assert.equal(old.events.at(-1).why, 'old');
  assert.deepEqual([run(b, '01:0@3').state.flags[1], run(b, '01:0@3').state.days[1]], [0, 3]);
});

test('달력 집은 이미 아는 소식이어도 날짜는 고쳐 적는다', () => {
  const b = board('pair', 'p0 d0@1', '01', '01:0@4 01:1@3');
  assert.deepEqual(run(b, '01:0@4 01:1@3').state.flags, [0, 0]);
});

test('달력 집 하나뿐이면 어떤 순서로 배달해도 결과가 같다', () => {
  const b = board('pair', 'p0 d-@0', '01', '01:0@3 01:1@1 01:2@2');
  const orders = ['3 1 2', '3 2 1', '1 2 3', '1 3 2', '2 1 3', '2 3 1'];
  const say = { 3: 0, 1: 1, 2: 2 };
  for (const o of orders) {
    const script = o.split(' ').map((d) => `01:${say[d]}@${d}`).join(' ');
    assert.equal(run(b, script).state.flags[1], 0, o);
  }
});

test('새로 쓴 편지는 받은 편지보다 하루 뒤 날짜를 단다', () => {
  const b = board('tri', 'p0 p1 d1@0', '01 12', '01:0@4');
  assert.deepEqual(bagText(run(b, '01:0@4').state), ['12:0@5']);
});

test('허풍쟁이는 깃발은 바로 걸고 편지에는 다음 모양을 적는다', () => {
  const { state } = run(board('bend', 'p0 b1 p0', '01 12', '01:0'), '01:0');
  assert.equal(state.flags[1], 0);
  assert.deepEqual(bagText(state), ['12:1']);
});

test('가방에 없는 편지는 배달할 수 없다', () => {
  const b = board('pair', 'p0 p0', '01', '01:1');
  assert.throws(() => deliver(b, start(b), 99), /가방에 없는/);
});

test('똑같은 편지는 고를 거리로 한 번만 센다', () => {
  const b = board('pair', 'p0 p1', '01', '01:0 01:0 01:1');
  assert.equal(choices(start(b)).length, 2);
  assert.equal(choices(start({ ...b, copies: 1 })).length, 4);
});

test('편지 순서만 다른 가방은 같은 상태로 본다', () => {
  const a = board('tri', 'p0 p1 p1', '01 02', '01:0 02:0');
  const b = board('tri', 'p0 p1 p1', '01 02', '02:0 01:0');
  assert.equal(stateKey(a, start(a)), stateKey(b, start(b)));
});

test('물때와 달력과 꽂아 둔 말이 다르면 다른 상태다', () => {
  const tide = board('pair', 'p0 p0', '01~', '01:0', { tide: '10' });
  const s = start(tide);
  assert.notEqual(stateKey(tide, s), stateKey(tide, { ...s, turn: 1 }));
  assert.equal(stateKey(tide, s), stateKey(tide, { ...s, turn: 2 }));
  const dated = board('pair', 'p0 d0@1', '01', '01:0@2');
  assert.notEqual(stateKey(dated, start(dated)), stateKey(dated, { ...start(dated), days: [null, 2] }));
  const careful = board('tri', 'p0 p0 c1', '02 12', '02:0 12:0');
  assert.notEqual(stateKey(careful, start(careful)), stateKey(careful, { ...start(careful), pins: [null, null, { 0: 0 }] }));
});

test('잘못 적은 판을 걸러 낸다', () => {
  assert.deepEqual(validate(board('pair', 'p0 p1', '01', '01:0')), []);
  const bad = [
    board('pair', 'p0 p1', '01', '10:0'), // 길 없는 편지
    board('pair', 'p0 p1', '01 01', '01:0'), // 겹친 길
    board('pair', 'p0 c1', '01', '01:0'), // 이웃이 하나뿐인 신중한 집
    board('pair', 'p0 p1', '01~', '01:0'), // 물때 없는 다리
    board('pair', 'p0 d1@1', '01', '01:0'), // 날짜 없는 편지
    board('pair', 'p0 d1@1', '01', '01:N@2'), // 달력 집에 보낸 회전 편지
    board('pair', 'p0 p1', '01', '01:0@1'), // 달력 집이 없는데 적힌 날짜
  ];
  for (const b of bad) assert.ok(validate(b).length > 0, JSON.stringify(b.letters));
});
