// 遊戲主流程 (不碰 DOM, 可以用 Node 測試)
//
// 節奏和原作一樣: 一年 = 一回合. 每年依序:
//   年初   → 出賽定位 (二刀流/投/野) → 平日晚上主軸 → 裝備店
//   年中   → 4 張事件卡 (練球, 比賽, LINE 群, 生活) → 感情/家庭大事
//   練球   → 結算 52 次週六練球的出席 → 分配練球點數
//   賽季   → 20 場聯賽 + 7 場隊內賽
//   年末   → 尾牙抽獎, 隊內獎項, 年紀 +1 → 繼續或引退 (最多到 45 歲)
//
// 流程用 "步驟佇列" 實作: 每個步驟可能直接執行, 或丟出一個 prompt 等玩家回答.

import { rngOf, hashSeed, clamp } from '../core/rng.js';
import { TEAM, TEAMMATES, LEAGUE, MONEY, SCHEDULE, MAX_AGE } from '../data/team.js';
import { JOBS, ROLES, EVENINGS, POSITIONS } from '../data/jobs.js';
import { EVENTS } from '../data/events.js';
import { PARTNERS } from '../data/partners.js';
import { GEAR, GRADES, SHOWOFF_PRICE, makeItem, itemName } from '../data/gear.js';
import { createPlayer, addPoints, trainableKeys, abCost, ageDecline, AB_NAMES, AB_MAX, batOvr, fieldOvr, pitchOvr } from './player.js';
import { simulateGame, simulateOther, emptyStats, addStats, avg, era } from './match.js';
import { warLine } from './war.js';
import { seasonAwards, finalScore, careerTitles } from './awards.js';

export const SAVE_VERSION = 3;

// 紀錄分段 (畫面上一段一張卡片)
const STAGE_OF = {
  yearStart: '年初', role: '年初', evening: '年初', shop: '運動用品店',
  'card:practice': '週六練球', 'card:game': '週日比賽', 'card:line': 'LINE 群組', 'card:life': '生活',
  love: '感情與家庭', practice: '練球結算', alloc: '練球結算', season: '賽季', yearEnd: '年末',
};

export const jobOf = (p) => JOBS.find((j) => j.id === p.jobId) || JOBS[0];
export const posName = (id) => POSITIONS.find((x) => x.id === id)?.name || id;

// ============ 建立新遊戲 ============
export function newGame(opts, seed) {
  const s = {
    v: SAVE_VERSION,
    seed: String(seed),
    rng: hashSeed(String(seed)),
    year: 1,
    startYear: opts.startYear || new Date().getFullYear(),
    phase: 'play',
    p: createPlayer(opts),
    queue: [],
    prompt: null,
    y: null, // 今年的暫存資料
    career: { stats: emptyStats(), seasons: [], awards: [], champs: 0, practices: 0 },
    log: [],
    stage: '入隊',
  };
  log(s, 'h', `${s.startYear} 年, ${s.p.name} (${s.p.age} 歲, ${jobOf(s.p).name}) 加入了${TEAM.city}的${TEAM.name}!`);
  log(s, 'info', `繳了入隊費 ${MONEY.joinFee} 元. 每${TEAM.practiceDay}練球, 比賽都在${TEAM.gameDay}.`);
  if (s.p.partner) log(s, 'love', `💕 你和 ${s.p.partner.name} 正在交往中.`);
  s.p.budget -= MONEY.joinFee;
  startYear(s);
  run(s);
  return s;
}

function log(s, type, text) {
  s.log.push({ type, text, year: s.year, g: s.stage || '紀錄' });
}

function mateName(s, rng) {
  return rng.pick(TEAMMATES).name;
}

function fill(s, text, mate) {
  return String(text)
    .replaceAll('{me}', s.p.name)
    .replaceAll('{mate}', mate || '隊友')
    .replaceAll('{gf}', s.p.partner ? s.p.partner.name : '另一半')
    .replaceAll('{team}', TEAM.name);
}

// ============ 步驟引擎 ============
function run(s) {
  while (!s.prompt && s.queue.length && s.phase === 'play') {
    const step = s.queue.shift();
    s.stage = STAGE_OF[step] || s.stage;
    STEPS[step](s);
  }
}

function ask(s, key, title, text, options, data = null) {
  s.prompt = { type: 'choice', key, title, text, options, data };
}

// 玩家回答 prompt (idx = 選項編號)
export function answer(s, idx) {
  const pr = s.prompt;
  if (!pr) throw new Error('沒有待回答的問題');
  const opt = pr.options && pr.options[idx];
  if (pr.type === 'choice' && (!opt || opt.disabled)) throw new Error('無效的選項');
  s.prompt = null;
  HANDLERS[pr.key](s, idx, pr.data);
  run(s);
  return s;
}

// ============ 年初 ============
function startYear(s) {
  const carry = (s.y && s.y.next) || {};
  s.y = {
    missPractice: 0, homeBan: carry.missPractice || 0, missGame: 0, injuryWeeks: 0, cards: [], bought: [],
    attended: 0, practiceRate: 0, stats: null, record: null, finish: null, awards: [],
  };
  s.queue = ['yearStart', 'role', 'evening', 'shop', 'card:practice', 'card:game', 'card:line', 'card:life', 'love', 'practice', 'alloc', 'season', 'yearEnd'];
}

const STEPS = {
  yearStart(s) {
    const rng = rngOf(s);
    const p = s.p;
    // 預算: 每個人每月一樣
    p.budget += MONEY.monthlyBudget * 12 - MONEY.yearFee;
    log(s, 'info', `💰 今年的棒球預算入帳 (每月 ${MONEY.monthlyBudget.toLocaleString()} 元), 扣掉年費 ${MONEY.yearFee} 元, 目前可用 ${p.budget.toLocaleString()} 元.`);
    // 老化
    const lost = ageDecline(p, rng);
    const lt = Object.entries(lost).map(([k, v]) => `${AB_NAMES[k]} -${v}`).join(', ');
    if (lt) log(s, 'bad', `⏳ 歲月不饒人: ${lt}`);
    // 35 歲後不常健身 → 手臂或膝蓋問題
    if (p.age >= 35) {
      const gymRatio = p.gymYears / Math.max(1, p.age - 25);
      const has = (n) => p.injuries.some((x) => x.name === n);
      if (gymRatio < 0.35 && rng.chance(0.3)) {
        const name = !has('手臂舊傷') && (rng.chance(0.5) || has('膝蓋退化')) ? '手臂舊傷' : !has('膝蓋退化') ? '膝蓋退化' : null;
        if (name) {
          p.injuries.push({ name, chronic: true, year: s.year });
          if (name === '手臂舊傷') { p.ab.vel = clamp(p.ab.vel - 3, 20, 80); p.ab.arm = clamp(p.ab.arm - 3, 20, 80); }
          else { p.ab.spd = clamp(p.ab.spd - 3, 20, 80); p.ab.fld = clamp(p.ab.fld - 2, 20, 80); }
          log(s, 'bad', `🦵 平常太少健身, 身體開始抗議: 你得到了 "${name}" (每年會少練幾次球).`);
        }
      }
    }
    // 隊友感情會慢慢回到中間 (再好再壞, 一年後大家也忘得差不多)
    p.rapport = Math.round(p.rapport * 0.75 + 12.5);
    updateMood(s);
  },

  role(s) {
    ask(s, 'role', '今年的出賽定位', '要當二刀流, 還是專心一邊?', ROLES.map((r) => ({ label: r.name, sub: r.desc })));
  },

  evening(s) {
    ask(s, 'evening', '平日晚上要做什麼?', '下班後的時間, 今年主要拿來...', EVENINGS.map((e) => ({ label: e.name, sub: e.desc })));
  },

  shop(s) {
    const rng = rngOf(s);
    // 架上保證至少有一個高階以上的手套和一支高階以上的球棒
    s.y.stock = [makeItem('glove', rng, HIGH_END(rng)), makeItem('glove', rng), makeItem('bat', rng, HIGH_END(rng)), makeItem('bat', rng)];
    showShop(s);
  },

  'card:practice': (s) => drawCard(s, 'practice'),
  'card:game': (s) => drawCard(s, 'game'),
  'card:line': (s) => drawCard(s, 'line'),
  'card:life': (s) => drawCard(s, 'life'),

  love(s) {
    const rng = rngOf(s);
    const p = s.p;
    const pt = p.partner;
    if (!pt && p.age < 40 && rng.chance(0.4)) {
      const pool = PARTNERS.filter((n) => !p.exes.includes(n));
      if (!pool.length) return;
      const name = rng.pick(pool);
      ask(s, 'meet', '💘 命運的相遇', `朋友的聚會上, 你認識了 ${name}. 你們聊得很投機.`, [
        { label: '鼓起勇氣約她出去', sub: '成功率看你的心情' },
        { label: '算了, 專心打球', sub: '' },
      ], { name });
      return;
    }
    if (pt && !pt.married && p.age >= 28 && p.age <= 32 && pt.aff >= 45 && rng.chance(0.65)) {
      ask(s, 'propose', '💍 要求婚嗎?', `你和 ${pt.name} 在一起一段時間了. 口袋裡的戒指盒已經放了好幾週.`, [
        { label: '求婚!', sub: `成功率約 ${Math.round(Math.min(95, pt.aff + 10))}%` },
        { label: '再等等', sub: '30 歲之後的窗口會越來越小' },
      ]);
      return;
    }
    if (pt && pt.married && p.age < 35 && rng.chance(0.4)) {
      ask(s, 'baby', '👶 家庭計畫', `${pt.name} 問你: "我們要不要再多一個家人?"`, [
        { label: '好啊, 來生!', sub: '寶寶 1 歲前會大幅減少練球與比賽時間' },
        { label: '再等等', sub: '' },
      ]);
    }
  },

  practice(s) {
    const rng = rngOf(s);
    const p = s.p, y = s.y, job = jobOf(p);
    const items = [];
    const rain = rng.ri(3, 7);
    items.push(['下雨取消', rain]);
    const otFactor = (1 + (50 - p.career) / 100) * (p.evening === 'ot' ? 0.6 : 1);
    const ot = rng.poisson(job.satOT * otFactor);
    if (ot) items.push(['加班', ot]);
    if (p.partner) {
      const need = p.partner.married ? 3 + (60 - p.partner.aff) / 10 : 6 + (60 - p.partner.aff) / 8;
      const dates = Math.max(0, Math.round(clamp(need, 1, 14) * (p.evening === 'love' ? 0.4 : 1)));
      if (dates) items.push([p.partner.married ? '陪老婆' : '約會', dates]);
    }
    let kid = 0;
    for (const by of p.kids) {
      const age = s.year - by;
      kid += age < 1 ? 14 : age <= 3 ? 4 : age <= 6 ? 2 : 0;
    }
    if (kid) items.push(['顧小孩', kid]);
    const chronic = p.injuries.filter((x) => x.chronic).length * 4;
    if (chronic) items.push(['舊傷復健', chronic]);
    if (y.injuryWeeks) items.push(['受傷', y.injuryWeeks]);
    if (y.missPractice) items.push(['事件', y.missPractice]);
    if (y.homeBan) items.push(['冷戰禁足', y.homeBan]);
    const missed = items.reduce((a, [, n]) => a + n, 0);
    const attended = clamp(SCHEDULE.practices - missed, 0, SCHEDULE.practices);
    y.attended = attended;
    y.practiceRate = attended / SCHEDULE.practices;
    // 練太多球 → 家庭失和; 常在家 → 感情變好
    if (p.partner) {
      const young = p.kids.some((b) => s.year - b <= 6);
      const tol = p.partner.married ? (young ? 26 : 34) : 40;
      const over = attended - tol;
      if (over > 0) {
        const d = Math.round(over * (young ? 0.8 : 0.5));
        p.partner.aff = clamp(p.partner.aff - d, 0, 100);
        log(s, 'love', `😤 一年練了 ${attended} 個週六, ${p.partner.name}: "你乾脆搬去球場住." (感情 -${d})`);
      } else if (over <= -12) {
        p.partner.aff = clamp(p.partner.aff + 4, 0, 100);
        log(s, 'love', `🏠 今年週末常在家, ${p.partner.name} 很開心. (感情 +4)`);
      }
    }
    s.career.practices += attended;
    // 有沒有常來練球, 隊友都看在眼裡
    if (attended >= 36) p.rapport = clamp(p.rapport + 4, 0, 100);
    else if (attended < 20) p.rapport = clamp(p.rapport - 4, 0, 100);

    // 🎲 練球骰 (原作的骰子機制): 基本 3~6 顆 (35% / 40% / 20% / 5%), 再依練球出席增減
    const r = rng.R();
    let n = r < 0.35 ? 3 : r < 0.75 ? 4 : r < 0.95 ? 5 : 6;
    const rate = y.practiceRate;
    const mods = [];
    if (rate >= 0.75) { n += 1; mods.push('練球認真 +1'); }
    else if (rate < 0.2) { n -= 2; mods.push('幾乎沒來練 -2'); }
    else if (rate < 0.4) { n -= 1; mods.push('練太少 -1'); }
    if (p.evening === 'cage') { n += 1; mods.push('打擊場 +1'); }
    if (p.role !== 'TW') { n += 1; mods.push('專心一邊 +1'); }
    n = Math.max(1, n);
    const dice = [];
    let newSix = 0;
    for (let i = 0; i < n; i++) {
      const v = p.genius ? rng.ri(4, 6) : rng.ri(1, 6);
      dice.push({ v, label: '骰' });
      if (v === 6 && !p.genius && p.age < 28) { p.sixes++; newSix++; }
    }
    if (p.pts > 0) { dice.push({ v: p.pts, label: '加練' }); p.pts = 0; }
    y.dice = dice;
    if (p.evening === 'gym') {
      p.gymYears++;
      p.ab.sta = clamp(p.ab.sta + 1, 20, AB_MAX);
      p.ab.pow = clamp(p.ab.pow + 1, 20, AB_MAX);
    }
    log(s, 'practice', `🧢 今年週六練球出席 ${attended}/${SCHEDULE.practices} 次 (缺席: ${items.map(([nm, c]) => `${nm} ${c}`).join(', ')}).`);
    const faces = dice.filter((d) => d.label === '骰').map((d) => DIE_FACE[d.v]).join(' ');
    const bonus = dice.find((d) => d.label === '加練');
    log(s, 'dice', `🎲 練球骰 ${n} 顆${mods.length ? ` (${mods.join(', ')})` : ''}: ${faces}${bonus ? ` + 事件加練 ${bonus.v} 點` : ''}${newSix ? ` · 28 歲前的 6 累計 ${p.sixes}/5` : ''}`);
    if (!p.genius && p.sixes >= 5 && p.age < 28) {
      p.genius = true;
      log(s, 'good', '🌟 隱藏素質解鎖: 天才! 28 歲前五度擲出 6, 從此每顆練球骰至少 4 點.');
    }
    if (p.evening === 'gym') log(s, 'info', '🏋️ 健身成果: 體力 +1, 力量 +1');
  },

  alloc(s) {
    const dice = (s.y.dice || []).map((d) => ({ ...d, used: null }));
    if (!dice.length) return;
    s.prompt = { type: 'alloc', key: 'alloc', title: '分配練球骰', keys: trainableKeys(s.p.role), dice };
  },

  season(s) { playSeason(s); },

  yearEnd(s) { endYear(s); },
};

// ============ 各種回答 ============
const HANDLERS = {
  role(s, i) {
    s.p.role = ROLES[i].id;
    log(s, 'act', `🎯 今年定位: ${ROLES[i].name}`);
  },
  evening(s, i) {
    const p = s.p;
    p.evening = EVENINGS[i].id;
    log(s, 'act', `🌙 平日晚上: ${EVENINGS[i].name}`);
    // 每個選擇都有得有失
    const fx = { ...EVENINGS[i].fx };
    if (p.evening !== 'ot') fx.career = (fx.career || 0) - Math.round(4 * jobOf(p).pressure);
    const txt = applyFx(s, fx);
    if (txt) log(s, 'info', `└ ${txt}`);
  },
  shop(s, i) {
    const y = s.y, p = s.p;
    if (i >= y.stock.length) return; // 離開
    const it = y.stock.splice(i, 1)[0];
    p.budget -= it.price;
    p.gear.push({ ...it, year: s.startYear + s.year - 1, from: 'buy' });
    y.bought.push(it);
    if (p.promises || p.promisesOld) {
      log(s, 'good', `✅ 你真的買了! 群組裡之前喊的 "買" 兌現了.`);
      p.promises = 0; p.promisesOld = 0;
    }
    const moodUp = 4 + it.grade * 3;
    p.mood = clamp(p.mood + moodUp, 0, 100);
    log(s, 'gear', `🛍️ 買了 ${itemName(it)} (${GEAR[it.type].name}, ${GRADES[it.grade]}, ${it.price.toLocaleString()} 元). 心情 +${moodUp}`);
    if (p.partner) {
      // 另一半看到帳單...
      const n = y.bought.length;
      const hurt = Math.round((1 + it.grade + (n - 1) * 2) * (p.partner.married ? 1.3 : 1));
      p.partner.aff = clamp(p.partner.aff - hurt, 0, 100);
      log(s, 'love', `🧾 ${p.partner.name} 看到包裹: "${n > 1 ? '今年第 ' + n + ' 個了吧?' : '又買?'}" (感情 -${hurt})`);
    }
    if (it.price >= SHOWOFF_PRICE) {
      ask(s, 'showoff', '📱 要貼到 LINE 群嗎?', `新的 ${itemName(it)} 到手了, 要不要拍照貼到群組?`, [
        { label: '貼! 順便嗆大家: 不買就是說說哥', sub: '隊友會很羨慕 (或很不爽)' },
        { label: '低調, 練球時再秀', sub: '' },
      ], { it });
      return;
    }
    showShop(s);
  },
  showoff(s, i, data) {
    const rng = rngOf(s);
    const p = s.p;
    if (i === 0) {
      const mate = mateName(s, rng);
      if (p.shuoshuo) {
        p.rapport = clamp(p.rapport - 3, 0, 100);
        log(s, 'line', `📱 你貼了新裝備, ${mate} 回: "說說哥終於買了喔?" 大家還是不太理你.`);
      } else if (rng.chance(0.7)) {
        p.rapport = clamp(p.rapport + 5, 0, 100);
        p.mood = clamp(p.mood + 5, 0, 100);
        log(s, 'line', `📱 群組炸鍋! ${mate}: "也太帥了吧!!" 一排羨慕的貼圖.`);
      } else {
        p.rapport = clamp(p.rapport - 4, 0, 100);
        log(s, 'line', `📱 ${mate} 回: "又在炫富." 群組安靜了五分鐘.`);
      }
    }
    showShop(s);
  },
  card(s, i, data) {
    const rng = rngOf(s);
    const ev = EVENTS.find((e) => e.id === data.id);
    const c = ev.choices[data.order ? data.order[i] : i];
    const ok = rng.R() < oddsOf(s, c);
    const res = ok || !c.bad ? c.good : c.bad;
    const fx = applyFx(s, res.fx || {});
    const tag = ok ? '✅ ' : '❌ ';
    log(s, 'event', `${tag}${fill(s, c.label, data.mate)}: ${fill(s, res.msg, data.mate)}${fx ? ` (${fx})` : ''}`);
  },
  meet(s, i, data) {
    const rng = rngOf(s);
    const p = s.p;
    if (i === 1) { log(s, 'love', `你決定專心打球. ${data.name} 後來好像也沒再出現了.`); return; }
    if (rng.chance(0.35 + p.mood / 200)) {
      p.partner = { name: data.name, aff: 55, married: false, since: s.year };
      log(s, 'love', `💕 成功了! 你和 ${data.name} 開始交往.`);
      p.mood = clamp(p.mood + 10, 0, 100);
    } else {
      p.exes.push(data.name);
      log(s, 'love', `💔 ${data.name} 說: "你人很好, 但是..."`);
      p.mood = clamp(p.mood - 6, 0, 100);
    }
  },
  propose(s, i) {
    const rng = rngOf(s);
    const p = s.p, pt = p.partner;
    if (i === 1) { log(s, 'love', '戒指盒又被收回抽屜深處.'); return; }
    if (rng.chance(Math.min(0.95, (pt.aff + 10) / 100))) {
      pt.married = true; pt.marriedYear = s.year; pt.aff = clamp(pt.aff + 15, 0, 100);
      p.mood = clamp(p.mood + 15, 0, 100);
      p.rapport = clamp(p.rapport + 5, 0, 100);
      log(s, 'love', `💍 ${pt.name} 答應了! 婚禮上全隊穿球衣來當伴郎團. (婚後要分擔家事喔)`);
    } else {
      pt.aff = clamp(pt.aff - 10, 0, 100);
      log(s, 'love', `😢 ${pt.name} 說: "我們再想想好嗎?"`);
    }
  },
  baby(s, i) {
    const p = s.p;
    if (i === 1) { log(s, 'love', '你們決定再等等.'); return; }
    p.kids.push(s.year);
    p.mood = clamp(p.mood + 12, 0, 100);
    log(s, 'love', `👶 寶寶出生了! 這是你的第 ${p.kids.length} 個孩子. 隊友送了一套迷你球衣.`);
  },
  alloc() { /* 點數已經在 allocPoint 分配完 */ },
  next(s, i) {
    if (i === 1) return retire(s, '自己宣布引退');
    s.year++;
    startYear(s);
  },
};

// 高階以上 = 價格落在區間的 40% 以上
const HIGH_END = (rng) => 0.4 + 0.6 * Math.pow(rng.R(), 1.4);

function showShop(s) {
  const y = s.y, p = s.p;
  const opts = y.stock.map((it) => ({
    label: `${itemName(it)} — ${it.price.toLocaleString()} 元`,
    sub: `${GEAR[it.type].name} · ${GRADES[it.grade]}`,
    disabled: it.price > p.budget,
  }));
  opts.push({ label: '離開裝備店', sub: `剩餘預算 ${p.budget.toLocaleString()} 元` });
  ask(s, 'shop', '🧤 運動用品店', `預算 ${p.budget.toLocaleString()} 元. 今天架上有:${p.promisesOld ? ` (你去年在群組喊過 ${p.promisesOld} 次 "買", 今年沒買就算數)` : ''}`, opts);
}

function drawCard(s, cat) {
  const rng = rngOf(s);
  const used = s.y.cards;
  const pool = EVENTS.filter((e) => e.cat === cat && !used.includes(e.id) && (!e.when || e.when(s)));
  if (!pool.length) return;
  const ev = rng.weighted(pool);
  used.push(ev.id);
  const mate = mateName(s, rng);
  // 成功率高的選項排在上面
  const order = ev.choices.map((c, i) => i).sort((a, b) => oddsOf(s, ev.choices[b]) - oddsOf(s, ev.choices[a]));
  const pct = (c) => `成功率 ${Math.round(oddsOf(s, c) * 100)}%`;
  const catName = { practice: '練球', game: '比賽', line: 'LINE 群', life: '生活' }[cat];
  ask(s, 'card', `事件｜${catName}｜${ev.title}`, fill(s, ev.text, mate),
    order.map((i) => ({ label: fill(s, ev.choices[i].label, mate), sub: pct(ev.choices[i]) })), { id: ev.id, mate, order });
}

// 事件成功率: 沒有一定成功的事, 也沒有完全不可能的事
export const ODDS_MIN = 0.05, ODDS_MAX = 0.85;
export function oddsOf(s, c) {
  const raw = c.odds === undefined ? 0.75 : typeof c.odds === 'function' ? c.odds(s) : c.odds;
  return clamp(raw, ODDS_MIN, ODDS_MAX);
}

const FX_NAMES = { mood: '心情', career: '事業', aff: '感情', rapport: '隊友感情', pts: '練球點數' };
function applyFx(s, fx) {
  const p = s.p, parts = [];
  for (const k of Object.keys(FX_NAMES)) {
    if (!fx[k]) continue;
    if (k === 'aff') { if (!p.partner) continue; p.partner.aff = clamp(p.partner.aff + fx.aff, 0, 100); }
    else if (k === 'pts') p.pts += fx.pts;
    else p[k] = clamp(p[k] + fx[k], 0, 100);
    parts.push(`${FX_NAMES[k]} ${fx[k] > 0 ? '+' : ''}${fx[k]}`);
  }
  if (fx.ab) for (const [k, v] of Object.entries(fx.ab)) {
    p.ab[k] = clamp(p.ab[k] + v, 20, AB_MAX);
    parts.push(`${AB_NAMES[k]} ${v > 0 ? '+' : ''}${v}`);
  }
  if (fx.missPractice) { s.y.missPractice += fx.missPractice; parts.push(`少練 ${fx.missPractice} 次`); }
  if (fx.missGame) { s.y.missGame += fx.missGame; parts.push(`缺賽 ${fx.missGame} 場`); }
  if (fx.injury) {
    s.y.injuryWeeks += fx.injury.weeks;
    p.injuries.push({ name: fx.injury.name, chronic: !!fx.injury.chronic, year: s.year });
    parts.push(`${fx.injury.name}, 休 ${fx.injury.weeks} 週`);
  }
  if (fx.promise) { p.promises += fx.promise; }
  if (fx.vibe) { p.vibe = (p.vibe || 0) + fx.vibe; parts.push(`氣氛隊友指數 +${fx.vibe}`); }
  return parts.join(', ');
}

function updateMood(s) {
  const p = s.p;
  let target = 50 + (p.career - 50) * 0.3;
  if (p.partner) target += (p.partner.aff - 50) * 0.6 + (p.partner.married ? 3 : 0);
  if (p.divorced) target -= 6;
  target += Math.min(3, p.kids.length) * 2;
  target -= p.injuries.filter((x) => x.chronic).length * 4;
  if (p.shuoshuo) target -= 5;
  p.mood = clamp(Math.round(p.mood * 0.5 + target * 0.5), 0, 100);
}

// ============ 分配練球骰 (alloc prompt 期間由 UI 呼叫) ============
// 和原作一樣: 一顆骰的點數整顆加到一項能力上
export function allocDie(s, di, k) {
  const pr = s.prompt;
  if (!pr || pr.type !== 'alloc' || !pr.keys.includes(k)) return false;
  const d = pr.dice[di];
  if (!d || d.used) return false;
  const up = addPoints(s.p, k, d.v);
  d.used = k;
  log(s, 'act', `🎲 ${d.label === '骰' ? DIE_FACE[d.v] : `加練 ${d.v} 點`} → ${AB_NAMES[k]}${up ? ` +${up} (${s.p.ab[k]})` : ' (累積進度)'}`);
  return true;
}
// 自動分配 (給 "幫我分配" 按鈕與測試用): 每顆骰加在目前最低的能力上
export function autoAlloc(s) {
  const pr = s.prompt;
  if (!pr || pr.type !== 'alloc') return;
  pr.dice.forEach((d, i) => {
    if (d.used) return;
    const cand = pr.keys.filter((k) => s.p.ab[k] < AB_MAX).sort((a, b) => s.p.ab[a] - s.p.ab[b]);
    if (cand.length) allocDie(s, i, cand[0]);
  });
}
export function finishAlloc(s) {
  if (!s.prompt || s.prompt.type !== 'alloc') return s;
  autoAlloc(s); // 沒分配的骰子自動分配
  s.prompt = null;
  run(s);
  return s;
}
export const DIE_FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

// ============ 賽季 ============
function playSeason(s) {
  const rng = rngOf(s);
  const p = s.p, y = s.y, job = jobOf(p);
  const st = emptyStats();
  // 先決定哪些週日不能來
  const otFactor = (1 + (50 - p.career) / 100) * (p.evening === 'ot' ? 0.6 : 1);
  let miss = rng.poisson(job.sunOT * otFactor) + y.missGame + Math.round(y.injuryWeeks * 0.6);
  for (const by of p.kids) if (s.year - by < 1) miss += 5;
  miss += p.injuries.filter((x) => x.chronic).length;
  const total = SCHEDULE.leagueGames + SCHEDULE.intraGames;
  const missSet = new Set();
  while (missSet.size < Math.min(total, miss)) missSet.add(rng.ri(0, total - 1));

  // 賽程: 聯賽對每隊 4 場 + 隊內賽穿插
  const opps = LEAGUE.opponents.map((o) => ({ ...o, rating: clamp(o.rating + rng.ri(-3, 3), 25, 75) }));
  const games = [];
  for (let r = 0; r < SCHEDULE.leagueGames; r++) games.push({ opp: r % opps.length, intra: false });
  for (let i = 0; i < SCHEDULE.intraGames; i++) games.splice(rng.ri(0, games.length), 0, { intra: true });

  const table = {};
  for (const n of [TEAM.name, ...opps.map((o) => o.name)]) table[n] = { w: 0, l: 0, t: 0 };
  const bfOvr = batOvr(p) * 0.75 + fieldOvr(p) * 0.25;
  const batStart = clamp(0.25 + (bfOvr - 42) / 20 + y.practiceRate * 0.25 + (p.rapport - 50) / 300, 0.08, 0.97);
  const pitStart = clamp(0.08 + (pitchOvr(p) - 42) / 30 + y.practiceRate * 0.12, 0.03, 0.5);
  let hurt = 0, highlights = [], gi = 0;
  for (const g of games) {
    const idx = gi++;
    const opp = g.intra ? { name: '隊內紅白對抗', rating: TEAM.rating } : opps[g.opp];
    let bat = null, pitch = null;
    const absent = missSet.has(idx) || hurt > 0;
    if (hurt > 0) hurt--;
    if (!absent) {
      if (p.role !== 'P') bat = g.intra || rng.chance(batStart) ? 'start' : rng.chance(0.5) ? 'pinch' : null;
      if (p.role !== 'F') pitch = rng.chance(g.intra ? 0.5 : pitStart) ? 'start' : rng.chance(0.35) ? 'relief' : null;
      if (p.role === 'P' && pitch === 'start' && rng.chance(0.3)) bat = 'start'; // 投手也上場打擊
    }
    const pos = rng.chance(0.7) || p.pos2 === p.pos1 ? p.pos1 : p.pos2;
    const m = simulateGame(p, { oppRating: opp.rating, teamRating: TEAM.rating, bat, pitch, pos }, rng);
    addStats(st, m.stats);
    if (m.stats.hr && highlights.length < 3) highlights.push(`vs ${opp.name} 敲出全壘打`);
    if (m.stats.w && m.stats.outs >= 18 && highlights.length < 3) highlights.push(`vs ${opp.name} 主投 ${Math.floor(m.stats.outs / 3)} 局拿下勝投`);
    // 比賽中受傷
    if ((bat || pitch) && rng.chance(0.006 + Math.max(0, p.age - 30) * 0.0015)) {
      const inj = rng.pick(['大腿拉傷', '腳踝扭傷', '手指挫傷', '腰閃到']);
      hurt = rng.ri(2, 5);
      p.injuries.push({ name: inj, chronic: false, year: s.year });
      log(s, 'bad', `🤕 比賽中${inj}, 休息 ${hurt} 場.`);
    }
    if (!g.intra) {
      const me = table[TEAM.name], o = table[opp.name];
      if (m.result === 'W') { me.w++; o.l++; } else if (m.result === 'L') { me.l++; o.w++; } else { me.t++; o.t++; }
      // 其他隊伍之間的比賽
      const others = opps.filter((x) => x.name !== opp.name);
      for (let i = 0; i + 1 < others.length; i += 2) {
        const r = simulateOther(others[i].rating, others[i + 1].rating, rng);
        const A = table[others[i].name], B = table[others[i + 1].name];
        if (r === 'A') { A.w++; B.l++; } else if (r === 'B') { A.l++; B.w++; } else { A.t++; B.t++; }
      }
    }
  }
  const rank = standings(table);
  const pos = rank.findIndex((t) => t.name === TEAM.name) + 1;
  const me = table[TEAM.name];
  y.stats = st;
  y.table = table;
  s.lastTable = table;
  y.record = `${me.w}-${me.l}-${me.t}`;
  y.finish = pos === 1 ? '冠軍' : `第 ${pos} 名`;
  y.war = warLine(st);
  // 表現 (給精神喊話等事件用): 0 ~ 1
  const perf = (st.pa ? clamp((avg(st) - 0.18) / 0.25, 0, 1) : 0.3) * (p.role === 'P' ? 0 : 1)
    + (st.outs ? clamp((7 - era(st)) / 6, 0, 1) : 0.3) * (p.role === 'F' ? 0 : 1);
  p.form = clamp(perf / (p.role === 'TW' ? 2 : 1), 0, 1);
  addStats(s.career.stats, st);

  log(s, 'h', `⚾ ${LEAGUE.name}: ${TEAM.name} ${me.w} 勝 ${me.l} 敗 ${me.t} 和, ${y.finish}${pos === 1 ? '! 🏆' : ''}`);
  const parts = [];
  if (st.pa) parts.push(`打擊 ${st.g} 場 ${st.pa} 打席, 打擊率 ${avg(st).toFixed(3).replace(/^0/, '')}, ${st.hr} 轟 ${st.rbi} 打點 ${st.sb} 盜`);
  if (st.outs) parts.push(`投球 ${st.pg} 場 ${Math.floor(st.outs / 3)} 局, ${st.w} 勝 ${st.l} 敗 ${st.sv} 救援, 防禦率 ${era(st).toFixed(2)}`);
  if (!parts.length) parts.push('今年幾乎沒有上場機會...');
  log(s, 'me', `📊 ${parts.join(' | ')}`);
  log(s, 'me', `📈 WAR: 投手 ${y.war.pit.toFixed(1)} / 野手 ${y.war.bat.toFixed(1)} / 平均 ${y.war.avg.toFixed(1)}`);
  if (missSet.size) log(s, 'info', `今年缺席了 ${missSet.size} 場比賽.`);
  for (const h of highlights) log(s, 'good', `✨ ${h}`);
  const mate = rng.pick(TEAMMATES);
  log(s, 'meme', `😂 本季花絮: ${mate.name}${mate.tag}.`);
  if (pos === 1) s.career.champs++;
}

export function standings(table) {
  return Object.entries(table)
    .map(([name, r]) => ({ name, ...r, pct: r.w + r.l + r.t ? (r.w + r.t / 2) / (r.w + r.l + r.t) : 0 }))
    .sort((a, b) => b.pct - a.pct || b.w - a.w || (a.name === TEAM.name ? -1 : 1));
}

// ============ 年末 ============
function endYear(s) {
  const rng = rngOf(s);
  const p = s.p, y = s.y;
  // 尾牙抽獎
  const r = rng.R();
  if (r < 0.25) {
    const type = rng.chance(0.5) ? 'glove' : 'bat';
    const it = makeItem(type, rng, rng.R());
    p.gear.push({ ...it, year: s.startYear + s.year - 1, from: 'lottery' });
    p.mood = clamp(p.mood + 8, 0, 100);
    log(s, 'gear', `🧧 尾牙抽獎抽中 ${itemName(it)} (${GEAR[type].name}, ${GRADES[it.grade]})! 全隊羨慕.`);
  } else if (r < 0.6) {
    log(s, 'info', '🧧 尾牙抽到一台吹風機. 聊勝於無.');
    p.mood = clamp(p.mood + 2, 0, 100);
  } else log(s, 'info', '🧧 尾牙什麼都沒抽到, 只吃了一桌菜.');

  // 說說哥結算
  // 說說哥結算: 去年喊的 "買", 今年逛裝備店還是沒買, 就算數
  const unpaid = p.promisesOld || 0;
  p.promisesOld = p.promises;
  p.promises = 0;
  if (p.promisesOld) log(s, 'line', `📱 今年在群組喊了 ${p.promisesOld} 次 "買", 明年逛裝備店記得兌現.`);
  if (unpaid > 0) {
    p.shuoCount += unpaid;
    log(s, 'bad', `📱 去年在群組喊了 ${unpaid} 次 "買", 到現在都沒買. (累計 ${p.shuoCount} 次)`);
    if (p.shuoCount > 5 && !p.shuoshuo) {
      p.shuoshuo = true;
      p.rapport = clamp(p.rapport - 25, 0, 100);
      log(s, 'bad', '🗣️ 你被全隊認證為 "說說哥", 遭到隊友唾棄! (隊友感情 -25)');
    }
  }

  // 感情變化
  const pt = p.partner;
  if (pt) {
    pt.aff = clamp(pt.aff - (pt.married ? 3 : 4), 0, 100);
    if (pt.married && pt.aff < 20) {
      pt.cold = (pt.cold || 0) + 1;
      if (pt.cold >= 2 && pt.aff < 10) {
        log(s, 'bad', `💔 冷戰第 ${pt.cold} 年, ${pt.name} 遞出了離婚協議書. ${p.kids.length ? '小孩跟著媽媽, 你只有週末能見到他們.' : ''}`);
        p.exes.push(pt.name);
        p.divorced = (p.divorced || 0) + 1;
        p.partner = null;
        p.mood = clamp(p.mood - 25, 0, 100);
        p.rapport = clamp(p.rapport - 5, 0, 100);
      } else {
        p.mood = clamp(p.mood - 12, 0, 100);
        s.y.next = { missPractice: 6 };
        log(s, 'bad', `🥶 你和 ${pt.name} 陷入冷戰, 家裡的空氣比冬天的球場還冷. 明年週末要乖乖在家. (心情 -12)`);
      }
    } else if (pt.married) {
      pt.cold = 0;
      if (pt.aff >= 75) { p.mood = clamp(p.mood + 6, 0, 100); log(s, 'love', `🥰 ${pt.name} 今年很支持你打球, 還幫你洗球衣. (心情 +6)`); }
    } else if (pt.aff < 15) {
      log(s, 'love', `💔 ${pt.name} 說: "你愛棒球比愛我還多." 你們分手了.`);
      p.exes.push(pt.name);
      p.partner = null;
      p.mood = clamp(p.mood - 12, 0, 100);
    }
  }

  // 獎項
  const awards = seasonAwards(s, rng);
  y.awards = awards;
  for (const a of awards) log(s, 'good', `🏅 ${a}`);
  s.career.awards.push(...awards.map((a) => `${s.startYear + s.year - 1} ${a}`));
  s.career.seasons.push({
    year: s.startYear + s.year - 1, age: p.age, role: p.role, stats: y.stats, war: y.war,
    attended: y.attended, record: y.record, finish: y.finish, awards,
  });

  if (p.age >= MAX_AGE) return retire(s, `打到 ${MAX_AGE} 歲, 掛上手套的時候到了`);
  p.age++;
  ask(s, 'next', `${s.startYear + s.year - 1} 年結束`, `明年你就 ${p.age} 歲了. 繼續打嗎?`, [
    { label: '繼續打! ⚾', sub: '' },
    { label: '宣布引退', sub: '結算這段棒球人生' },
  ]);
}

export function retire(s, reason = '自己宣布引退') {
  s.phase = 'ended';
  s.prompt = null;
  s.queue = [];
  s.retireReason = reason;
  s.final = finalScore(s);
  s.titles = careerTitles(s);
  s.stage = '引退';
  log(s, 'h', `👋 ${s.p.name} 引退了 (${reason}).`);
  return s;
}

// ============ 分享文字 ============
export function shareText(s, url = '') {
  const c = s.career, st = c.stats, f = s.final;
  const w = warLine(st);
  const lines = [
    `⚾ ${s.p.name} 的${TEAM.name}棒球人生 (${s.career.seasons.length} 季)`,
    `🏆 人生總分 ${f.total} 分`,
    `打擊 ${avg(st).toFixed(3).replace(/^0/, '')}, ${st.h} 安 ${st.hr} 轟 ${st.rbi} 打點 | 投球 ${Math.floor(st.outs / 3)} 局 ${st.w} 勝 防禦率 ${era(st).toFixed(2)}`,
    `WAR: 投手 ${w.pit.toFixed(1)} / 野手 ${w.bat.toFixed(1)} / 平均 ${w.avg.toFixed(1)}`,
    `🧤 手套 ${f.gloves} 個 (最高 ${f.bestGlove}) | 🏏 球棒 ${f.bats} 支 (最高 ${f.bestBat})`,
    `💍 ${f.family}`,
    `🩹 ${f.injuryText}`,
  ];
  if (s.titles?.length) lines.push(`稱號: ${s.titles.join(' / ')}`);
  lines.push(`種子碼: ${s.seed}`);
  if (url) lines.push(url);
  return lines.join('\n');
}
