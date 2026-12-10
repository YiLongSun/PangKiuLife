// 遊戲引擎測試: 用 Node 內建測試工具, 不需要安裝任何套件. 執行: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, answer, autoAlloc, finishAlloc, shareText, oddsOf, ODDS_MIN, ODDS_MAX } from '../src/engine/game.js';
import { EVENTS } from '../src/data/events.js';
import { rngOf } from '../src/core/rng.js';
import { avg } from '../src/engine/match.js';
import { JOBS } from '../src/data/jobs.js';

const OPTS = { name: '測試員', number: '7', pos1: 'SS', pos2: '2B', jobId: 'eng', startYear: 2026 };

// 用簡單策略自動玩完一生. strategy(prompt, s, pick) 回傳選項編號
export function autoplay(seed, opts = OPTS, strategy = null) {
  const s = newGame(opts, seed);
  const pick = rngOf({ rng: 777 });
  let guard = 0;
  while (s.phase !== 'ended' && guard++ < 5000) {
    const pr = s.prompt;
    if (pr.type === 'alloc') { autoAlloc(s); finishAlloc(s); continue; }
    let i = strategy ? strategy(pr, s, pick) : null;
    if (i == null) {
      const ok = pr.options.map((o, k) => (o.disabled ? -1 : k)).filter((k) => k >= 0);
      i = pr.key === 'next' ? 0 : pick.pick(ok);
    }
    answer(s, i);
  }
  return s;
}

test('同一組種子會走出同一段人生', () => {
  const a = autoplay('abc');
  const b = autoplay('abc');
  assert.deepEqual(a.career, b.career);
  assert.deepEqual(a.final, b.final);
});

test('每種職業都能玩到 45 歲, 數據合理', () => {
  for (const job of JOBS) {
    for (let i = 0; i < 5; i++) {
      const s = autoplay(`${job.id}-${i}`, { ...OPTS, jobId: job.id, partner: i % 2 ? '峮峮' : null });
      assert.equal(s.phase, 'ended');
      assert.equal(s.career.seasons.length, 21);
      const st = s.career.stats;
      assert.ok(st.h <= st.ab && st.ab <= st.pa && st.hr <= st.h);
      for (const v of Object.values(s.p.ab)) assert.ok(v >= 20 && v <= 80);
      for (const k of ['mood', 'career', 'rapport']) assert.ok(s.p[k] >= 0 && s.p[k] <= 100);
      assert.ok(Number.isFinite(s.final.total));
      assert.match(shareText(s), /種子碼/);
    }
  }
});

test('打擊率落在業餘合理範圍', () => {
  let h = 0, ab = 0;
  for (let i = 0; i < 20; i++) {
    const s = autoplay(`avg-${i}`);
    h += s.career.stats.h; ab += s.career.stats.ab;
  }
  const a = h / ab;
  assert.ok(a > 0.2 && a < 0.42, `平均打擊率 ${a.toFixed(3)}`);
});

test('存檔可以用 JSON 來回轉換', () => {
  const s = newGame(OPTS, 'save');
  answer(s, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});

test('事件沒有一定成功的選項, 每個選項都有失敗結果', () => {
  for (const ev of EVENTS) for (const c of ev.choices) {
    assert.ok(c.bad, `${ev.id}: ${c.label} 沒有失敗結果`);
    assert.ok(c.odds !== undefined, `${ev.id}: ${c.label} 沒有成功率`);
  }
  const s = newGame(OPTS, 'odds');
  for (const ev of EVENTS) for (const c of ev.choices) {
    const o = oddsOf(s, c);
    assert.ok(o >= ODDS_MIN && o <= ODDS_MAX);
  }
});

test('裝備店每年都有高階以上的手套和球棒', () => {
  for (let i = 0; i < 40; i++) {
    const s = newGame(OPTS, `shop-${i}`);
    let guard = 0;
    while (s.prompt.key !== 'shop' && guard++ < 10) answer(s, 0);
    assert.ok(s.y.stock.some((it) => it.type === 'glove' && it.grade >= 2));
    assert.ok(s.y.stock.some((it) => it.type === 'bat' && it.grade >= 2));
  }
});

test('事件選項依成功率由高到低排列', () => {
  for (let i = 0; i < 30; i++) {
    const s = newGame(OPTS, `order-${i}`);
    let guard = 0;
    while (s.phase !== 'ended' && guard++ < 300) {
      const pr = s.prompt;
      if (pr.type === 'alloc') { autoAlloc(s); finishAlloc(s); continue; }
      if (pr.key === 'card') {
        const v = pr.options.map((o) => parseInt(o.sub.match(/\d+/)[0], 10));
        for (let k = 1; k < v.length; k++) assert.ok(v[k - 1] >= v[k], `${pr.title}: ${v}`);
      }
      answer(s, pr.key === 'next' ? 0 : pr.options.findIndex((o) => !o.disabled));
    }
  }
});

test('練球骰: 每顆 1~6 點, 分配後全部用掉', () => {
  const s = newGame(OPTS, 'dice');
  let guard = 0;
  while (s.prompt.type !== 'alloc' && guard++ < 50) answer(s, s.prompt.options.findIndex((o) => !o.disabled));
  const dice = s.prompt.dice.filter((d) => d.label === '骰');
  assert.ok(dice.length >= 1 && dice.length <= 9);
  for (const d of dice) assert.ok(d.v >= 1 && d.v <= 6);
  autoAlloc(s);
  assert.ok(s.prompt.dice.every((d) => d.used));
  finishAlloc(s);
  assert.notEqual(s.prompt?.type, 'alloc');
});
