// 마을 그림. 상태를 받아 SVG 로 그리고, 배달 한 번에 일어난 일을 짧게 움직여 보여 준다.
import { bridgeOpen, TURN_OVER } from './engine.js';
import { TEXT, houseName, shapeMark, shapeName } from './text.js';

const NS = 'http://www.w3.org/2000/svg';
const LANE = 12; // 왕복 길에서 두 줄 사이 간격의 절반
const FLAG_AT = [40, -36]; // 집 가운데에서 깃발까지
const SMALLEST = 0.7; // 편지가 몰릴 때 봉투를 줄이는 한계

export const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function el(tag, attrs = {}, inner = '') {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (inner) node.innerHTML = inner;
  return node;
}

/** 모양은 색과 함께 언제나 도형으로도 구분된다. */
export function shapeArt(say, r = 7) {
  if (say === 0) return `<path class="mark" d="M0 ${-r} L${r} ${r * 0.8} L${-r} ${r * 0.8} Z"/>`;
  if (say === 1) return `<circle class="mark" r="${r * 0.92}"/>`;
  if (say === 2) return `<rect class="mark" x="${-r * 0.85}" y="${-r * 0.85}" width="${r * 1.7}" height="${r * 1.7}"/>`;
  return `<path class="turn" d="M${r * 0.8} ${-r * 0.35} A${r * 0.9} ${r * 0.9} 0 1 0 ${r * 0.9} ${r * 0.35}"/><path class="turn-head" d="M${r * 1.25} ${-r * 0.9} L${r * 0.95} ${r * 0.1} L${r * 0.05} ${-r * 0.5} Z"/>`;
}

export function envelopeArt(say) {
  return `<rect class="env say-${say}" x="-16" y="-11" width="32" height="22" rx="2.5"/><path class="env-fold" d="M-15 -10 L0 0 L15 -10"/><g transform="translate(0 1.5)">${shapeArt(say, 6.5)}</g>`;
}

const HOUSE_ART = [
  // 풍차
  '<path class="wall" d="M-13 24 L-9 -12 H9 L13 24 Z"/><path class="roof" d="M-10 -12 L0 -23 L10 -12 Z"/><path class="door" d="M-4 24 V14 a4 4 0 0 1 8 0 V24 Z"/><g class="blade"><path d="M0 -8 L-22 -26 l6 -5 Z M0 -8 L18 -30 l5 6 Z M0 -8 L22 10 l-6 5 Z M0 -8 L-18 14 l-5 -6 Z"/></g><circle class="hub" cy="-8" r="2.6"/>',
  // 우물
  '<path class="post" d="M-15 8 V-10 M15 8 V-10 M0 -14 V0"/><path class="roof" d="M-22 -9 L0 -25 L22 -9 Z"/><path class="wall" d="M-5 -1 h10 l-1.5 8 h-7 Z"/><path class="wall" d="M-20 7 H20 V24 H-20 Z"/><path class="line" d="M-20 15.5 H20 M-8 7 V15.5 M8 7 V15.5 M0 15.5 V24 M-14 15.5 V24 M14 15.5 V24"/>',
  // 종탑
  '<path class="wall" d="M-11 24 V-10 H11 V24 Z"/><path class="roof" d="M-14 -10 L0 -34 L14 -10 Z"/><path class="hole" d="M-6 6 V-1 a6 6 0 0 1 12 0 V6 Z"/><path class="bell" d="M-3.5 4 q0 -7 3.5 -7 q3.5 0 3.5 7 Z"/><path class="door" d="M-4 24 V16 a4 4 0 0 1 8 0 V24 Z"/>',
  // 빵집
  '<path class="wall" d="M10 -8 V-26 H17 V-4 Z"/><path class="roof" d="M-25 -5 L-17 -19 H17 L25 -5 Z"/><path class="wall" d="M-21 -5 H21 V24 H-21 Z"/><path class="awning" d="M-23 -5 H23 L20 4 H-20 Z"/><path class="line" d="M-12 -5 L-11 4 M0 -5 V4 M12 -5 L11 4"/><path class="hole" d="M-15 9 H1 V18 H-15 Z"/><path class="door" d="M7 24 V9 H16 V24 Z"/>',
  // 온실
  '<path class="glass" d="M-23 24 V2 a23 23 0 0 1 46 0 V24 Z"/><path class="line" d="M-23 4 H23 M0 -21 V24 M-12 -17 V24 M12 -17 V24"/><path class="leaf" d="M-6 24 q-7 -8 0 -15 q7 7 0 15 Z M7 24 q-5 -6 0 -11 q5 5 0 11 Z"/>',
  // 등대
  '<path class="wall" d="M-12 24 L-7 -12 H7 L12 24 Z"/><path class="band" d="M-10.7 14 L-9.3 4 H9.3 L10.7 14 Z"/><path class="wall lamp" d="M-6 -12 V-22 H6 V-12 Z"/><path class="roof" d="M-9 -22 L0 -31 L9 -22 Z"/><path class="line" d="M-10 -12 H10"/>',
];

const BADGE_ART = {
  careful: '<circle class="badge" r="12"/><path class="badge-line" d="M-3.8 -1 V-3.5 a3.8 3.8 0 0 1 7.6 0 V-1"/><rect class="badge-fill" x="-5.5" y="-1.5" width="11" height="8" rx="1.5"/>',
  boaster: '<circle class="badge" r="12"/><path class="badge-fill" d="M-6 -2.4 H-2.5 L5 -6.5 V6.5 L-2.5 2.4 H-6 Z"/><path class="badge-line" d="M7.4 -2.6 a4 4 0 0 1 0 5.2"/>',
};

export function badgeArt(kind, day = 0) {
  if (kind !== 'dated') return BADGE_ART[kind];
  return `<rect class="badge" x="-12" y="-12" width="24" height="25" rx="3"/><path class="badge-fill" d="M-12 -9 a3 3 0 0 1 3 -3 H9 a3 3 0 0 1 3 3 V-5 H-12 Z"/><text class="badge-day" y="9">${day}</text>`;
}

// 집과 깃발이 차지하는 자리 [왼쪽, 위, 오른쪽, 아래]. 길과 편지는 이 밖에서 시작한다.
const HOUSE_BOXES = [[-42, -38, 38, 46], [24, -50, 58, -22]];

/** 집 가운데에서 (ux, uy) 쪽으로 얼마나 나가야 집과 깃발에서 벗어나는가. */
function clearance(ux, uy, ox, oy, padX, padY) {
  let out = 0;
  for (const [left, top, right, bottom] of HOUSE_BOXES) {
    const cross = (from, dir, lo, hi) => (dir === 0
      ? (from > lo && from < hi ? [-Infinity, Infinity] : [Infinity, -Infinity])
      : [(lo - from) / dir, (hi - from) / dir].sort((p, q) => p - q));
    const x = cross(ox, ux, left - padX, right + padX);
    const y = cross(oy, uy, top - padY, bottom + padY);
    const enter = Math.max(x[0], y[0]);
    const leave = Math.min(x[1], y[1]);
    if (enter < leave) out = Math.max(out, leave);
  }
  return out;
}

export class Board {
  constructor(host, { onPick }) {
    this.host = host;
    this.onPick = onPick;
    this.tokens = new Map();
  }

  /** 판이 바뀔 때 한 번. 길과 집처럼 움직이지 않는 것을 그린다. */
  open(level, lang) {
    this.level = level;
    this.lang = lang;
    this.tokens.clear();
    const ys = level.houses.map((h) => h.y);
    const top = Math.min(...ys) - 62;
    const height = Math.max(...ys) + 48 - top;
    this.svg = el('svg', { viewBox: `0 ${top} 360 ${height}`, role: 'img' });
    this.water = el('g');
    this.roads = el('g');
    this.pins = el('g');
    this.houses = el('g');
    this.touches = el('g'); // 손가락이 닿는 넓은 자리. 모든 봉투보다 아래에 있어야 옆 봉투를 가로채지 않는다.
    this.letters = el('g');
    this.svg.append(this.water, this.roads, this.pins, this.houses, this.touches, this.letters);
    this.host.replaceChildren(this.svg);

    this.lines = level.roads.map((r) => this.#line(r));
    const drawn = new Set();
    level.roads.forEach((r, i) => {
      const { at, begin, end, ux, uy } = this.lines[i];
      const pair = [r.from, r.to].sort().join();
      if (r.bridge && !drawn.has(pair)) {
        drawn.add(pair);
        const [x, y] = this.#riverSpot(r);
        const half = Math.min(24, (end - begin) * 0.32);
        const turn = (Math.atan2(uy, ux) * 180) / Math.PI;
        const back = level.roads.some((q) => q.from === r.to && q.to === r.from) ? -LANE : 0;
        this.water.append(el('g', { class: 'river', transform: `translate(${x} ${y}) rotate(${turn}) translate(0 ${back})` },
          `<path class="river-body" d="M${-half} -34 Q${-half} -50 0 -50 T${half} -34 q-7 12 0 23 t0 23 t0 22 Q${half} 50 0 50 T${-half} 34 q7 -12 0 -23 t0 -23 t0 -22 Z"/><path class="river-wave" d="M-10 -34 q5 -5 10 0 t10 0 M-10 36 q5 -5 10 0 t10 0"/>`));
      }
      const [ax, ay] = at(begin);
      const [bx, by] = at(end);
      const head = `M${bx} ${by} L${bx - ux * 11 - uy * 6} ${by - uy * 11 + ux * 6} L${bx - ux * 11 + uy * 6} ${by - uy * 11 - ux * 6} Z`;
      this.roads.append(el('g', { class: r.bridge ? 'road bridge' : 'road' },
        `<path class="road-line" d="M${ax} ${ay} L${bx - ux * 9} ${by - uy * 9}"/><path class="road-head" d="${head}"/>`));
    });

    this.houseNodes = level.houses.map((h, i) => {
      const g = el('g', { class: `house kind-${h.kind}`, transform: `translate(${h.x} ${h.y})` },
        `<ellipse class="ground" cy="24" rx="37" ry="8"/><g class="body">${HOUSE_ART[i]}</g>`
        + `<path class="pole" d="M27 26 V-47"/><g class="flag" transform="translate(${FLAG_AT.join(' ')})"></g>`
        + (h.kind === 'plain' ? '' : `<g class="kind" transform="translate(-29 13)">${badgeArt(h.kind, h.day)}</g>`)
        + `<text class="name" y="39">${houseName(lang, i)}</text>`);
      this.houses.append(g);
      return g;
    });
  }

  /** 두 집 사이의 길. 왕복이면 오른쪽으로 비켜 그린다. */
  #line(road) {
    const a = this.level.houses[road.from];
    const b = this.level.houses[road.to];
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / far;
    const uy = (b.y - a.y) / far;
    const twoWay = this.level.roads.some((r) => r.from === road.to && r.to === road.from);
    const [ox, oy] = twoWay ? [-uy * LANE, ux * LANE] : [0, 0];
    const at = (d) => [a.x + ox + ux * d, a.y + oy + uy * d];
    const begin = clearance(ux, uy, ox, oy, 2, 2);
    const end = far - clearance(-ux, -uy, ox, oy, 3, 3);
    // 크기가 scale 인 편지를 놓을 수 있는 구간. 첫 편지는 쓴 집 바로 앞에 놓인다.
    const room = (scale) => {
      const desk = clearance(ux, uy, ox, oy, 14 * scale, 9 * scale);
      return [desk, Math.max(desk, far - clearance(-ux, -uy, ox, oy, 11 * scale, 8 * scale))];
    };
    return { ux, uy, at, begin, end, room };
  }

  /** 물길은 되도록 길 가운데에 놓되, 다른 길을 덮지 않는 자리를 고른다. */
  #riverSpot(road) {
    const { at, begin, end } = this.lines[this.level.roads.indexOf(road)];
    const others = this.level.roads.flatMap((r, i) => ([r.from, r.to].sort().join() === [road.from, road.to].sort().join() ? [] : [this.lines[i]]));
    const room = ([x, y]) => Math.min(60, ...others.map((o) => {
      const [sx, sy] = o.at(o.begin);
      const along = Math.max(0, Math.min(o.end - o.begin, (x - sx) * o.ux + (y - sy) * o.uy));
      return Math.hypot(x - sx - along * o.ux, y - sy - along * o.uy);
    }));
    const spots = [0.5, 0.3, 0.7].map((part) => at(begin + (end - begin) * part));
    return spots.reduce((best, spot) => (room(spot) > room(best) + 8 ? spot : best));
  }

  /** 편지는 쓴 집 앞에서부터 길을 따라 늘어선다. 자리가 모자라면 봉투를 줄여 놓는다. */
  #spot(letter, bag) {
    const { ux, uy, at, room } = this.lines[this.level.roads.findIndex((r) => r.from === letter.from && r.to === letter.to)];
    const same = bag.filter((l) => l.from === letter.from && l.to === letter.to);
    // 맞은편에서 오는 편지와도 부딪히지 않게 함께 센다. 가로로 놓인 길은 두 줄이 위아래로 떨어져 있어 괜찮다.
    const facing = Math.abs(ux) > 0.99 ? 0 : bag.filter((l) => l.from === letter.to && l.to === letter.from).length;
    const gaps = same.length + facing - 1;
    const touching = Math.min(34 / Math.abs(ux), 24 / Math.abs(uy)); // 두 봉투가 막 맞닿는 간격
    let scale = 1;
    let [desk, last] = room(scale);
    while (gaps > 0 && scale > SMALLEST && (last - desk) / gaps < touching * scale) {
      scale -= 0.05;
      [desk, last] = room(scale);
    }
    const size = 34 * Math.abs(ux) + 24 * Math.abs(uy);
    const gap = gaps > 0 ? Math.min(size, (last - desk) / gaps) : 0;
    return [...at(desk + same.indexOf(letter) * gap), scale];
  }

  /** 상태를 그대로 그린다. events 가 있으면 그 일이 일어나는 모습을 덧붙인다. */
  show(state, events = []) {
    const { level, lang } = this;
    const t = TEXT[lang];
    const moving = events.length > 0 && !still();
    const open = bridgeOpen(level, state.turn);
    this.svg.classList.toggle('high-water', !open);

    this.houseNodes.forEach((g, i) => {
      const flag = state.flags[i];
      const cloth = g.querySelector('.flag');
      const drawn = String(flag);
      if (cloth.dataset.flag !== drawn) {
        cloth.dataset.flag = drawn;
        cloth.innerHTML = flag === null
          ? '<rect class="no-flag" x="-13" y="-11" width="30" height="22" rx="1.5"/>'
          : `<g class="cloth"><path class="cloth-body say-${flag}" d="M-13 -11 q8 -3 15 0 t15 0 V11 q-8 3 -15 0 t-15 0 Z"/><g transform="translate(2 0)">${shapeArt(flag, 7)}</g></g>`;
        if (moving && flag !== null) {
          cloth.firstElementChild.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 220, delay: 190, fill: 'backwards', easing: 'ease-out' });
        }
      }
      if (level.houses[i].kind === 'dated') g.querySelector('.badge-day').textContent = state.days[i];
    });

    this.pins.replaceChildren(...level.roads.flatMap((r, i) => {
      if (level.houses[r.to].kind !== 'careful') return [];
      const { at, end, ux, uy } = this.lines[i];
      const [bx, by] = at(end);
      const say = state.pins[r.to][r.from];
      const g = el('g', { class: 'pin', transform: `translate(${bx - ux * 12 - uy * 15} ${by - uy * 12 + ux * 15})` },
        say === undefined ? '<circle class="pin-empty" r="8"/>' : `<circle class="pin-full say-${say}" r="9"/>${shapeArt(say, 5)}`);
      return [g];
    }));

    this.#showLetters(state, events, moving);
    const flags = level.houses.map((_, i) => `${houseName(lang, i)} ${state.flags[i] === null ? t.noFlag : shapeName(lang, state.flags[i])}`);
    this.svg.setAttribute('aria-label', flags.join(', '));
  }

  #showLetters(state, events, moving) {
    const alive = new Set(state.bag.map((l) => l.id));
    const [first] = events;
    for (const [id, token] of this.tokens) {
      if (alive.has(id)) continue;
      this.tokens.delete(id);
      token.touch.remove();
      if (moving && first?.letter.id === id) this.#flyAway(token, first);
      else token.remove();
    }
    for (const letter of state.bag) {
      const [x, y, scale] = this.#spot(letter, state.bag);
      let token = this.tokens.get(letter.id);
      const fresh = !token;
      if (fresh) {
        token = el('g', { class: 'token' }, `${envelopeArt(letter.say)}${letter.day === null ? '' : `<g transform="translate(16 -11)"><circle class="day-dot" r="8"/><text class="day" y="3.6">${letter.day}</text></g>`}`);
        token.dataset.id = letter.id;
        token.touch = el('rect', { class: 'touch', x: -22, y: -20, width: 44, height: 40 });
        for (const node of [token, token.touch]) node.addEventListener('click', () => this.onPick(letter.id));
        this.letters.append(token);
        this.touches.append(token.touch);
        this.tokens.set(letter.id, token);
      }
      const to = `translate(${x}px, ${y}px) scale(${scale})`;
      const from = token.style.transform;
      token.style.transform = to;
      token.touch.style.transform = to;
      if (!moving) continue;
      if (fresh) {
        const home = this.level.houses[letter.from];
        token.animate([
          { transform: `translate(${home.x}px, ${home.y}px) scale(0.3)`, opacity: 0 },
          { transform: to, opacity: 1 },
        ], { duration: 260, delay: 330, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.3,1)' });
      } else if (from !== to) {
        token.animate([{ transform: from }, { transform: to }], { duration: 200, easing: 'ease-out' });
      }
    }
    // 먹지로 보낸 편지는 가방에도 남으므로 날아가는 것은 사본이다.
    if (moving && first && alive.has(first.letter.id)) {
      const copy = this.tokens.get(first.letter.id).cloneNode(true);
      this.letters.append(copy);
      this.#flyAway(copy, first);
    }
  }

  #flyAway(token, event) {
    token.style.pointerEvents = 'none';
    const from = token.style.transform;
    const target = this.level.houses[event.letter.to];
    let frames;
    if (event.type === 'washed') {
      const start = this.level.houses[event.letter.from];
      const mid = `translate(${(start.x + target.x) / 2}px, ${(start.y + target.y) / 2}px)`;
      frames = [{ transform: from, opacity: 1 }, { transform: mid, opacity: 1, offset: 0.45 }, { transform: `${mid} translate(14px, 30px) rotate(50deg) scale(0.6)`, opacity: 0 }];
    } else {
      frames = [{ transform: from, opacity: 1 }, { transform: `translate(${target.x}px, ${target.y}px) scale(0.5)`, opacity: 0.2 }];
    }
    const flight = token.animate(frames, { duration: event.type === 'washed' ? 620 : 210, easing: 'ease-in' });
    flight.onfinish = () => token.remove();
    flight.oncancel = () => token.remove();
  }

  /** 가방의 편지를 고르는 동안 마을에서도 같은 편지를 짚어 준다. */
  point(ids, className) {
    for (const [id, token] of this.tokens) token.classList.toggle(className, ids.includes(id));
  }

  cheer() {
    if (still()) return;
    this.houseNodes.forEach((g, i) => {
      g.querySelector('.cloth')?.animate(
        [{ transform: 'rotate(0)' }, { transform: 'rotate(-9deg)' }, { transform: 'rotate(7deg)' }, { transform: 'rotate(0)' }],
        { duration: 520, delay: 420 + i * 70, easing: 'ease-in-out' },
      );
    });
  }
}

export const letterText = (lang, letter) => `${houseName(lang, letter.from)} → ${houseName(lang, letter.to)}, ${shapeMark(lang, letter.say)}`;
export const isTurning = (letter) => letter.say === TURN_OVER;
