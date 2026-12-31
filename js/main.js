// 화면과 입력. 규칙은 engine.js, 점수와 저장 형식은 score.js 에 있다.
import { start, deliver, status, bridgeOpen, isBridge, TURN_OVER } from './engine.js';
import { CHAPTERS, LEVELS } from './levels.js';
import {
  seals, emptyProgress, readProgress, record, replay, openChapters, dateText, streak, trail, shareText, hashText,
} from './score.js';
import { TEXT, houseName, shapeName, shapeMark, tell } from './text.js';
import { Board, badgeArt, envelopeArt, letterText, still } from './board.js';
import { playEvents, playSettled, playStuck, setSound } from './sound.js';
import { ask } from './jobs.js';
import { openStore } from './store.js';

const KEY = 'late-letters';
const app = document.getElementById('app');
const live = document.getElementById('live');

let storage = null;
try { storage = window.localStorage; } catch { /* 저장소가 막힌 브라우저에서는 이번 방문 동안만 기억한다 */ }
const store = openStore(storage, KEY, readProgress, emptyProgress());
let progress = store.value;
let game = null; // 지금 풀고 있는 판
let t = TEXT[progress.settings.lang];
const lang = () => progress.settings.lang;

function save(change) {
  store.save(change);
  progress = store.value;
  showUnsaved();
}

/** 저장하지 못한 것이 있는 동안 화면 맨 위에 알린다. */
function showUnsaved() {
  const text = store.failed ? t.unsaved : '';
  const note = document.getElementById('unsaved');
  if (note.textContent !== text) note.textContent = text;
}

/** 요소를 만든다. on 으로 시작하면 이벤트, 나머지는 속성. */
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const svg = (viewBox, inner, cls = '') => h('span', { class: `art ${cls}`, 'aria-hidden': 'true', html: `<svg viewBox="${viewBox}">${inner}</svg>` });
const postmark = (n) => svg('0 0 34 22', `<circle cx="11" cy="11" r="8.5"/>${[5, 11, 17].slice(0, n).map((y) => `<path d="M12 ${y} q3 -3 6 0 t6 0 t6 0"/>`).join('')}`, `postmark marks-${n}`);

/* 공통 단추 */

function settingButtons() {
  return h('div', { class: 'settings' },
    h('button', {
      type: 'button', class: 'plain', 'data-setting': 'sound', 'aria-pressed': String(progress.settings.sound), 'aria-label': progress.settings.sound ? t.soundOn : t.soundOff, title: progress.settings.sound ? t.soundOn : t.soundOff, onclick: toggleSound,
    }, svg('0 0 24 24', `<path d="M4 9.5 H8 L13 5.5 V18.5 L8 14.5 H4 Z"/>${progress.settings.sound ? '<path class="open" d="M16 9 a4 4 0 0 1 0 6 M18.6 6.5 a8 8 0 0 1 0 11"/>' : '<path class="open" d="M16.5 9.5 l5 5 M21.5 9.5 l-5 5"/>'}`, 'icon')),
    h('button', { type: 'button', class: 'plain', 'data-setting': 'lang', lang: lang() === 'ko' ? 'en' : 'ko', onclick: toggleLang }, t.otherLang));
}

/** 단추를 새로 만들어도 보던 자리와 자판 초점은 그대로 둔다. */
function inPlace(redraw) {
  const name = (node) => ['href', 'data-setting', 'data-action', 'data-ids'].map((a) => node.getAttribute(a)).find(Boolean);
  const held = document.activeElement;
  const top = window.scrollY;
  redraw();
  window.scrollTo(0, top);
  if (held.isConnected) return;
  const same = name(held) && [...app.querySelectorAll('a, button:not(:disabled)')].find((node) => name(node) === name(held));
  if (same) same.focus({ preventScroll: true });
  else focusTitle();
}

function focusTitle() {
  const title = app.querySelector('h1, .button');
  if (title.matches('h1')) title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

/** 다른 화면으로 옮기면 누른 것이 사라지므로 제목부터 이어 간다. 주소를 열어 처음 들어왔을 때는 그대로 둔다. */
let arrived = false;
function arrive() {
  if (arrived) focusTitle();
  arrived = true;
}

const showSettings = () => inPlace(() => document.querySelector('.settings')?.replaceWith(settingButtons()));

function toggleSound() {
  const sound = !progress.settings.sound;
  save((p) => ({ ...p, settings: { ...p.settings, sound } }));
  setSound(sound);
  showSettings();
}

function toggleLang() {
  const other = lang() === 'ko' ? 'en' : 'ko';
  save((p) => ({ ...p, settings: { ...p.settings, lang: other } }));
  changeLang();
}

function changeLang() {
  applyLang();
  if (game) {
    game.shared = null;
    inPlace(showGame);
  } else if (app.className === 'home') inPlace(showHome);
}

/** 다른 탭에서 푼 기록과 바꾼 설정을 이 탭에도 들인다. */
function takeIn() {
  const was = lang();
  store.refresh();
  progress = store.value;
  setSound(progress.settings.sound);
  if (lang() !== was) changeLang();
  else if (app.className === 'home') inPlace(showHome);
  else showSettings();
}

function applyLang() {
  t = TEXT[lang()];
  document.documentElement.lang = lang();
  document.title = t.title;
  showUnsaved();
}

/* 첫 화면 */

function showHome() {
  game = null;
  const open = openChapters(CHAPTERS, progress.levels);
  const todo = CHAPTERS.flatMap((c, i) => (open[i] ? c.levels : [])).find((l) => !progress.levels[l.id]);
  const isNew = Object.keys(progress.levels).length === 0;
  const today = new Date();
  const doneToday = progress.daily[dateText(today)];
  const firstLocked = open.indexOf(false);

  const cover = h('header', { class: 'cover' },
    h('div', { class: 'cover-in' },
      h('div', { class: 'cover-text' },
        h('h1', {}, t.title),
        h('p', {}, t.tagline)),
      h('div', { class: 'cover-stamp', 'aria-hidden': 'true' },
        h('div', { class: 'stamp big' }, svg('-30 -42 60 60', '<path class="pole" d="M-16 16 V-38"/><g transform="translate(2 -24)"><path class="cloth-body say-0" d="M-18 -13 q10 -4 19 0 t19 0 V13 q-10 4 -19 0 t-19 0 Z"/><path class="mark" d="M1 -8 L10 7 L-8 7 Z"/></g><path class="hill" d="M-30 18 Q-8 2 30 12 V18 Z"/>')),
        postmark(3)),
      todo
        ? h('a', { class: 'button main', href: `#${todo.id}` }, isNew ? t.begin : t.resume(levelName(todo)))
        : h('p', { class: 'all-done' }, t.allDone(LEVELS.every((l) => progress.levels[l.id].seals === 3)))));

  const extra = h('nav', { class: 'extra' },
    h('a', { class: 'extra-link', href: '#daily' }, h('strong', {}, t.daily),
      h('span', {}, doneToday ? t.dailyDone(doneToday.used) : t.dailyLine(dateText(today), streak(progress.daily, today)))),
    h('a', { class: 'extra-link', href: '#endless' }, h('strong', {}, t.endless),
      h('span', {}, t.endlessLine(progress.endless.number, progress.endless.top))));

  const chapters = CHAPTERS.map((c, i) => h('section', { class: open[i] ? 'chapter' : 'chapter shut' },
    h('h2', {}, c.name[lang()]),
    i === firstLocked ? h('p', { class: 'lock-note' }, t.locked(CHAPTERS[i - 1].name[lang()])) : null,
    h('ol', { class: 'stamps' }, c.levels.map((l, k) => {
      const got = progress.levels[l.id];
      const inside = [h('span', { class: 'number' }, String(k + 1)), got ? postmark(got.seals) : null];
      return h('li', {}, open[i]
        ? h('a', { class: got ? 'stamp done' : 'stamp', href: `#${l.id}`, 'aria-label': t.levelLabel(c.name[lang()], k + 1, l.title[lang()], got?.seals ?? 0), title: l.title[lang()] }, inside)
        : h('span', { class: 'stamp', 'aria-hidden': 'true' }, inside));
    }))));

  app.className = 'home';
  app.replaceChildren(cover, extra, h('div', { class: 'chapters' }, chapters),
    h('footer', { class: 'foot' }, settingButtons(),
      h('details', {}, h('summary', {}, t.about), h('p', {}, t.aboutText, ' ', h('a', { href: 'https://github.com/parksungyun0411/late-letters' }, t.source)))));
  window.scrollTo(0, 0);
}

const chapterOf = (level) => CHAPTERS.find((c) => c.id === level.chapter);
const levelName = (level) => `${chapterOf(level).name[lang()]} ${chapterOf(level).levels.indexOf(level) + 1}`;

/* 판 열기 */

function openGame(level, mode, more = {}) {
  game = { level, mode, history: [start(level)], moves: [], carbon: false, hinted: false, message: () => '', tip: null, shared: null, ...more };
  const left = progress.playing?.id === level.id ? progress.playing : null;
  const history = left && replay(level, left.moves);
  if (history) Object.assign(game, { history, moves: left.moves.slice(), hinted: left.hinted, message: () => (left.moves.length > 0 ? t.resumed : '') });
  showGame();
  keep();
  arrive();
}

async function prepare(name, input, then) {
  app.className = 'wait';
  const waiting = h('p', { tabindex: '-1' }, t.making);
  app.replaceChildren(waiting);
  if (arrived) waiting.focus({ preventScroll: true });
  const asked = location.hash;
  game = null;
  try {
    const level = await ask(name, input);
    if (location.hash === asked) then(level);
  } catch {
    if (location.hash !== asked) return;
    app.replaceChildren(h('p', {}, t.makeFailed), h('a', { class: 'button', href: '#' }, t.home));
    arrive();
  }
}

function route() {
  const where = hashText(location.hash);
  const level = LEVELS.find((l) => l.id === where);
  if (level && openChapters(CHAPTERS, progress.levels)[CHAPTERS.indexOf(chapterOf(level))]) {
    openGame(level, 'story');
  } else if (where === 'daily') {
    const now = new Date();
    prepare('daily', { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() }, (made) => openGame(made, 'daily', { date: dateText(now) }));
  } else if (where === 'endless') {
    openEndless();
  } else {
    showHome();
    arrive();
  }
}

function openEndless(fresh = false) {
  if (fresh || !progress.endless.seed) {
    const seed = Math.random().toString(36).slice(2, 8);
    save((p) => ({ ...p, endless: { ...p.endless, seed } }));
  }
  const { seed, number } = progress.endless;
  prepare('endless', { seed, number }, (made) => openGame(made, 'endless', { number }));
}

/** 새로 고치거나 나갔다 와도 이어서 하도록 풀던 판 하나를 남긴다. 배달 전이라도 도움말을 봤으면 그 표시를 남긴다. */
function keep() {
  const { level: { id }, hinted } = game;
  const moves = game.moves.slice();
  const going = (moves.length > 0 || hinted) && status(now()) !== 'settled';
  save((p) => {
    if (going) return { ...p, playing: { id, moves, hinted } };
    return p.playing?.id === id ? { ...p, playing: null } : p;
  });
}

function gameTitle() {
  if (game.mode === 'daily') return `${t.daily} ${game.date}`;
  if (game.mode === 'endless') return t.endlessTitle(game.number);
  return game.level.title[lang()];
}

/* 게임 화면 */

let board = null;
const parts = {};

function showGame() {
  const { level, mode } = game;
  parts.board = h('div', { class: 'board' });
  parts.message = h('p', { class: 'message' });
  parts.desk = h('section', { class: 'desk', 'aria-label': t.bag });
  parts.actions = h('div', { class: 'actions' });
  parts.tide = level.tide ? h('div', { class: 'tide' }) : null;
  const note = level.note?.[lang()];
  parts.help = legend(level, mode);

  app.className = 'play';
  app.replaceChildren(
    h('header', { class: 'bar' },
      h('a', { class: 'plain back', href: '#', 'aria-label': t.home, title: t.home }, svg('0 0 24 24', '<path class="open" d="M14.5 5.5 L8 12 L14.5 18.5"/>', 'icon')),
      h('div', { class: 'where' }, mode === 'story' ? h('p', {}, levelName(level)) : null, h('h1', {}, gameTitle())),
      settingButtons()),
    h('section', { class: 'village' }, note ? h('p', { class: 'note' }, note) : null, parts.board, parts.message),
    h('div', { class: 'side' }, ...[parts.tide, parts.desk, parts.actions].filter(Boolean)),
  );
  board = new Board(parts.board, { onPick: pick });
  board.open(level, lang());
  window.scrollTo(0, 0);
  draw([]);
}

const LOW_WATER = '<path class="deck" d="M3 9 Q16 3 29 9 M7 8 V15 M16 6 V15 M25 8 V15"/><path class="wave" d="M2 18.5 q3.5 -3 7 0 t7 0 t7 0 t7 0"/>';
const HIGH_WATER = '<rect class="flood" x="0" y="0" width="32" height="22"/><path class="wave" d="M2 8 q3.5 -3 7 0 t7 0 t7 0 t7 0 M2 15 q3.5 -3 7 0 t7 0 t7 0 t7 0"/>';

/** 이 마을에만 있는 집과 물때 설명. 장을 거치지 않고 온 사람도 볼 수 있게 한다. */
function legend(level, mode) {
  const rows = [
    ['careful', t.legendCareful], ['dated', t.legendDated], ['boaster', t.legendBoaster],
  ].filter(([kind]) => level.houses.some((x) => x.kind === kind))
    .map(([kind, text]) => h('li', {}, svg('-14 -14 28 28', badgeArt(kind), 'badge-icon'), h('span', {}, text)));
  if (level.tide) rows.push(h('li', {}, svg('0 0 32 22', LOW_WATER, 'badge-icon'), h('span', {}, t.legendTide)));
  if (level.letters.some((l) => l.say === TURN_OVER)) rows.push(h('li', {}, svg('-18 -14 36 28', envelopeArt(TURN_OVER), 'badge-icon'), h('span', {}, t.legendTurn)));
  if (rows.length === 0 || (mode === 'story' && level.note)) return null;
  return h('details', { class: 'legend' }, h('summary', {}, t.legend), h('ul', {}, rows));
}

const now = () => game.history.at(-1);

/** 겉보기가 같은 편지는 한 장으로 묶는다. */
function piles(state) {
  const map = new Map();
  for (const l of state.bag) {
    const k = `${l.from}${l.to}${l.say}@${l.day}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(l);
  }
  return [...map.values()];
}

function pick(letterId) {
  if (!game || status(now()) !== 'playing') return;
  const copy = game.carbon && now().copies > 0;
  const { state, events } = deliver(game.level, now(), letterId, { copy });
  game.history.push(state);
  game.moves.push({ letterId, copy });
  game.carbon = false;
  game.tip = null;
  playEvents(events);
  const end = status(state);
  const agreed = end === 'playing' && state.flags.every((f) => f !== null && f === state.flags[0]);
  const { level } = game;
  // 안내는 글이 아니라 글을 만드는 함수로 둔다. 언어를 바꾸면 그 언어로 다시 나온다.
  game.message = () => tell(lang(), level, events, 'did') + (agreed ? ` ${t.notYet}` : '');
  if (end === 'settled') finish();
  if (end === 'stuck') playStuck();
  update(events);
}

function finish() {
  const used = game.moves.length;
  const earned = seals(game.level.best, used, game.hinted);
  game.earned = earned;
  const { level, mode, date, number } = game;
  save((p) => {
    if (mode === 'story') return { ...p, levels: record(p.levels, level.id, used, earned) };
    if (mode === 'daily') return { ...p, daily: record(p.daily, date, used, earned) };
    return number === p.endless.number ? { ...p, endless: { ...p.endless, number: number + 1, top: p.endless.top + 1 } } : p;
  });
  playSettled(now().flags[0]);
  board.cheer();
}

function undo(steps = 1) {
  if (!game || game.history.length <= 1) return;
  const back = Math.min(steps, game.history.length - 1);
  game.history.splice(-back);
  game.moves.splice(-back);
  game.carbon = false;
  game.tip = null;
  game.message = () => '';
  update([]);
}

function restart() {
  if (!game) return;
  if (status(now()) === 'settled') game.hinted = false; // 끝낸 판을 다시 풀 때는 도움말을 쓰지 않은 것으로 센다
  undo(game.history.length - 1);
}

function toggleCarbon() {
  if (now().copies <= 0 || status(now()) !== 'playing') return;
  game.carbon = !game.carbon;
  const on = game.carbon;
  game.message = () => (on ? t.carbonOn : t.carbonOff);
  update([]);
}

async function hint() {
  if (!game || status(now()) === 'settled') return;
  const asked = now();
  game.message = () => t.thinking;
  showMessage();
  let tip;
  try {
    tip = await ask('advise', { level: game.level, history: game.history });
  } catch {
    tip = { type: 'unknown' };
  }
  if (!game || now() !== asked) return; // 기다리는 사이 판이 달라졌으면 그 도움말은 맞지 않는다
  game.hinted = true;
  game.tip = tip;
  if (tip.type === 'move') {
    const letter = now().bag.find((l) => l.id === tip.move.letterId);
    game.message = () => t.hintMove(letterText(lang(), letter), tip.left, tip.move.copy, game.carbon);
  } else {
    game.message = () => (tip.type === 'undo' ? t.hintUndo(tip.steps, tip.certain) : t.hintUnknown);
  }
  update([]);
}

/** 이야기에서 이어 풀 판. 마지막 판이거나 다음 장이 아직 닫혀 있으면 없다. */
function following() {
  const after = game.mode === 'story' ? LEVELS[LEVELS.indexOf(game.level) + 1] : null;
  return after && openChapters(CHAPTERS, progress.levels)[CHAPTERS.indexOf(chapterOf(after))] ? after : null;
}

function next() {
  if (game.mode === 'endless') {
    openEndless();
    return;
  }
  location.hash = following()?.id ?? '';
}

async function share() {
  const shown = now();
  const url = `${location.origin}${location.pathname}${game.mode === 'daily' ? '#daily' : ''}`;
  const name = game.mode === 'story' ? levelName(game.level) : gameTitle();
  const text = shareText({
    title: `${t.title}, ${name}`, used: game.moves.length, best: game.level.best, marks: trail(game.level, game.moves), lang: lang(), url,
  });
  const ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
  if (!game || now() !== shown) return;
  game.shared = { ok, text };
  inPlace(() => showDesk(false));
}

/* 다시 그리기 */

function update(events) {
  keep();
  draw(events);
}

function draw(events) {
  const state = now();
  const focused = document.activeElement;
  const cardIndex = [...parts.desk.querySelectorAll('.card')].indexOf(focused);
  const action = focused?.dataset?.action;
  board.show(state, events);
  if (parts.tide) showTide(state);
  showDesk(events.length > 0);
  showActions();
  placeHelp();
  showMessage();
  const cards = [...parts.desk.querySelectorAll('.card')];
  quiet = true;
  if (status(state) === 'settled' && events.length > 0) parts.desk.querySelector('.button').focus({ preventScroll: true });
  else if (cardIndex >= 0 || action) {
    // 누른 단추가 그대로 있으면 거기, 사라졌거나 꺼졌으면 편지, 편지도 없으면 남은 단추
    const same = action && app.querySelector(`[data-action="${action}"]:not(:disabled)`);
    const card = cards[Math.min(Math.max(cardIndex, 0), cards.length - 1)];
    (same ?? card ?? parts.actions.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
  }
  quiet = false;
  mark();
}

/** 장을 거치지 않고 들어온 사람에게는 첫 배달 전까지 설명을 펴서 보여 준다. 그 뒤에는 접어서 단추 아래에 둔다. */
function placeHelp() {
  const { help } = parts;
  if (!help) return;
  const first = game.mode !== 'story' && game.moves.length === 0;
  const place = document.querySelector(first ? '.village' : '.side');
  if (help.parentNode === place) return;
  help.open = first;
  place.append(help);
}

function showMessage() {
  const message = game.message();
  parts.message.textContent = message;
  const state = now();
  const end = status(state);
  live.textContent = end === 'settled' ? t.settled(shapeName(lang(), state.flags[0])) : end === 'stuck' ? `${message} ${t.stuck}` : message;
}

function showTide(state) {
  const { tide } = game.level;
  const cells = Array.from({ length: 7 }, (_, i) => {
    const open = bridgeOpen(game.level, state.turn + i);
    return h('li', { class: `${open ? 'low' : 'high'}${i === 0 ? ' now' : ''}` },
      svg('0 0 32 22', open ? LOW_WATER : HIGH_WATER),
      h('span', { class: 'unseen' }, open ? t.tideOpen : t.tideShut));
  });
  parts.tide.replaceChildren(
    h('p', {}, h('strong', {}, t.tide), ' ', bridgeOpen(game.level, state.turn) ? t.tideOpen : t.tideShut),
    h('ol', { 'data-length': String(tide.length) }, cells),
  );
}

function showDesk(entering) {
  const state = now();
  const end = status(state);
  if (end === 'settled') {
    parts.desk.replaceChildren(resultPanel(state, entering));
    return;
  }
  const head = h('div', { class: 'desk-head' },
    h('h2', {}, t.bag, end === 'stuck' ? null : h('span', { class: 'in-bag' }, t.bagCount(state.bag.length))),
    h('p', { class: 'count' }, h('span', {}, t.used(game.moves.length)), h('span', { class: 'best' }, t.best(game.level.best))));
  if (end === 'stuck') {
    parts.desk.replaceChildren(head, h('div', { class: 'stuck' }, h('strong', {}, t.stuck), h('p', {}, t.stuckHelp)));
    return;
  }
  const carbon = game.level.copies > 0 ? [h('button', {
    type: 'button', class: 'carbon', 'data-action': 'carbon', 'aria-pressed': String(game.carbon), disabled: state.copies <= 0, onclick: toggleCarbon,
  }, h('strong', {}, t.carbon), h('span', {}, t.carbonLeft(state.copies)))] : [];
  parts.desk.replaceChildren(head, ...carbon,
    h('ul', { class: 'cards' }, piles(state).map((pile, i) => h('li', {}, card(pile, i)))));
}

// 배달하면 다음 카드가 곧바로 포인터나 초점 밑에 놓인다. 그때 미리보기를 띄우면 방금 일어난 일을 읽을 수 없으므로,
// 자리를 스스로 옮겼을 때만 띄운다.
let quiet = false;
let clickedAt = { clientX: -99, clientY: -99 };
const movedAway = (e) => Math.hypot(e.clientX - clickedAt.clientX, e.clientY - clickedAt.clientY) > 24;

function card(pile, index) {
  const [letter] = pile;
  const [from, to] = [houseName(lang(), letter.from), houseName(lang(), letter.to)];
  const ids = pile.map((l) => l.id);
  const peek = () => {
    board.point(ids, 'picked');
    parts.message.textContent = tell(lang(), game.level, deliver(game.level, now(), letter.id).events, 'will');
  };
  const leave = () => {
    if (!game) return; // 화면을 떠나며 카드가 사라질 때도 불린다
    board.point([], 'picked');
    parts.message.textContent = game.message();
  };
  return h('button', {
    type: 'button',
    class: `card${isBridge(game.level, letter.from, letter.to) ? ' over-bridge' : ''}`,
    'data-ids': ids.join(),
    'aria-label': t.letterLabel(from, to, shapeName(lang(), letter.say), letter.day, pile.length),
    onclick: (e) => { clickedAt = e; pick(letter.id); },
    onpointermove: (e) => { if (e.pointerType === 'mouse' && movedAway(e)) peek(); },
    onpointerleave: leave,
    onfocus: (e) => { if (!quiet && e.target.matches(':focus-visible')) peek(); },
    onblur: leave,
  },
  svg('-18 -13 36 26', envelopeArt(letter.say), 'card-env'),
  h('span', { class: 'words' },
    h('span', { class: 'route' }, h('span', {}, from), h('span', { class: 'arrow' }, '→'), h('span', {}, to)),
    letter.day === null ? null : h('span', { class: 'date' }, t.day(letter.day))),
  pile.length > 1 ? h('span', { class: 'many' }, `×${pile.length}`) : null,
  index < 9 ? h('kbd', {}, String(index + 1)) : null);
}

function mark() {
  const tip = game.tip;
  const id = tip?.type === 'move' ? tip.move.letterId : null;
  board.point(id === null ? [] : [id], 'hinted');
  for (const c of parts.desk.querySelectorAll('.card')) c.classList.toggle('hinted', id !== null && c.dataset.ids.split(',').includes(String(id)));
  parts.desk.querySelector('.carbon')?.classList.toggle('hinted', tip?.type === 'move' && tip.move.copy !== game.carbon);
  parts.actions.querySelector('[data-action="undo"]')?.classList.toggle('hinted', tip?.type === 'undo');
}

function resultPanel(state, entering) {
  const used = game.moves.length;
  const { best } = game.level;
  return h('div', { class: entering && !still() ? 'result entering' : 'result' },
    h('h2', {}, t.settled(shapeMark(lang(), state.flags[0]))),
    h('div', { class: 'result-marks', role: 'img', 'aria-label': t.sealCount(game.earned) }, postmark(game.earned)),
    h('p', { class: 'count' }, h('span', {}, t.used(used)), h('span', { class: 'best' }, t.best(best))),
    h('p', {}, used <= best ? t.perfect : t.couldBe(best)),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'button main', 'data-action': 'next', onclick: next }, game.mode === 'endless' || following() ? t.next : t.toHome),
      h('button', { type: 'button', class: 'button', 'data-action': 'again', onclick: restart }, t.again),
      h('button', { type: 'button', class: 'button', 'data-action': 'share', onclick: share }, t.share)),
    game.shared ? h('p', { class: 'shared', role: 'status' }, game.shared.ok ? t.shared : t.shareFailed) : null,
    game.shared && !game.shared.ok ? h('textarea', { readonly: true, rows: '4', onfocus: (e) => e.target.select() }, game.shared.text) : null);
}

function showActions() {
  const first = game.history.length <= 1;
  const settled = status(now()) === 'settled';
  const button = (action, label, key, run, disabled = false) => h('button', { type: 'button', 'data-action': action, disabled, onclick: run }, h('span', {}, label), h('kbd', {}, key));
  parts.actions.hidden = settled;
  parts.actions.replaceChildren(
    button('undo', t.undo, 'Z', () => undo(), first),
    button('restart', t.restart, 'R', restart, first),
    button('hint', t.hint, 'H', hint),
    ...(game.mode === 'endless' ? [button('reroll', t.reroll, 'N', () => openEndless(true))] : []));
}

/* 자판 */

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !game || e.target.matches?.('textarea')) return;
  // 한글 입력 상태에서는 Z 자리의 글자가 'ㅋ' 으로 들어온다. 로마자가 아니면 자판의 자리로 읽는다.
  const key = (/^Key[A-Z]$/.test(e.code) && !/^[a-z]$/i.test(e.key) ? e.code.slice(3) : e.key).toLowerCase();
  // 누르고 있는 동안 이어서 듣는 것은 되돌리기와 편지 고르기뿐이다. 편지를 잇달아 배달하거나 결과를 지나치지 않게 한다.
  if (e.repeat && !/^(z|backspace|arrow.*)$/.test(key)) {
    if (key === 'enter') e.preventDefault();
    return;
  }
  if (/^[1-9]$/.test(key)) {
    const pile = piles(now())[Number(key) - 1];
    if (pile && status(now()) === 'playing') pick(pile[0].id);
  } else if (key === 'z' || key === 'backspace') undo();
  else if (key === 'r') restart();
  else if (key === 'h') hint();
  else if (key === 'c') toggleCarbon();
  else if (key === 'm') toggleSound();
  else if (key === 'n') {
    if (status(now()) === 'settled') next();
    else if (game.mode === 'endless') openEndless(true);
  } else if (key === 'escape') location.hash = '';
  else if (key === 'arrowright' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowup') {
    const cards = [...parts.desk.querySelectorAll('.card')];
    if (cards.length === 0) return;
    const at = cards.indexOf(document.activeElement);
    const step = key === 'arrowright' || key === 'arrowdown' ? 1 : -1;
    cards[at < 0 ? 0 : (at + step + cards.length) % cards.length].focus();
  } else return;
  e.preventDefault();
});

window.addEventListener('hashchange', route);
window.addEventListener('storage', (e) => { if (e.key === KEY) takeIn(); });
setSound(progress.settings.sound);
applyLang();
route();
