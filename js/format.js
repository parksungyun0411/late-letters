// 레벨을 짧은 문자열로 적고 읽는 규칙.
//   houses  'p0 c1 d2@3 b-'   종류(p 보통, c 신중한, d 달력, b 허풍쟁이) + 깃발(0 1 2, 없으면 -) + 달력 날짜
//   roads   '01 12 20~'       0번 집에서 1번 집으로 가는 길. ~ 는 다리
//   letters '01:2 12:N 20:1@4' 0번이 1번에게 쓴 "2번 깃발" 편지. N 은 "다음 모양", @ 뒤는 날짜
import { TURN_OVER } from './engine.js';

const KIND_OF = { p: 'plain', c: 'careful', d: 'dated', b: 'boaster' };
const LETTER_OF = { plain: 'p', careful: 'c', dated: 'd', boaster: 'b' };
const words = (text) => text.split(' ').filter(Boolean);

export function parseLevel(raw) {
  const spots = MAPS[raw.map];
  return {
    ...raw,
    houses: words(raw.houses).map((w, i) => {
      const [head, day] = w.split('@');
      const house = { kind: KIND_OF[head[0]], flag: head[1] === '-' ? null : Number(head[1]), x: spots[i][0], y: spots[i][1] };
      if (day !== undefined) house.day = Number(day);
      return house;
    }),
    roads: words(raw.roads).map((w) => {
      const road = { from: Number(w[0]), to: Number(w[1]) };
      if (w[2] === '~') road.bridge = true;
      return road;
    }),
    letters: words(raw.letters).map((w) => {
      const [route, body] = w.split(':');
      const [say, day] = body.split('@');
      const letter = { from: Number(route[0]), to: Number(route[1]), say: say === 'N' ? TURN_OVER : Number(say) };
      if (day !== undefined) letter.day = Number(day);
      return letter;
    }),
    tide: raw.tide ? [...raw.tide].map(Number) : null,
    copies: raw.copies ?? 0,
  };
}

export function formatLevel(level) {
  const raw = {
    map: level.map,
    houses: level.houses.map((h) => `${LETTER_OF[h.kind]}${h.flag ?? '-'}${h.kind === 'dated' ? `@${h.day ?? 0}` : ''}`).join(' '),
    roads: level.roads.map((r) => `${r.from}${r.to}${r.bridge ? '~' : ''}`).join(' '),
    letters: level.letters.map((l) => `${l.from}${l.to}:${l.say === TURN_OVER ? 'N' : l.say}${Number.isInteger(l.day) ? `@${l.day}` : ''}`).join(' '),
  };
  if (level.tide) raw.tide = level.tide.join('');
  if (level.copies) raw.copies = level.copies;
  return raw;
}

// 집이 놓이는 자리(가로 0~360, 세로 0~420). 길은 LINKS 에 있는 짝 사이에만 놓는다.
// 엇갈리는 길은 star 의 두 대각선뿐이고, 가운데에서 직각으로 만나 헷갈리지 않는다.
export const MAPS = {
  pair: [[95, 200], [265, 200]],
  bend: [[80, 95], [275, 185], [100, 310]],
  tri: [[180, 80], [290, 290], [70, 290]],
  kite: [[180, 60], [300, 205], [180, 355], [60, 205]],
  star: [[180, 60], [300, 205], [180, 355], [60, 205]],
  tent: [[180, 60], [300, 195], [265, 370], [95, 370], [60, 195]],
  hub: [[180, 215], [60, 75], [300, 75], [300, 360], [60, 360]],
  dock: [[75, 60], [285, 60], [75, 215], [285, 215], [75, 370], [285, 370]],
};

export const LINKS = {
  pair: [[0, 1]],
  bend: [[0, 1], [1, 2], [0, 2]],
  tri: [[0, 1], [1, 2], [0, 2]],
  kite: [[0, 1], [1, 2], [2, 3], [0, 3], [1, 3]],
  star: [[0, 1], [0, 2], [0, 3], [1, 2], [2, 3], [1, 3]],
  tent: [[0, 1], [1, 2], [2, 3], [3, 4], [0, 4], [1, 4], [1, 3]],
  hub: [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [2, 3], [3, 4], [1, 4]],
  dock: [[0, 1], [0, 2], [1, 3], [2, 3], [2, 4], [3, 5], [4, 5]],
};
