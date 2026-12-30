// 풀이기. 화면과 테스트가 같은 규칙 엔진으로 최소 배달 수를 구한다.
import { start, deliver, choices, isSettled, stateKey, FLAGS, TURN_OVER } from './engine.js';

/**
 * 앞으로 최소 몇 번은 더 배달해야 하는가(실제보다 크게 잡지 않는 추정).
 * 배달 한 번은 (가) 집 하나를 목표 깃발로 바꾸거나 (나) 목표와 다른 편지 하나를 없앤다.
 * 둘 다 하는 편지는 "다음 모양" 편지뿐이라 (나)에서 뺀다.
 */
export function lowerBound(state) {
  let best = Infinity;
  for (let goal = 0; goal < FLAGS; goal += 1) {
    let need = 0;
    for (const f of state.flags) if (f !== goal) need += 1;
    for (const l of state.bag) if (l.say !== goal && l.say !== TURN_OVER) need += 1;
    if (need < best) best = need;
  }
  return best;
}

/**
 * A* 탐색. 답이 있으면 가장 짧은 배달 순서를 준다.
 * @returns {{result:'solved', moves, cost, seen}|{result:'impossible'|'gave-up', seen}}
 */
export function solve(level, from = start(level), { limit = 200000 } = {}) {
  const root = { state: from, cost: 0, move: null, parent: null };
  const best = new Map([[stateKey(level, from), 0]]);
  const buckets = [];
  const push = (node) => {
    const f = node.cost + lowerBound(node.state);
    (buckets[f] ??= []).push(node);
  };
  push(root);

  for (let f = 0; f < buckets.length; f += 1) {
    while (buckets[f]?.length > 0) {
      const node = buckets[f].pop();
      if (best.get(stateKey(level, node.state)) < node.cost) continue;
      if (isSettled(node.state)) {
        const moves = [];
        for (let n = node; n.parent; n = n.parent) moves.push(n.move);
        return { result: 'solved', moves: moves.reverse(), cost: node.cost, seen: best.size };
      }
      for (const move of choices(node.state)) {
        const { state } = deliver(level, node.state, move.letterId, move);
        const cost = node.cost + 1;
        const key = stateKey(level, state);
        if (best.has(key) && best.get(key) <= cost) continue;
        best.set(key, cost);
        if (best.size > limit) return { result: 'gave-up', seen: best.size };
        push({ state, cost, move, parent: node });
      }
    }
  }
  return { result: 'impossible', seen: best.size };
}

/**
 * 추정 없이 한 겹씩 넓혀 가는 탐색. A* 의 답을 따로 확인하는 용도.
 * ways 는 가장 짧은 답의 개수다.
 */
export function solveByLayers(level, { limit = 400000 } = {}) {
  const first = start(level);
  let layer = new Map([[stateKey(level, first), { state: first, ways: 1 }]]);
  const seen = new Set(layer.keys());
  for (let cost = 0; layer.size > 0; cost += 1) {
    let ways = 0;
    for (const n of layer.values()) if (isSettled(n.state)) ways += n.ways;
    if (ways > 0) return { result: 'solved', cost, ways, seen: seen.size };
    const next = new Map();
    for (const n of layer.values()) {
      for (const move of choices(n.state)) {
        const { state } = deliver(level, n.state, move.letterId, move);
        const key = stateKey(level, state);
        if (next.has(key)) next.get(key).ways += n.ways;
        else if (!seen.has(key)) {
          seen.add(key);
          next.set(key, { state, ways: n.ways });
        }
      }
    }
    if (seen.size > limit) return { result: 'gave-up', seen: seen.size };
    layer = next;
  }
  return { result: 'impossible', seen: seen.size };
}

/**
 * 도움말. history 는 처음부터 지금까지의 상태들이다.
 * 지금 자리에서 길이 있으면 다음 한 수를, 없으면 몇 번 되돌려야 하는지를 준다.
 * 풀리는 상태의 앞 상태는 언제나 풀리므로 되돌릴 자리는 이분 탐색으로 찾는다.
 */
export function advise(level, history, { limit = 40000 } = {}) {
  const now = solve(level, history.at(-1), { limit });
  if (now.result === 'solved') {
    return now.cost === 0 ? { type: 'done' } : { type: 'move', move: now.moves[0], left: now.cost };
  }
  let good = 0;
  let bad = history.length - 1;
  if (solve(level, history[0], { limit }).result !== 'solved') return { type: 'unknown' };
  while (bad - good > 1) {
    const mid = (good + bad) >> 1;
    if (solve(level, history[mid], { limit }).result === 'solved') good = mid;
    else bad = mid;
  }
  return { type: 'undo', steps: history.length - 1 - good, certain: now.result === 'impossible' };
}
