// 규칙 엔진. 화면·시간·난수를 모르는 순수 함수만 둔다.
// 같은 상태에 같은 편지를 배달하면 항상 같은 결과가 나온다.

export const FLAGS = 3; // 0 세모, 1 동그라미, 2 네모
export const TURN_OVER = 3; // 글 대신 "다음 모양으로 바꿔라"가 적힌 편지
export const KINDS = ['plain', 'careful', 'dated', 'boaster'];

export const nextFlag = (flag) => (flag + 1) % FLAGS;

export function hasDates(level) {
  return level.houses.some((h) => h.kind === 'dated');
}

/** 처음 상태. level 은 바꾸지 않는다. */
export function start(level) {
  return {
    flags: level.houses.map((h) => h.flag),
    pins: level.houses.map((h) => (h.kind === 'careful' ? {} : null)),
    days: level.houses.map((h) => (h.kind === 'dated' ? (h.day ?? 0) : null)),
    bag: level.letters.map((l, id) => ({ id, from: l.from, to: l.to, say: l.say, day: l.day ?? null })),
    nextId: level.letters.length,
    turn: 0,
    copies: level.copies ?? 0,
  };
}

export function isBridge(level, from, to) {
  return level.roads.some((r) => r.from === from && r.to === to && r.bridge === true);
}

/** turn 번째 배달 때 다리가 물 위에 있는가. 시간은 배달할 때만 흐른다. */
export function bridgeOpen(level, turn) {
  if (!level.tide) return true;
  return level.tide[turn % level.tide.length] === 1;
}

/** 집이 편지를 읽고 어떤 깃발을 걸지 정한다. */
function read(level, state, letter) {
  const { to, from, say, day } = letter;
  const kind = level.houses[to].kind;
  const flag = state.flags[to];

  if (kind === 'careful') {
    const pins = { ...state.pins[to], [from]: say };
    const agree = Object.values(pins).filter((p) => p === say).length;
    return { flag: agree >= 2 ? say : flag, pins, day: null, why: agree >= 2 ? null : 'alone' };
  }
  if (kind === 'dated') {
    if (day <= state.days[to]) return { flag, pins: null, day: state.days[to], why: 'old' };
    return { flag: say, pins: null, day, why: null };
  }
  const wanted = say === TURN_OVER ? nextFlag(flag) : say;
  return { flag: wanted, pins: null, day: null, why: null };
}

/**
 * 편지 하나를 배달한다.
 * @returns {{state, events}} events 는 화면이 순서대로 보여 줄 일들
 */
export function deliver(level, state, letterId, { copy = false } = {}) {
  const letter = state.bag.find((l) => l.id === letterId);
  if (!letter) throw new Error(`가방에 없는 편지: ${letterId}`);
  if (copy && state.copies <= 0) throw new Error('남은 먹지가 없음');

  const bag = copy ? state.bag.slice() : state.bag.filter((l) => l !== letter);
  const base = {
    ...state,
    bag,
    turn: state.turn + 1,
    copies: copy ? state.copies - 1 : state.copies,
  };

  if (isBridge(level, letter.from, letter.to) && !bridgeOpen(level, state.turn)) {
    return { state: base, events: [{ type: 'washed', letter }] };
  }

  const { to } = letter;
  const before = state.flags[to];
  const result = read(level, state, letter);
  const events = [{ type: 'arrive', letter }];

  if (result.pins) {
    base.pins = state.pins.slice();
    base.pins[to] = result.pins;
  }
  if (result.day !== null) {
    base.days = state.days.slice();
    base.days[to] = result.day;
  }
  if (result.flag === before) {
    events.push({ type: 'same', house: to, why: result.why ?? 'known' });
    return { state: base, events };
  }

  base.flags = state.flags.slice();
  base.flags[to] = result.flag;
  events.push({ type: 'flag', house: to, before, after: result.flag });

  const say = level.houses[to].kind === 'boaster' ? nextFlag(result.flag) : result.flag;
  const day = letter.day === null ? null : letter.day + 1;
  const written = level.roads
    .filter((r) => r.from === to)
    .map((r, i) => ({ id: state.nextId + i, from: to, to: r.to, say, day }));
  if (written.length > 0) {
    base.bag = [...bag, ...written];
    base.nextId = state.nextId + written.length;
    events.push({ type: 'write', house: to, letters: written });
  }
  return { state: base, events };
}

/** 모두 같은 깃발이고, 가방에 남은 편지도 전부 같은 말이라 더 바뀔 일이 없다. */
export function isSettled(state) {
  const flag = state.flags[0];
  return flag !== null
    && state.flags.every((f) => f === flag)
    && state.bag.every((l) => l.say === flag);
}

/** 'playing' | 'settled' | 'stuck' */
export function status(state) {
  if (isSettled(state)) return 'settled';
  return state.bag.length === 0 ? 'stuck' : 'playing';
}

/** 겉보기와 결과가 똑같은 편지는 한 번만 센다. */
export function choices(state) {
  const seen = new Set();
  const list = [];
  for (const l of state.bag) {
    const k = `${l.from}>${l.to}:${l.say}@${l.day}`;
    if (seen.has(k)) continue;
    seen.add(k);
    list.push({ letterId: l.id, copy: false });
    if (state.copies > 0) list.push({ letterId: l.id, copy: true });
  }
  return list;
}

/** 앞으로의 진행이 같은 상태끼리는 같은 문자열이 된다. */
export function stateKey(level, state) {
  const bag = state.bag.map((l) => `${l.from}>${l.to}:${l.say}@${l.day ?? ''}`).sort().join(',');
  const pins = state.pins.map((p) => (p ? Object.keys(p).sort().map((k) => `${k}${p[k]}`).join('') : '')).join('/');
  const phase = level.tide ? state.turn % level.tide.length : 0;
  return `${state.flags.join('')}|${pins}|${state.days.join('.')}|${bag}|${phase}|${state.copies}`;
}

/** 레벨 데이터 검사. 문제가 있으면 이유를 배열로 돌려준다. */
export function validate(level) {
  const errors = [];
  const n = level.houses.length;
  const dates = hasDates(level);
  const roadSet = new Set();
  level.houses.forEach((h, i) => {
    if (!KINDS.includes(h.kind)) errors.push(`집 ${i}: 모르는 종류 ${h.kind}`);
    if (!(h.flag === null || (h.flag >= 0 && h.flag < FLAGS))) errors.push(`집 ${i}: 깃발 값`);
  });
  for (const r of level.roads) {
    if (r.from === r.to || r.from >= n || r.to >= n || r.from < 0 || r.to < 0) errors.push(`길 ${r.from}>${r.to}`);
    if (roadSet.has(`${r.from}>${r.to}`)) errors.push(`길 중복 ${r.from}>${r.to}`);
    roadSet.add(`${r.from}>${r.to}`);
    if (r.bridge && !level.tide) errors.push('다리가 있는데 물때가 없음');
  }
  level.houses.forEach((h, i) => {
    const incoming = level.roads.filter((r) => r.to === i).length;
    if (h.kind === 'careful' && incoming < 2) errors.push(`집 ${i}: 신중한 집은 들어오는 길이 둘 이상`);
  });
  for (const l of level.letters) {
    if (!roadSet.has(`${l.from}>${l.to}`)) errors.push(`길 없는 편지 ${l.from}>${l.to}`);
    if (!(l.say >= 0 && l.say <= TURN_OVER)) errors.push('편지 내용');
    if (l.say === TURN_OVER) {
      const target = level.houses[l.to];
      if (target.kind === 'careful' || target.kind === 'dated' || target.flag === null) {
        errors.push('"다음 모양" 편지는 깃발이 있는 보통 집과 허풍쟁이 집에만');
      }
    }
    if (dates !== Number.isInteger(l.day)) errors.push('달력 집이 있을 때만, 그리고 그때는 모든 편지에 날짜');
  }
  if (level.tide && !level.tide.every((t) => t === 0 || t === 1)) errors.push('물때 값');
  return errors;
}
