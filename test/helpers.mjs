import { parseLevel } from '../js/format.js';
import { start, deliver } from '../js/engine.js';

/** 짧은 표기로 판을 만든다. */
export const board = (map, houses, roads, letters, more = {}) => parseLevel({ map, houses, roads, letters, ...more });

/** 'from to say day' 가 맞는 편지를 골라 차례로 배달한다. '01:2@3 c' 처럼 뒤에 c 를 붙이면 먹지를 쓴다. */
export function run(level, script, state = start(level)) {
  let events = [];
  for (const word of script.split(' ').filter(Boolean)) {
    const copy = word.endsWith('c');
    const [route, body] = word.replace(/c$/, '').split(':');
    const [say, day] = body.split('@');
    const letter = state.bag.find((l) => l.from === Number(route[0]) && l.to === Number(route[1])
      && l.say === (say === 'N' ? 3 : Number(say)) && (day === undefined || l.day === Number(day)));
    if (!letter) throw new Error(`${word} 편지가 가방에 없음`);
    ({ state, events } = deliver(level, state, letter.id, { copy }));
  }
  return { state, events };
}

export const bagText = (state) => state.bag.map((l) => `${l.from}${l.to}:${l.say === 3 ? 'N' : l.say}${l.day === null ? '' : `@${l.day}`}`);
