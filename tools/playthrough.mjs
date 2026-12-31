// 실제 브라우저로 처음부터 끝까지 플레이해 본다. playwright 는 저장소에 넣지 않고 따로 설치한 폴더를 알려 준다.
//   mkdir /tmp/pw && cd /tmp/pw && npm init -y && npm i playwright && npx playwright install chromium
//   PLAYWRIGHT_DIR=/tmp/pw node tools/playthrough.mjs [chromium|firefox|webkit] [--shots]
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
import { pressEach, tabDuring, blocked, full } from './checks.mjs';
import { CHAPTERS, LEVELS } from '../js/levels.js';
import { start, deliver, status, choices } from '../js/engine.js';
import { solve } from '../js/solver.js';
import { generate, dailyLevel } from '../js/generator.js';

const need = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'x.js'));
const engine = process.argv[2]?.startsWith('--') ? 'chromium' : (process.argv[2] ?? 'chromium');
const shots = process.argv.includes('--shots');
const docs = fileURLToPath(new URL('../docs/', import.meta.url));

const { server, url } = await serve();
const browser = await need('playwright')[engine].launch();
const problems = [];
const passed = [];
const step = (name) => { passed.push(name); console.log('확인', name); };

async function open(options, hash = '', init = undefined) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  if (init) await page.addInitScript(init);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`오류: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => { if (!r.url().startsWith(url) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) problems.push(`바깥 요청 ${r.url()}`); });
  await page.goto(url + hash);
  return { context, page };
}

const noSideScroll = async (page, name) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 0) problems.push(`${name}: 가로로 ${over}px 넘침`);
};

/** 마을 그림에서 한가운데를 눌렀을 때 그 편지가 잡히지 않는 봉투. 움직이는 중에는 재지 않는다. */
function misplaced() {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) return [];
  return [...document.querySelectorAll('.token')].filter((token) => {
    const r = token.querySelector('.env').getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return hit?.closest('.board') && hit.closest('.token') !== token;
  }).map((token) => token.dataset.id);
}

/** 첫 화면의 소인 그림이 글이나 단추를 덮은 넓이. */
function coveredText() {
  const mark = document.querySelector('.cover .postmark').getBoundingClientRect();
  const range = document.createRange();
  return [...document.querySelectorAll('.cover h1, .cover p, .cover .button')].flatMap((node) => {
    range.selectNodeContents(node);
    return node.matches('.button') ? [node.getBoundingClientRect()] : [...range.getClientRects()];
  }).reduce((sum, r) => sum + Math.max(0, Math.min(r.right, mark.right) - Math.max(r.left, mark.left)) * Math.max(0, Math.min(r.bottom, mark.bottom) - Math.max(r.top, mark.top)), 0);
}

/** 답을 따라 한 통씩 배달한다. how 는 편지를 고르는 방식. */
async function play(page, level, moves, how, before = []) {
  await page.locator('.card').first().waitFor();
  let state = start(level);
  for (const m of before) state = deliver(level, state, m.letterId, m).state;
  for (const [turn, m] of moves.entries()) {
    const wrong = await page.evaluate(misplaced);
    assert.deepEqual(wrong, [], `${level.id}: 봉투를 눌러도 다른 편지가 잡힘`);
    const letter = state.bag.find((l) => l.id === m.letterId);
    const cards = page.locator('.card');
    const ids = await cards.evaluateAll((all) => all.map((c) => c.dataset.ids.split(',').map(Number)));
    const at = ids.findIndex((list) => list.includes(letter.id));
    assert.ok(at >= 0, `${level.id}: 카드가 없음`);
    if (m.copy) await (how === 'keys' ? page.keyboard.press('c') : page.locator('.carbon').click());
    if (how === 'keys') await page.keyboard.press(String(at + 1));
    else if (how === 'arrows') {
      // 첫 배달 뒤에는 초점이 남은 편지로 옮겨 가 있다.
      const here = turn === 0 ? -1 : await page.evaluate(() => [...document.querySelectorAll('.card')].indexOf(document.activeElement));
      if (turn > 0) assert.doesNotMatch(await page.locator('.message').textContent(), /바꿉니다|씁니다/, '결과 대신 미리보기가 보임');
      assert.ok(turn === 0 || here >= 0, `${level.id}: 배달 뒤 초점을 잃음`);
      const steps = here < 0 ? at + 1 : (at - here + ids.length) % ids.length;
      for (let k = 0; k < steps; k += 1) await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
    } else if (how === 'tap') await cards.nth(at).tap();
    else await cards.nth(at).click();
    state = deliver(level, state, letter.id, m).state;
  }
}

async function solved(page, name) {
  await page.locator('.result').waitFor({ timeout: 5000 });
  const marks = await page.locator('.result .marks-3').count();
  assert.equal(marks, 1, `${name}: 도장 3개가 아님`);
}

// 1. 휴대폰 크기에서 손가락으로 41판을 차례로. '다음 판' 단추만 눌러 이어 간다.
{
  const { context, page } = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: engine !== 'firefox' });
  const touch = engine === 'firefox' ? 'click' : 'tap';
  await noSideScroll(page, '첫 화면');
  await page.locator('.cover .button').click();
  for (const level of LEVELS) {
    await page.locator('h1', { hasText: level.title.ko }).waitFor({ timeout: 5000 });
    await noSideScroll(page, level.id);
    await play(page, level, solve(level).moves, touch);
    await solved(page, level.id);
    await page.locator('.result .button.main').click();
  }
  await page.locator('.all-done').waitFor();
  assert.equal(await page.locator('.stamp.done .marks-3').count(), LEVELS.length);
  await page.reload();
  assert.equal(await page.locator('.stamp.done').count(), LEVELS.length);
  step(`손가락으로 ${LEVELS.length}판을 이어서 풀고 새로 열어도 기록이 남음`);
  await context.close();
}

// 2. 자판만으로 한 장씩: 숫자 열쇠와 화살표.
{
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
  await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab'); // 사파리는 기본 설정에서 Option 을 눌러야 링크로 간다
  await page.keyboard.press('Enter');
  for (const [i, level] of CHAPTERS[0].levels.entries()) {
    await page.locator('h1', { hasText: level.title.ko }).waitFor();
    await play(page, level, solve(level).moves, i % 2 ? 'keys' : 'arrows');
    await solved(page, level.id);
    await page.keyboard.press(i % 2 ? 'n' : 'Enter');
  }
  await page.locator('h1', { hasText: CHAPTERS[1].levels[0].title.ko }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.cover').waitFor();
  step('자판만으로 첫 장을 풀고 지도로 돌아옴');
  await context.close();
}

// 3. 틀렸을 때: 막힘 안내, 되돌리기, 도움말, 처음부터.
{
  const { context, page } = await open({ viewport: { width: 390, height: 844 } }, '#order-1');
  await page.locator('.card').first().hover();
  assert.match(await page.locator('.message').textContent(), /바꿉니다/); // 누르기 전에는 미리보기
  await page.locator('.card').first().click();
  await page.waitForTimeout(300);
  assert.match(await page.locator('.message').textContent(), /다른 말이 남아/); // 누른 뒤에는 결과
  await page.locator('.card').first().click();
  await page.locator('.stuck').waitFor();
  await page.locator('.settings button').nth(1).click();
  assert.match(await page.locator('.message').textContent(), /^Well: switched to circle/);
  await page.locator('.settings button').nth(1).click();
  assert.match(await page.locator('.message').textContent(), /^우물: 깃발을 동그라미/);
  await page.locator('[data-action="hint"]').click();
  await page.locator('[data-action="undo"].hinted').waitFor();
  assert.match(await page.locator('.message').textContent(), /2번 되돌리면/);
  await page.locator('[data-action="undo"]').click();
  await page.locator('[data-action="undo"]').click();
  await page.locator('[data-action="hint"]').click();
  await page.locator('.card.hinted').click();
  await page.locator('.card').click();
  await page.locator('.result .marks-2').waitFor();
  step('막힘 안내, 되돌리기, 도움말, 도움말을 쓰면 도장 두 개');
  await page.reload();
  assert.equal(await page.locator('.card').count(), 2); // 끝낸 판은 처음부터
  await page.locator('.card').first().click();
  await page.locator('[data-action="hint"]').click();
  await page.locator('.hinted').first().waitFor();
  await page.reload();
  await page.locator('.message', { hasText: '이어서' }).waitFor();
  assert.match(await page.locator('.count').textContent(), /배달 1번/);
  assert.equal(await page.locator('.card').count(), 1);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('late-letters')).playing.hinted), true);
  await page.locator('[data-action="undo"]').click();
  await page.reload();
  await page.locator('.card').nth(1).waitFor();
  assert.match(await page.locator('.count').textContent(), /배달 0번/);
  await play(page, LEVELS[0], solve(LEVELS[0]).moves, 'click');
  await page.locator('.result .marks-2').waitFor(); // 되돌리고 새로 열어도 도움말을 쓴 표시는 남는다
  step('새로 고쳐도 풀던 판이 이어지고, 되돌린 판과 끝낸 판은 처음부터');
  await page.locator('.result .button', { hasText: '다시 풀기' }).click();
  assert.equal(await page.locator('.card').count(), 2);
  await page.locator('.token').nth(0).click(); // 마을 위의 편지를 눌러도 배달된다
  assert.equal(await page.locator('.card').count(), 1);
  step('마을 그림의 편지를 눌러 배달');
  await page.goto(`${url}#order-2`);
  await page.locator('h1', { hasText: LEVELS[1].title.ko }).waitFor();
  await page.locator('[data-action="hint"]').click();
  await page.locator('.hinted').first().waitFor();
  await page.reload();
  await page.locator('.card').first().waitFor();
  assert.equal(await page.locator('.message').textContent(), '');
  await play(page, LEVELS[1], solve(LEVELS[1]).moves, 'click');
  await page.locator('.result .marks-2').waitFor();
  await page.locator('.result .button', { hasText: '다시 풀기' }).click();
  await play(page, LEVELS[1], solve(LEVELS[1]).moves, 'click');
  await solved(page, '다시 풀기');
  step('배달 전에 도움말만 보고 새로 고쳐도 도장 두 개, 끝낸 뒤 다시 풀면 세 개');
  await context.close();

  for (const hash of ['#%', '#%E0%A4%A']) {
    const broken = await open({ viewport: { width: 390, height: 844 } }, hash);
    await broken.page.locator('.cover .button').waitFor({ timeout: 5000 });
    await broken.context.close();
  }
  step('깨진 주소로 열어도 첫 화면');
}

// 4. 오늘의 판과 끝없는 우체국.
{
  const { context, page } = await open({ viewport: { width: 390, height: 844 } }, '#daily');
  await page.locator('.board svg').waitFor({ timeout: 20000 });
  const today = dailyLevel(new Date());
  await play(page, today, solve(today).moves, 'click');
  await solved(page, 'daily');
  await page.locator('.result .button.main').click();
  await page.locator('.extra-link', { hasText: '번 만에 풀었습니다' }).waitFor();
  step('오늘의 판');
  await page.locator('.extra-link', { hasText: '끝없는 우체국' }).click();
  for (const number of [1, 2, 3, 4, 5, 6, 7, 8]) {
    await page.locator('h1', { hasText: `${number}번째 판` }).waitFor({ timeout: 20000 });
    const seed = await page.evaluate(() => JSON.parse(localStorage.getItem('late-letters')).endless.seed);
    const level = generate(seed, number);
    if (level.tide) {
      assert.match(await page.locator('.village .legend[open]').textContent(), /떠내려갑니다/);
      await play(page, level, solve(level).moves.slice(0, 1), 'click');
      assert.equal(await page.locator('.side .legend:not([open])').count(), 1);
      await page.locator('[data-action="undo"]').click();
    }
    const { moves } = solve(level);
    if (number === 8) {
      await play(page, level, moves.slice(0, 2), 'click');
      await page.reload();
      await page.locator('.message', { hasText: '이어서' }).waitFor({ timeout: 20000 });
      await play(page, level, moves.slice(2), 'click', moves.slice(0, 2));
    } else await play(page, level, moves, 'click');
    await solved(page, `endless ${number}`);
    if (number < 8) await page.locator('.result .button.main').click();
  }
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('late-letters')).endless.top), 8);
  step('끝없는 우체국 8판, 여덟째 판은 중간에 새로 고쳐 이어서');
  await context.close();
}

// 5. 언어, 소리, 결과 복사, 좁은 화면.
{
  const { context, page } = await open({ viewport: { width: 320, height: 568 }, ...(engine === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}) });
  await page.locator('.settings button').nth(1).click();
  assert.equal(await page.locator('h1').textContent(), 'Late Letters');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  await page.locator('.settings button').nth(0).click();
  assert.equal(await page.locator('.settings button').nth(0).getAttribute('aria-pressed'), 'false');
  await page.reload();
  assert.equal(await page.locator('h1').textContent(), 'Late Letters');
  assert.equal(await page.locator('.settings button').nth(0).getAttribute('aria-pressed'), 'false');
  await noSideScroll(page, '320 첫 화면');
  await page.locator('.cover .button').click();
  await play(page, LEVELS[0], solve(LEVELS[0]).moves, 'keys');
  await page.locator('.result .button', { hasText: 'Copy result' }).click();
  await page.locator('.shared').waitFor();
  if (engine === 'chromium') {
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(text, /^Late Letters, Late letters 1\n2 deliveries \(best 2\)\n●▲\nhttp/);
  }
  step('영어 전환, 소리 끄기, 저장, 결과 복사');

  const all = Object.fromEntries(LEVELS.map((l) => [l.id, { used: 99, seals: 1 }]));
  for (const lang of ['ko', 'en']) {
    await page.evaluate(([levels, settings]) => localStorage.setItem('late-letters', JSON.stringify({ version: 1, levels, settings })), [all, { lang, sound: false }]);
    for (const level of LEVELS) {
      await page.goto('about:blank');
      await page.goto(`${url}#${level.id}`);
      await page.locator('.board svg').waitFor();
      await noSideScroll(page, `320 ${lang} ${level.id}`);
      const small = await page.locator('button:visible, a:visible').evaluateAll((list) => list.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map((b) => b.textContent));
      if (small.length > 0) problems.push(`320 ${lang} ${level.id}: 작은 단추 ${small}`);
      const cut = await page.locator('.card').evaluateAll((list) => list.filter((c) => c.scrollWidth > c.clientWidth + 1).length);
      if (cut > 0) problems.push(`320 ${lang} ${level.id}: 글이 넘친 카드 ${cut}개`);
    }
  }
  step('320px 에서 두 언어로 모든 판의 배치');

  for (const lang of ['ko', 'en']) {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.evaluate(([levels, settings]) => localStorage.setItem('late-letters', JSON.stringify({ version: 1, levels, settings })), [all, { lang, sound: false }]);
    for (const level of LEVELS) {
      await page.goto('about:blank');
      await page.goto(`${url}#${level.id}`);
      await page.locator('.card').first().waitFor();
      const hidden = await page.evaluate(() => {
        const top = document.querySelector('.actions').getBoundingClientRect().top;
        return [...document.querySelectorAll('.card')].filter((c) => c.getBoundingClientRect().bottom > top + 1).length;
      });
      if (hidden > 0) problems.push(`360x740 ${lang} ${level.id}: 단추 줄에 가린 카드 ${hidden}장`);
    }
    for (const levels of [{}, all]) {
      await page.evaluate(([l, settings]) => localStorage.setItem('late-letters', JSON.stringify({ version: 1, levels: l, settings })), [levels, { lang, sound: false }]);
      for (const width of [320, 360, 375, 390, 412, 430, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('about:blank');
        await page.goto(url);
        await page.locator('.cover').waitFor();
        const area = await page.evaluate(coveredText);
        if (area > 0) problems.push(`${width}px ${lang} 첫 화면: 소인이 글을 ${Math.round(area)}px² 덮음`);
      }
    }
  }
  step('360x740 에서 가린 카드 없음, 여덟 가지 폭에서 소인이 글을 덮지 않음');
  await context.close();
}

// 6. 움직임이 켜져 있을 때 빠르게 눌러도 상태가 어긋나지 않는지.
{
  const { context, page } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  const all = Object.fromEntries(LEVELS.map((l) => [l.id, { used: 99, seals: 1 }]));
  await page.evaluate((levels) => localStorage.setItem('late-letters', JSON.stringify({ version: 1, levels })), all);
  for (const id of ['tide-5', 'copy-5', 'far-6']) {
    const level = LEVELS.find((l) => l.id === id);
    await page.goto('about:blank');
    await page.goto(`${url}#${id}`);
    await page.locator('.board svg').waitFor();
    await play(page, level, solve(level).moves, 'keys');
    await solved(page, id);
    await page.waitForTimeout(1200);
    const [tokens, bag] = await page.evaluate(() => [document.querySelectorAll('.token').length, document.querySelectorAll('.stuck').length]);
    let s = start(level);
    for (const m of solve(level).moves) s = deliver(level, s, m.letterId, m).state;
    assert.deepEqual([tokens, bag], [s.bag.length, 0], id);
  }
  step('움직임이 켜진 채로 빠르게 배달');
  await context.close();
}

// 7. 한글 입력 상태의 단축키, 자판 초점, 이미 끝난 수순이 저장된 경우.
{
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } }, '#copy-1');
  const level = LEVELS.find((l) => l.id === 'copy-1');
  const all = Object.fromEntries(LEVELS.map((l) => [l.id, { used: 99, seals: 1 }]));
  await page.evaluate((levels) => localStorage.setItem('late-letters', JSON.stringify({ version: 1, levels })), all);
  await page.goto('about:blank');
  await page.goto(`${url}#${level.id}`);
  // 입력기를 켤 수는 없으니, 한글 입력 상태에서 브라우저가 넘기는 것과 같은 이벤트를 만들어 보낸다.
  const korean = (key, code) => page.evaluate(([k, c]) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: c, bubbles: true, cancelable: true })), [key, code]);
  const count = (n) => page.locator('.count', { hasText: `배달 ${n}번` }).waitFor({ timeout: 3000 });
  await page.locator('.card').first().click();
  await count(1);
  await korean('ㅋ', 'KeyZ');
  await count(0);
  await page.locator('.card').first().click();
  await count(1);
  await korean('ㄱ', 'KeyR');
  await count(0);
  await korean('ㅊ', 'KeyC');
  await page.locator('.carbon[aria-pressed="true"]').waitFor({ timeout: 3000 });
  await korean('ㅡ', 'KeyM');
  await page.locator('.settings button[aria-pressed="false"]').waitFor({ timeout: 3000 });
  await korean('ㅗ', 'KeyH');
  await page.locator('.card.hinted').waitFor({ timeout: 5000 });
  await korean('ㅊ', 'KeyC'); // 먹지를 도로 내려놓는다
  await play(page, level, solve(level).moves, 'click');
  await page.locator('.result').waitFor();
  await korean('ㅜ', 'KeyN');
  await page.locator('h1', { hasText: LEVELS[LEVELS.indexOf(level) + 1].title.ko }).waitFor({ timeout: 3000 });
  step('한글 입력 상태에서도 단축키가 들음');
  await context.close();
}
{
  for (const hash of ['', '#order-1']) {
    const { context, page } = await open({ viewport: { width: 390, height: 844 } }, hash);
    for (const at of [0, 1]) {
      await page.locator('.settings button').nth(at).focus();
      const top = await page.evaluate(() => window.scrollY);
      await page.keyboard.press('Enter');
      const after = await page.evaluate(() => ({ at: [...document.querySelectorAll('.settings button')].indexOf(document.activeElement), top: window.scrollY }));
      assert.equal(after.at, at, `${hash || '첫 화면'}: 설정 단추 ${at}번을 누른 뒤 초점을 잃음`);
      assert.ok(Math.abs(after.top - top) < 80, `${hash || '첫 화면'}: 설정 단추를 누르자 화면이 ${top}에서 ${after.top}으로 옮겨감`);
    }
    await context.close();
  }
  step('소리와 언어를 자판으로 바꿔도 초점이 그 단추에 남음');
}
{
  const { context, page } = await open({ viewport: { width: 390, height: 844 } });
  const { moves } = solve(LEVELS[0]);
  await page.evaluate((playing) => localStorage.setItem('late-letters', JSON.stringify({ version: 1, playing })), { id: LEVELS[0].id, moves, hinted: false });
  await page.goto('about:blank');
  await page.goto(`${url}#${LEVELS[0].id}`);
  await page.locator('.board svg').waitFor();
  assert.equal(await page.locator('.result').count(), 0);
  await play(page, LEVELS[0], moves, 'click');
  await solved(page, '끝난 수순');
  step('이미 끝난 수순이 저장돼 있으면 처음부터');
  await context.close();
}

// 8. 탭 두 개를 열어 두고 번갈아 쓴다.
{
  const { context, page } = await open({ viewport: { width: 390, height: 844 } });
  const other = await context.newPage();
  await other.goto(url);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('late-letters')));
  await page.locator('.cover .button').click();
  await play(page, LEVELS[0], solve(LEVELS[0]).moves, 'click');
  await solved(page, '탭 두 개');
  await other.locator('.stamp.done').waitFor({ timeout: 3000 }); // 먼저 열어 둔 첫 화면에도 도장이 찍힌다
  await other.locator('.settings button').nth(0).click();
  await page.locator('.settings button[aria-pressed="false"]').waitFor({ timeout: 3000 });
  assert.deepEqual(Object.keys((await stored()).levels), [LEVELS[0].id]);
  // 두 탭에서 다른 판을 풀다가 한쪽에서 언어를 바꿔도, 마지막으로 만진 판이 풀다 만 판으로 남는다.
  await page.locator('.result .button.main').click();
  await page.locator('h1', { hasText: LEVELS[1].title.ko }).waitFor();
  await page.locator('.card').first().click();
  await other.goto(`${url}#${LEVELS[2].id}`);
  await other.locator('.card').first().click();
  await other.locator('.settings button').nth(1).click();
  await page.locator('h1', { hasText: LEVELS[1].title.en }).waitFor({ timeout: 3000 });
  assert.match(await page.locator('.count').textContent(), /1 deliver/);
  assert.equal((await stored()).playing.id, LEVELS[2].id);
  step('탭 두 개에서 번갈아 해도 기록이 지워지지 않고 설정이 함께 바뀜');
  await context.close();
}

// 9. 누를 수 있는 것을 모두 자판으로 눌러 보고, 그때마다 초점이 남는지.
{
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
  const all = Object.fromEntries(LEVELS.map((l) => [l.id, { used: 99, seals: 1 }]));
  const settle = async () => {
    await page.waitForTimeout(20); // 주소가 바뀐 것은 다음 차례에 알려진다
    await page.waitForFunction(() => !document.querySelector('.wait') && !document.querySelector('.message')?.textContent.startsWith('길을 찾는'), null, { timeout: 20000 });
    await page.waitForTimeout(20);
  };
  const screen = (hash, { level, moves = [], levels = all, ...saved } = {}, then = async () => {}) => async () => {
    await page.evaluate((text) => localStorage.setItem('late-letters', text), JSON.stringify({ version: 1, levels, settings: { sound: false }, playing: level && { id: level.id, moves }, ...saved }));
    await page.goto('about:blank');
    await page.goto(url + hash);
    await page.locator('h1').waitFor({ timeout: 20000 });
    await settle();
    await then();
  };
  const [plain, copy] = ['order-1', 'copy-1'].map((id) => LEVELS.find((l) => l.id === id));
  const endless = { seed: 'focus', number: 3, top: 2 };
  const far = generate(endless.seed, endless.number);
  const daily = dailyLevel(new Date());
  const last = (level) => ({ level, moves: solve(level).moves.slice(0, -1) });
  const finish = (level) => () => play(page, level, solve(level).moves.slice(-1), 'click', solve(level).moves.slice(0, -1));
  const share = async () => {
    await finish(plain)();
    await page.locator('.result .button').nth(2).click();
    await page.locator('.shared').waitFor();
  };
  const inBag = start(plain).bag.map((l) => ({ letterId: l.id }));
  const screens = {
    '첫 화면': screen('', { levels: {} }),
    '다 푼 첫 화면': screen(''),
    '판의 처음': screen('#order-1'),
    '한 통 배달한 판': screen('#order-1', { level: plain, moves: inBag.slice(0, 1) }),
    '막힌 판': screen('#order-1', { level: plain, moves: inBag }),
    '끝낸 판': screen('#order-1', last(plain), finish(plain)),
    '결과를 복사한 판': screen('#order-1', last(plain), share),
    '먹지를 켠 판': screen('#copy-1', {}, () => page.keyboard.press('c')),
    '먹지를 쓴 판': screen('#copy-1', { level: copy, moves: [{ letterId: start(copy).bag[0].id, copy: true }] }),
    '오늘의 판': screen('#daily'),
    '끝낸 오늘의 판': screen('#daily', last(daily), finish(daily)),
    '끝없는 우체국': screen('#endless', { endless, level: far, moves: solve(far).moves.slice(0, 1) }),
    '끝낸 끝없는 우체국': screen('#endless', { endless, ...last(far) }, finish(far)),
  };
  let tried = 0;
  for (const [name, ready] of Object.entries(screens)) {
    const keys = /^(한 통|막힌|끝낸 판|먹지를 켠|끝없는)/.test(name) ? ['Enter', 'z', 'r', 'h', 'c', 'm', 'n', '1', 'ArrowRight', 'Escape'] : ['Enter'];
    for (const key of keys) {
      const { tried: n, lost } = await pressEach(page, ready, settle, key);
      assert.ok(n > 0, `${name}: 누를 것이 없음`);
      tried += n;
      if (lost.length > 0) problems.push(`${name}: 누른 뒤 초점을 잃음 ${lost.join(', ')}`);
    }
  }
  step(`화면 ${Object.keys(screens).length}가지에서 자판으로 ${tried}번 눌러 봄`);
  await context.close();
}

// 10. 도움말이 늦게 와도 그사이 달라진 판에는 쓰지 않는다.
{
  const { context, page } = await open({ viewport: { width: 390, height: 844 } }, '#order-1', () => {
    window.Worker = class extends Worker { postMessage(m) { setTimeout(() => super.postMessage(m), 700); } };
  });
  const [first, second] = solve(LEVELS[0]).moves;
  const card = (m) => page.locator(`.card[data-ids="${m.letterId}"]`);
  await card(second).click();
  await page.locator('[data-action="hint"]').click();
  await page.locator('[data-action="undo"]').click();
  await card(first).click();
  const message = await page.locator('.message').textContent();
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('.message').textContent(), message);
  await card(second).click();
  await solved(page, '늦은 도움말');
  step('늦게 온 도움말은 버림');
  await context.close();
}

// 11. 저장소가 막히거나 꽉 차거나 망가져도 이번 방문의 기록과 설정은 남는다.
{
  const seed = (page, text) => page.evaluate((v) => { window.full = false; localStorage.setItem('late-letters', v); }, text);
  const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('late-letters')));
  const reopen = async (page, hash = '') => { await page.goto('about:blank'); await page.goto(url + hash); };
  const solveLevel = async (page, level) => {
    await page.evaluate((id) => { location.hash = id; }, level.id);
    await page.locator('h1', { hasText: level.title.ko }).waitFor();
    await play(page, level, solve(level).moves, 'click');
    await solved(page, level.id);
  };
  const home = async (page) => { await page.evaluate(() => { location.hash = ''; }); await page.locator('.cover').waitFor(); };
  const done = (page) => page.locator('.stamp.done').count();
  const sound = (page) => page.locator('.settings button').nth(0).getAttribute('aria-pressed');
  const notice = (page) => page.locator('#unsaved').textContent();
  const size = { viewport: { width: 390, height: 844 } };
  const old = { version: 1, levels: { [LEVELS[0].id]: { used: 9, seals: 1 } }, settings: { lang: 'ko', sound: true } };

  /** 소리를 끄고 세 판을 풀고 끝없는 우체국도 하나 푼 뒤에 모두 그대로인지. */
  async function visit(page, name) {
    await page.locator('.settings button').nth(0).click();
    for (const level of LEVELS.slice(0, 3)) await solveLevel(page, level);
    assert.equal(await sound(page), 'false', `${name}: 끈 소리가 다시 켜짐`);
    await home(page);
    assert.equal(await done(page), 3, `${name}: 푼 기록이 사라짐`);
    assert.equal(await page.locator('.chapter.shut').count(), CHAPTERS.length - 2, `${name}: 다음 장이 열리지 않음`);
    await page.evaluate(() => { location.hash = 'endless'; });
    await page.locator('h1', { hasText: '1번째 판' }).waitFor({ timeout: 20000 });
    const cards = page.locator('.card');
    await cards.first().click();
    await home(page);
    await page.evaluate(() => { location.hash = 'endless'; });
    await page.locator('.message', { hasText: '이어서' }).waitFor({ timeout: 20000 });
    await home(page);
    await page.locator('.settings button').nth(1).click();
    assert.equal(await page.locator('h1').textContent(), 'Late Letters');
    await page.locator('.settings button').nth(0).click();
    assert.equal(await page.locator('h1').textContent(), 'Late Letters', `${name}: 고른 언어가 되돌아감`);
    assert.equal(await sound(page), 'true');
  }
  const rows = {
    '저장소가 막힘': async () => {
      const { context, page } = await open(size, '', blocked);
      await visit(page, '막힘');
      assert.notEqual(await notice(page), '');
      return context;
    },
    '처음 왔는데 꽉 참': async () => {
      const { context, page } = await open(size, '', full);
      await visit(page, '처음, 꽉 참');
      assert.notEqual(await notice(page), '');
      return context;
    },
    '예전 기록이 있고 꽉 참, 뒤에 공간이 남': async () => {
      const { context, page } = await open(size, '', full);
      await seed(page, JSON.stringify(old));
      await reopen(page);
      await visit(page, '꽉 참');
      assert.notEqual(await notice(page), '');
      assert.deepEqual(await stored(page), old);
      await page.evaluate(() => { window.full = false; });
      await page.locator('.settings button').nth(1).click();
      assert.equal(await notice(page), '');
      assert.equal(Object.keys((await stored(page)).levels).length, 3);
      return context;
    },
    '망가진 값': async () => {
      const { context, page } = await open(size);
      const odd = '{"version":1,"levels":[1],"daily":3,"endless":"x","playing":{"id":1},"settings":[]}';
      for (const text of [odd, '', '{', '[]', 'null', '"글"', '{"version":9}']) {
        await seed(page, text);
        await reopen(page);
        assert.equal(await done(page), 0, text);
        await solveLevel(page, LEVELS[0]);
        assert.deepEqual(Object.keys((await stored(page)).levels), [LEVELS[0].id], text);
        if (text === odd) continue;
        // 쓰는 도중에 읽을 수 없게 되어도 이번 방문의 기록은 남는다
        await seed(page, text);
        await solveLevel(page, LEVELS[1]);
        assert.equal(Object.keys((await stored(page)).levels).length, 2, `쓰는 도중 ${text}`);
      }
      assert.equal(await notice(page), '');
      return context;
    },
    '첫 배포 때의 형식': async () => {
      const { context, page } = await open(size);
      await seed(page, JSON.stringify({ version: 1, levels: old.levels, daily: {}, endless: { seed: 'x', number: 2, top: 1 }, settings: { lang: 'ko', sound: false } }));
      await reopen(page);
      assert.equal(await done(page), 1);
      assert.equal(await sound(page), 'false');
      await solveLevel(page, LEVELS[1]);
      const now = await stored(page);
      assert.deepEqual([Object.keys(now.levels).length, now.endless.number, now.settings.sound], [2, 2, false]);
      return context;
    },
    '탭 두 개, 한쪽만 꽉 참': async () => {
      const { context, page } = await open(size, '', full);
      const other = await context.newPage();
      await other.goto(url);
      await solveLevel(page, LEVELS[0]);
      await other.locator('.settings button').nth(0).click();
      await page.locator('.settings button[aria-pressed="false"]').waitFor({ timeout: 3000 });
      await solveLevel(other, LEVELS[1]);
      await home(page);
      await page.waitForFunction(() => document.querySelectorAll('.stamp.done').length === 2, null, { timeout: 3000 });
      await page.evaluate(() => { window.full = false; });
      await solveLevel(page, LEVELS[2]);
      const now = await stored(page);
      assert.deepEqual([Object.keys(now.levels).length, now.settings.sound], [3, false]);
      return context;
    },
  };
  for (const [name, run] of Object.entries(rows)) {
    const context = await run();
    step(`저장: ${name}`);
    await context.close();
  }
}

// 12. 결과와 첫 화면에 적는 말, 글쇠를 누르고 있을 때.
{
  const { context, page } = await open({ viewport: { width: 1280, height: 800 } });
  const all = Object.fromEntries(LEVELS.map((l) => [l.id, { used: l.best, seals: 3 }]));
  const seed = async (hash, more = {}) => {
    await page.evaluate((text) => localStorage.setItem('late-letters', text), JSON.stringify({ version: 1, levels: all, settings: { sound: false }, ...more }));
    await page.goto('about:blank');
    await page.goto(url + hash);
  };
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('late-letters')));
  /** 꼭 n 번 만에 끝나는 배달 순서. */
  const inExactly = (level, n) => {
    const walk = (state, left) => {
      if (status(state) === 'settled') return left === 0 ? [] : null;
      if (left === 0) return null;
      for (const m of choices(state)) {
        const rest = walk(deliver(level, state, m.letterId, m).state, left - 1);
        if (rest) return [m, ...rest];
      }
      return null;
    };
    return walk(start(level), n);
  };
  const result = async () => {
    await page.locator('.result').waitFor({ timeout: 5000 });
    return [await page.locator('.result .result-marks').getAttribute('aria-label'), await page.locator('.result > p:not(.count)').first().textContent()];
  };

  const level = LEVELS.find((l) => l.id === 'rumor-1'); // 최소 3번. 5번, 7번에도 끝낼 수 있다
  await seed('', { levels: { ...all, [level.id]: undefined } });
  for (const [what, used, hinted, marks, text, best] of [
    ['처음', 7, false, 1, '3번 만에도 풀 수 있습니다.', { used: 7, seals: 1 }],
    ['같음', 7, false, 1, '3번 만에도 풀 수 있습니다.', { used: 7, seals: 1 }],
    ['더 나음', 5, false, 2, '3번 만에도 풀 수 있습니다.', { used: 5, seals: 2 }],
    ['최소', 3, false, 3, '가장 적은 배달로 풀었습니다.', { used: 3, seals: 3 }],
    ['더 못함', 5, false, 2, '3번 만에도 풀 수 있습니다.', { used: 3, seals: 3 }],
    ['도움말을 봄', 3, true, 2, '가장 적은 배달로 풀었습니다.', { used: 3, seals: 3 }],
  ]) {
    await page.goto('about:blank');
    await page.goto(`${url}#${level.id}`);
    await page.locator('.card').first().waitFor();
    if (hinted) { await page.keyboard.press('h'); await page.locator('.hinted').first().waitFor(); }
    await play(page, level, inExactly(level, used), 'click');
    assert.deepEqual(await result(), [`도장 ${marks}개`, text], `결과 ${what}`);
    assert.deepEqual((await stored()).levels[level.id], best, `남는 기록 ${what}`);
    await page.goto('about:blank');
    await page.goto(url);
    await page.locator(`.stamp[href="#${level.id}"][aria-label$="도장 ${best.seals}개"]`).waitFor({ timeout: 3000 });
  }
  // 이어 풀 판이 없으면 '다음 판'이라고 적지 않는다.
  const main = async () => { await result(); return page.locator('.result .button.main').textContent(); };
  const last = (l) => ({ playing: { id: l.id, moves: solve(l).moves.slice(0, -1) } });
  for (const [what, id, levels, label] of [
    ['다음 판이 열려 있음', 'order-5', all, '다음 판'],
    ['다음 장이 닫혀 있음', 'order-5', {}, '지도로'],
    ['마지막 판', LEVELS.at(-1).id, all, '지도로'],
  ]) {
    const l = LEVELS.find((x) => x.id === id);
    await seed(`#${id}`, { levels, ...last(l) });
    await play(page, l, solve(l).moves.slice(-1), 'click', solve(l).moves.slice(0, -1));
    assert.equal(await main(), label, what);
    await page.locator('.result .button.main').click();
    await (label === '지도로' ? page.locator('.cover') : page.locator('h1', { hasText: LEVELS[LEVELS.indexOf(l) + 1].title.ko })).waitFor({ timeout: 3000 });
  }
  for (const [levels, text] of [[all, '모든 판에서 도장 세 개를 받았습니다.'], [{ ...all, [level.id]: { used: 5, seals: 2 } }, '모든 마을을 하나로 모았습니다. 도장을 다 채워 보세요.']]) {
    await seed('', { levels });
    assert.equal(await page.locator('.all-done').textContent(), text);
  }
  // 오늘의 판은 가장 적게 배달한 기록이 첫 화면에 남는다.
  const today = dailyLevel(new Date());
  const { moves } = solve(today);
  const key = today.id.split('/')[0].replace('day-', '');
  for (const [what, before, after] of [['처음', null, today.best], ['더 나음', today.best + 3, today.best], ['같음', today.best, today.best], ['더 못함', today.best - 1, today.best - 1]]) {
    await seed('#daily', { daily: before === null ? {} : { [key]: { used: before, seals: 1 } } });
    await page.locator('.board svg').waitFor({ timeout: 20000 });
    await play(page, today, moves, 'click');
    await result();
    await page.locator('.result .button.main').click();
    await page.locator('.extra-link', { hasText: `오늘은 ${after}번 만에 풀었습니다` }).waitFor({ timeout: 3000 }).catch(() => assert.fail(`오늘의 판 ${what}`));
  }
  step('결과와 첫 화면에 적는 말이 처음, 같음, 더 나음, 더 못함에 모두 맞음');

  const hold = async (name) => {
    for (let k = 0; k < 6; k += 1) { await page.keyboard.down(name); await page.waitForTimeout(40); }
    await page.keyboard.up(name);
  };
  const count = async () => Number((await page.locator('.count').textContent()).match(/배달 (\d+)번/)[1]);
  for (const name of ['1', 'Enter']) {
    await seed('#rumor-1');
    await page.locator('.card').first().focus();
    await hold(name);
    assert.equal(await count(), 1, `${name}: 누르고 있으면 편지를 잇달아 배달함`);
  }
  await page.locator('.card').first().click();
  await hold('z');
  assert.equal(await count(), 0, '되돌리기는 누르고 있는 동안 이어진다');
  await seed('#order-1', last(LEVELS[0]));
  await page.locator('.card').first().focus();
  await hold('Enter');
  assert.equal(await page.locator('.result').count(), 1, 'Enter 를 누르고 있으면 결과를 지나쳐 다음 판으로 감');
  await seed('#copy-1');
  await page.locator('.card').first().waitFor();
  await hold('c');
  assert.equal(await page.locator('.carbon').getAttribute('aria-pressed'), 'true', '먹지가 켜졌다 꺼졌다 함');
  await seed('#endless', { endless: { seed: 'hold', number: 1, top: 0 } });
  await page.locator('.card').first().waitFor({ timeout: 20000 });
  await page.evaluate(() => { const { random } = Math; window.rolls = 0; Math.random = () => { window.rolls += 1; return random(); }; });
  await hold('n');
  assert.equal(await page.evaluate(() => window.rolls), 1, 'N 을 누르고 있으면 판을 거듭 바꿈');
  step('글쇠를 누르고 있어도 한 번만 듣고, 되돌리기만 이어짐');

  const carbon = page.locator('.carbon');
  for (const l of LEVELS.filter((x) => x.copies > 0)) {
    await seed(`#${l.id}`);
    await page.locator('.card').first().waitFor();
    for (let left = l.best; left > 0; left -= 1) {
      if (await carbon.isEnabled()) await carbon.click(); // 일부러 켜 두고 묻는다
      await page.locator('[data-action="hint"]').click();
      await page.locator('.message', { hasText: `앞으로 ${left}번이면` }).waitFor({ timeout: 10000 }).catch(() => assert.fail(`${l.id}: 도움말대로 했는데 ${left}번이 남지 않음`));
      const turn = /먹지를 (켜고|끄고)/.test(await page.locator('.message').textContent());
      assert.equal(await page.locator('.carbon.hinted').count(), turn ? 1 : 0, `${l.id}: 먹지 단추의 표시`);
      if (turn) await carbon.click();
      await page.locator('.card.hinted').click();
    }
    await result();
  }
  step('먹지를 켠 채로 물어도 도움말대로 하면 가장 적은 배달로 끝남');
  await context.close();
}

// 13. 편지가 날아가거나 도움말을 기다리는 동안 Tab 으로 옮겨 간 초점이 남는지.
{
  const { context, page } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' }, '', () => {
    window.Worker = class extends Worker { postMessage(m) { setTimeout(() => super.postMessage(m), 600); } };
  });
  const all = Object.fromEntries(LEVELS.map((l) => [l.id, { used: 99, seals: 1 }]));
  const at = (id, moves = 0) => async () => {
    const level = LEVELS.find((l) => l.id === id);
    await page.evaluate((text) => localStorage.setItem('late-letters', text), JSON.stringify({ version: 1, levels: all, settings: { sound: false }, playing: { id, moves: solve(level).moves.slice(0, moves) } }));
    await page.goto('about:blank');
    await page.goto(`${url}#${id}`);
    await page.locator('.card').first().focus();
  };
  const waiting = () => page.evaluate(() => document.querySelector('.message').textContent.startsWith('길을 찾는'));
  const flown = () => page.waitForTimeout(800);
  const told = async () => {
    assert.ok(await waiting(), '아직 도움말을 기다리는 중이어야 함');
    await page.locator('.card.hinted').waitFor();
  };
  let tried = 0;
  for (const [name, ready, key, settle] of [
    ['배달', at('rumor-1'), 'Enter', flown],
    ['마지막 배달', at('order-1', solve(LEVELS[0]).moves.length - 1), 'Enter', flown],
    ['되돌리기', at('copy-1', 1), 'z', flown],
    ['도움말', at('copy-1'), 'h', told],
  ]) {
    const { tried: n, lost } = await tabDuring(page, ready, () => page.keyboard.press(key), settle);
    assert.ok(n > 0, `${name}: 옮겨 갈 곳이 없음`);
    assert.deepEqual(lost, [], `${name}: 움직이는 동안 옮긴 초점을 잃음`);
    tried += n;
  }
  step(`움직이는 동안 Tab 으로 ${tried}번 옮겨 봄`);
  await context.close();
}

if (shots) {
  const all = Object.fromEntries(LEVELS.slice(0, 33).map((l, i) => [l.id, { used: 9, seals: 1 + ((i * 7) % 3) }]));
  const cases = [
    { name: 'home', hash: '', size: [390, 844] },
    { name: 'play-rumour', hash: '#rumor-3', size: [390, 844], keys: 3 },
    { name: 'play-tide', hash: '#tide-3', size: [390, 844], scheme: 'dark', keys: 1 },
    { name: 'play-desktop', hash: '#far-1', size: [1280, 800], keys: 3 },
    { name: 'result', hash: '#careful-4', size: [390, 844], keys: 99 },
  ];
  for (const c of cases) {
    const { context, page } = await open({ viewport: { width: c.size[0], height: c.size[1] }, colorScheme: c.scheme ?? 'light', deviceScaleFactor: 2 });
    await page.evaluate((levels) => localStorage.setItem('late-letters', JSON.stringify({ version: 1, levels })), { ...all, ...Object.fromEntries(CHAPTERS[6].levels.map((l) => [l.id, { used: 9, seals: 2 }])) });
    await page.goto('about:blank');
    await page.goto(url + c.hash);
    if (c.keys) {
      const level = LEVELS.find((l) => `#${l.id}` === c.hash);
      await play(page, level, solve(level).moves.slice(0, c.keys), 'keys');
    }
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(docs, `${c.name}.png`) });
    await context.close();
  }
  step('화면 사진');
}

await browser.close();
server.close();
if (problems.length > 0) {
  console.error(`문제 ${problems.length}개\n${[...new Set(problems)].join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`${engine}: 콘솔 오류 0, 바깥 요청 0, 확인 ${passed.length}가지`);
}
