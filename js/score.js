// 도장(점수), 진행 기록, 공유 글. 저장소나 화면은 모르는 순수 함수만 둔다.
import { start, deliver, status, TURN_OVER } from './engine.js';

/** 최소 배달이면 3개, 두 번까지 더 쓰면 2개, 그 밖에는 1개. 도움말을 봤으면 최대 2개. */
export function seals(best, used, hinted = false) {
  const earned = used <= best ? 3 : used <= best + 2 ? 2 : 1;
  return hinted ? Math.min(earned, 2) : earned;
}

export const emptyProgress = () => ({
  version: 1,
  levels: {}, // 판 id → { used, seals }
  daily: {}, // 날짜 → { used, seals }
  endless: { seed: null, number: 1, top: 0 },
  playing: null, // 풀다 만 판 { id, moves, hinted }
  settings: { lang: 'ko', sound: true },
});

/** 저장된 글자를 읽는다. 깨졌거나 모르는 형식이면 새로 시작한다. */
export function readProgress(text) {
  const fresh = emptyProgress();
  let saved;
  try {
    saved = JSON.parse(text);
  } catch {
    return fresh;
  }
  if (!saved || saved.version !== 1) return fresh;
  return {
    version: 1,
    levels: cleanRecords(saved.levels),
    daily: cleanRecords(saved.daily),
    endless: {
      seed: typeof saved.endless?.seed === 'string' ? saved.endless.seed : null,
      number: Number.isInteger(saved.endless?.number) && saved.endless.number > 0 ? saved.endless.number : 1,
      top: Number.isInteger(saved.endless?.top) && saved.endless.top > 0 ? saved.endless.top : 0,
    },
    playing: cleanPlaying(saved.playing),
    settings: {
      lang: saved.settings?.lang === 'en' ? 'en' : 'ko',
      sound: saved.settings?.sound !== false,
    },
  };
}

function cleanRecords(records) {
  if (!records || typeof records !== 'object') return {};
  return Object.fromEntries(Object.entries(records)
    .filter(([, r]) => Number.isInteger(r?.used) && r.seals >= 1 && r.seals <= 3)
    .map(([id, r]) => [id, { used: r.used, seals: r.seals }]));
}

function cleanPlaying(playing) {
  if (typeof playing?.id !== 'string' || !Array.isArray(playing.moves)) return null;
  if (!playing.moves.every((m) => Number.isInteger(m?.letterId))) return null;
  if (playing.moves.length === 0 && playing.hinted !== true) return null;
  return { id: playing.id, moves: playing.moves.map((m) => ({ letterId: m.letterId, copy: m.copy === true })), hinted: playing.hinted === true };
}

/** 풀다 만 판의 배달을 처음부터 다시 밟아 상태를 되살린다. 판과 맞지 않거나 이미 끝난 기록이면 null. */
export function replay(level, moves) {
  const history = [start(level)];
  try {
    for (const m of moves) history.push(deliver(level, history.at(-1), m.letterId, m).state);
  } catch {
    return null;
  }
  return history.some((state) => status(state) === 'settled') ? null : history;
}

/** 더 나은 기록만 남긴다. */
export function record(records, id, used, earned) {
  const old = records[id];
  if (!old) return { ...records, [id]: { used, seals: earned } };
  return { ...records, [id]: { used: Math.min(old.used, used), seals: Math.max(old.seals, earned) } };
}

/** 탭을 여러 개 열어 두면 저장된 진행이 더 새로울 수 있다. 푼 기록은 양쪽을 합치고, 설정과 풀다 만 판은 저장된 쪽을 따른다. */
export function mergeProgress(mine, text) {
  if (text === null) return mine;
  const saved = readProgress(text);
  const join = (a, b) => Object.entries(b).reduce((all, [id, r]) => record(all, id, r.used, r.seals), a);
  return {
    ...saved,
    levels: join(mine.levels, saved.levels),
    daily: join(mine.daily, saved.daily),
    endless: {
      seed: saved.endless.seed ?? mine.endless.seed,
      number: Math.max(mine.endless.number, saved.endless.number),
      top: Math.max(mine.endless.top, saved.endless.top),
    },
  };
}

/** 주소의 # 뒤를 읽는다. 잘리거나 깨진 주소면 빈 글을 줘서 첫 화면으로 가게 한다. */
export function hashText(hash) {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
}

export const NEED_TO_OPEN = 3;

/** 앞 장에서 세 판을 풀면 다음 장이 열린다. 장 안에서는 아무 판이나 골라도 된다. */
export function openChapters(chapters, records) {
  const solved = (c) => c.levels.filter((l) => records[l.id]).length;
  let open = true;
  return chapters.map((c, i) => {
    if (i > 0) open = open && solved(chapters[i - 1]) >= NEED_TO_OPEN;
    return open;
  });
}

export function dateText(date) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** 오늘의 판은 월요일에 가장 쉽고 일요일에 가장 어렵다. */
export function dailyNumber(date) {
  return [21, 2, 5, 8, 11, 14, 17][date.getDay()];
}

/** 어제나 오늘까지 끊기지 않고 푼 날 수. */
export function streak(records, today) {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!records[dateText(day)]) day.setDate(day.getDate() - 1);
  let count = 0;
  while (records[dateText(day)]) {
    count += 1;
    day.setDate(day.getDate() - 1);
  }
  return count;
}

const MARKS = { 0: '▲', 1: '●', 2: '■', [TURN_OVER]: '↻' };

/** 배달한 편지의 모양만 차례로 늘어놓는다. 떠내려간 편지는 물결. 길은 드러나지 않는다. */
export function trail(level, moves) {
  let state = start(level);
  return moves.map((m) => {
    const letter = state.bag.find((l) => l.id === m.letterId);
    const step = deliver(level, state, m.letterId, m);
    state = step.state;
    return step.events[0].type === 'washed' ? '~' : MARKS[letter.say];
  }).join('');
}

export function shareText({ title, used, best, marks, lang, url }) {
  const line = lang === 'en' ? `${used} deliveries (best ${best})` : `배달 ${used}번 (최소 ${best}번)`;
  return `${title}\n${line}\n${marks}\n${url}`;
}
