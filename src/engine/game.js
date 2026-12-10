// 遊戲主流程 (不碰 DOM, 可以用 Node 測試)
//
// 節奏: 一年 = 一回合, 一年分成四季 (每季 3 個月, 13 個週六 + 13 個週日). 每年依序:
//   年初   → 預算入帳, 老化 → 出賽定位 (二刀流/投/野)
//   每一季 → (第 1, 3 季: 運動用品店 + 選平日晚上, 維持半年) → 2 張事件卡 (週末 1 張, 平日 1 張)
//            → 感情 (認識跑友, 交往, 出軌...) → 練球結算 + 擲練球骰 (第 2, 4 季分配) → 這一季的比賽
//   第 2 季 → 求婚, 生小孩
//   年末   → 賽季結算, 尾牙抽獎, 隊內獎項, 年紀 +1 → 繼續或引退 (最多到 45 歲)
//
// 感情與隊友感情有門檻 (見 THRESH): 低於第一個門檻, 每季會隨機影響練球或比賽;
// 感情低於第二個門檻, 整季被禁足 (不能練球比賽, 平日晚上強制約會做家事).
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

// 紀錄分段 (畫面上一段一張卡片). 季內的步驟用 "第 N 季" 當標題.
const STAGE_OF = { yearStart: '年初', role: '年初', shop: '運動用品店', seasonEnd: '賽季', yearEnd: '年末' };
export const QUARTERS = 4;
export const QNAME = ['', '第 1 季 (1~3 月)', '第 2 季 (4~6 月)', '第 3 季 (7~9 月)', '第 4 季 (10~12 月)'];
const Q_PRACTICES = SCHEDULE.practices / QUARTERS; // 13
const Q_INTRA = [0, 2, 2, 2, 1];                     // 每季的隊內賽場數 (合計 7)

// 門檻: 感情比較重要, 有兩個門檻; 隊友感情一個
export const THRESH = { aff1: 40, aff2: 20, rap1: 30 };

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
    s.stage = STAGE_OF[step] || (s.y && s.y.q ? QNAME[s.y.q] : s.stage);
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
  s.y = {
    q: 0, cards: [], bought: [], dice: [], evening: null, attended: 0, practiceRate: 0, stats: emptyStats(), table: null, opps: null,
    record: null, finish: null, awards: [], missedGames: 0, hurt: 0, highlights: [],
    missPractice: 0, missGame: 0, injuryWeeks: 0,
  };
  const qs = [];
  for (let q = 1; q <= QUARTERS; q++) {
    qs.push('qStart');
    if (q === 1 || q === 3) qs.push('shop');
    // 每季 2 張事件卡: 一張週末 (練球或比賽), 一張平日 (LINE 群或生活)
    qs.push('evening', 'card:weekend', 'card:weekday', 'love', 'practice');
    if (q === 2 || q === 4) qs.push('alloc'); // 練球骰半年分配一次
    qs.push('games');
  }
  s.queue = ['yearStart', 'role', ...qs, 'seasonEnd', 'yearEnd'];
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
    updateMood(s);
  },

  role(s) {
    ask(s, 'role', '今年的出賽定位', '要當二刀流, 還是專心一邊? (整年適用)', ROLES.map((r) => ({ label: r.name, sub: r.desc })));
  },

  // 每季開始: 重設這季的狀態, 檢查感情與隊友感情的門檻
  qStart(s) {
    const rng = rngOf(s);
    const p = s.p, y = s.y;
    y.q++;
    s.stage = QNAME[y.q];
    y.missPractice = 0; y.missGame = 0;
    y.injuryWeeks = y.injuryCarry || 0; y.injuryCarry = 0;
    y.grounded = false; y.pen = {};
    // 隊友感情會慢慢回到中間 (再好再壞, 過一季大家也忘得差不多)
    p.rapport = Math.round(p.rapport * 0.8 + 10);
    const pt = p.partner;
    if (pt && pt.aff < THRESH.aff2) {
      y.grounded = true;
      p.evening = 'love';
      const chores = rng.pick(['洗碗', '掃地', '拖地', '洗衣服', '晾衣服', '刷馬桶', '洗廁所', '倒垃圾']);
      log(s, 'bad', `🚫 感情跌破 ${THRESH.aff2}: ${pt.name} 下了禁足令! 這一季不能練球也不能比賽, 平日晚上要陪她約會, 還要${chores}.`);
      const fx = applyFx(s, { aff: 12, mood: -6, rapport: -4 });
      log(s, 'info', `└ ${fx}`);
      return;
    }
    if (pt && pt.aff < THRESH.aff1 && rng.chance(0.6)) {
      if (rng.chance(0.5)) { y.pen.practice = true; log(s, 'bad', `💢 感情低於 ${THRESH.aff1}: 跟 ${pt.name} 冷戰中, 練球時心不在焉 (這季練球骰 -1).`); }
      else { y.pen.game = true; log(s, 'bad', `💢 感情低於 ${THRESH.aff1}: 出門比賽前又吵了一架, 上場完全沒心情 (這季比賽表現變差).`); }
    }
    if (p.rapport < THRESH.rap1 && rng.chance(0.5)) {
      if (rng.chance(0.5)) { y.pen.practice = true; log(s, 'bad', `🧊 隊友感情低於 ${THRESH.rap1}: 練球沒人要幫你餵球 (這季練球骰 -1).`); }
      else { y.pen.bench = true; log(s, 'bad', `🧊 隊友感情低於 ${THRESH.rap1}: 總教練這季很少排你先發.`); }
    }
  },

  evening(s) {
    const y = s.y, p = s.p;
    if (y.grounded) return;
    // 平日晚上半年選一次; 第 2, 4 季延續上一季的選擇 (上一季被禁足就重選)
    if ((y.q === 2 || y.q === 4) && y.evening) {
      const ev = EVENINGS.find((e) => e.id === y.evening);
      p.evening = ev.id;
      const txt = applyFx(s, eveningFx(s, ev));
      log(s, 'act', `🌙 平日晚上 (延續): ${eveningName(s, ev)}${txt ? ` · ${txt}` : ''}`);
      return;
    }
    ask(s, 'evening', '這半年的平日晚上', '下班後的時間, 接下來六個月主要拿來...', EVENINGS.map((e) => ({ label: eveningName(s, e), sub: eveningDesc(s, e) })));
  },

  shop(s) {
    const rng = rngOf(s);
    // 架上保證至少有一個高階以上的手套和一支高階以上的球棒
    s.y.stock = [makeItem('glove', rng, HIGH_END(rng)), makeItem('glove', rng), makeItem('bat', rng, HIGH_END(rng)), makeItem('bat', rng)];
    showShop(s);
  },

  'card:weekend': (s) => { if (!s.y.grounded) drawCard(s, rngOf(s).chance(0.5) ? 'practice' : 'game'); },
  'card:weekday': (s) => drawCard(s, rngOf(s).chance(0.45) ? 'line' : 'life'),

  // 感情: 每季都可能認識新的跑友. 跑友不影響感情與心情, 可以有很多個; 要當女友才會.
  // 有另一半還偷偷跟跑友約, 就是出軌; 被抓到會在 Threads 被公審.
  love(s) {
    const rng = rngOf(s);
    const p = s.p, y = s.y;
    const pt = p.partner;
    p.runners = p.runners || [];
    const was = s.stage;
    s.stage = '感情與家庭';
    // 出軌中: 每季都有機會被抓包
    if (p.affair) {
      if (rng.chance(0.3)) { caught(s); return; }
      if (!pt) p.affair = null;
    }
    // 求婚 / 生小孩: 一年一次 (第 2 季)
    if (y.q === 2 && pt && !pt.married && p.age >= 28 && p.age <= 32 && pt.aff >= 45 && rng.chance(0.65)) {
      ask(s, 'propose', '💍 要求婚嗎?', `你和 ${pt.name} 在一起一段時間了. 口袋裡的戒指盒已經放了好幾週.`, [
        { label: '求婚!', sub: `成功率約 ${Math.round(Math.min(95, pt.aff + 10))}%` },
        { label: '再等等', sub: '30 歲之後的窗口會越來越小' },
      ]);
      return;
    }
    if (y.q === 2 && pt && pt.married && p.age < 35 && rng.chance(0.4)) {
      ask(s, 'baby', '👶 家庭計畫', `${pt.name} 問你: "我們要不要再多一個家人?"`, [
        { label: '好啊, 來生!', sub: '寶寶 1 歲前會大幅減少練球與比賽時間' },
        { label: '再等等', sub: '' },
      ]);
      return;
    }
    // 跑友約你
    if (p.runners.length && !p.affair && rng.chance(pt ? 0.2 : 0.3)) {
      const name = rng.pick(p.runners);
      if (!pt) {
        ask(s, 'runner', '🏃 跑友的邀約', `跑友 ${name} 約你週末一起去河堤夜跑, 跑完還想去吃宵夜.`, [
          { label: '告白, 想當男女朋友', sub: `成功率約 ${Math.round(clamp(0.3 + p.mood / 200, 0.1, 0.8) * 100)}%. 成功後感情開始影響你` },
          { label: '繼續當跑友就好', sub: '沒有感情問題' },
          { label: '慢慢淡掉', sub: '少一個跑友' },
        ], { name });
      } else {
        ask(s, 'tempt', '📱 深夜的訊息', `跑友 ${name} 傳來: "今晚要不要一起跑步?" ${pt.name} 在旁邊滑手機.`, [
          { label: '偷偷赴約 (出軌)', sub: '心情變好, 但每季有 30% 會被抓包, 在 Threads 被公審' },
          { label: '說自己有另一半了, 慢慢淡出', sub: '少一個跑友' },
          { label: '已讀不回', sub: '' },
        ], { name });
      }
      return;
    }
    // 認識新的女生 (一入隊就有可能)
    if (p.age < 42 && rng.chance(0.3)) {
      const pool = PARTNERS.filter((n) => !p.exes.includes(n) && !p.runners.includes(n) && (!pt || pt.name !== n));
      if (!pool.length) { s.stage = was; return; }
      const name = rng.pick(pool);
      const where = rng.pick(['朋友的聚會上', '河堤夜跑的時候', '打擊場隔壁的打擊區', '球場旁邊的便利商店', '健身房']);
      const opts = [{ label: '加 LINE 當跑友', sub: '跑友不影響感情與心情, 可以有很多個' }];
      if (!pt) opts.push({ label: '直接約她出去', sub: `成功率約 ${Math.round(clamp(0.35 + p.mood / 200, 0.1, 0.85) * 100)}%. 成功就是女友` });
      opts.push({ label: '算了, 專心打球', sub: '' });
      ask(s, 'meet', '💘 命運的相遇', `${where}, 你認識了 ${name}. 你們聊得很投機.${pt ? ` (你已經有 ${pt.name} 了...)` : ''}`, opts, { name, direct: !pt });
      return;
    }
    s.stage = was;
  },

  // 這一季的週六練球 (13 次) + 練球骰
  practice(s) {
    const rng = rngOf(s);
    const p = s.p, y = s.y, job = jobOf(p);
    const sr = (x) => Math.floor(x + rng.R()); // 隨機四捨五入
    if (y.grounded) {
      y.qAttended = 0; y.qRate = 0;
      log(s, 'practice', `🧢 這一季被禁足, 週六練球出席 0/${Q_PRACTICES} 次.`);
      return;
    }
    const items = [];
    const rain = rng.ri(0, 2);
    if (rain) items.push(['下雨取消', rain]);
    const otFactor = (1 + (50 - p.career) / 100) * (p.evening === 'ot' ? 0.6 : 1);
    const ot = rng.poisson((job.satOT * otFactor) / QUARTERS);
    if (ot) items.push(['加班', ot]);
    if (p.partner) {
      const need = p.partner.married ? 3 + (60 - p.partner.aff) / 10 : 6 + (60 - p.partner.aff) / 8;
      const dates = Math.max(0, sr((clamp(need, 1, 14) * (p.evening === 'love' ? 0.4 : 1)) / QUARTERS));
      if (dates) items.push([p.partner.married ? '陪老婆' : '約會', dates]);
    }
    let kid = 0;
    for (const by of p.kids) {
      const age = s.year - by;
      kid += age < 1 ? 14 : age <= 3 ? 4 : age <= 6 ? 2 : 0;
    }
    kid = sr(kid / QUARTERS);
    if (kid) items.push(['顧小孩', kid]);
    const chronic = p.injuries.filter((x) => x.chronic).length;
    if (chronic) items.push(['舊傷復健', chronic]);
    if (y.injuryWeeks) items.push(['受傷', y.injuryWeeks]);
    if (y.missPractice) items.push(['事件', y.missPractice]);
    const missed = items.reduce((a, [, n]) => a + n, 0);
    const attended = clamp(Q_PRACTICES - missed, 0, Q_PRACTICES);
    if (missed > Q_PRACTICES && y.injuryWeeks) y.injuryCarry = Math.min(y.injuryWeeks, missed - Q_PRACTICES);
    y.qAttended = attended;
    y.qRate = attended / Q_PRACTICES;
    y.attended += attended;
    s.career.practices += attended;
    // 練太多球 → 家庭失和; 常在家 → 感情變好
    if (p.partner) {
      const young = p.kids.some((b) => s.year - b <= 6);
      const tol = (p.partner.married ? (young ? 26 : 34) : 40) / QUARTERS;
      const over = attended - tol;
      if (over > 0.5) {
        const d = Math.max(1, Math.round(over * (young ? 1 : 0.7)));
        p.partner.aff = clamp(p.partner.aff - d, 0, 100);
        log(s, 'love', `😤 這季練了 ${attended} 個週六, ${p.partner.name}: "你乾脆搬去球場住." (感情 -${d})`);
      } else if (over <= -4) {
        p.partner.aff = clamp(p.partner.aff + 2, 0, 100);
        log(s, 'love', `🏠 這季週末常在家, ${p.partner.name} 很開心. (感情 +2)`);
      }
    }

    // 🎲 練球骰 (原作的骰子機制), 一季擲一次: 基本 1 顆, 有機會多 1 顆
    const mods = [];
    let n = 1;
    let extra = 0.05 + 0.35 * y.qRate;
    if (p.evening === 'cage') { extra += 0.25; mods.push('打擊場'); }
    if (p.role !== 'TW') { extra += 0.15; mods.push('專心一邊'); }
    if (rng.chance(extra)) { n++; mods.push('多 1 顆'); }
    if (y.qRate < 0.3 && rng.chance(0.5)) { n--; mods.push('練太少 -1'); }
    if (y.pen.practice) { n--; mods.push('心不在焉 -1'); }
    n = Math.max(0, n);
    let newSix = 0;
    const d0 = y.dice.length;
    for (let i = 0; i < n; i++) {
      const v = p.genius ? rng.ri(4, 6) : rng.ri(1, 6);
      y.dice.push({ v, label: '骰' });
      if (v === 6 && !p.genius && p.age < 28) { p.sixes++; newSix++; }
    }
    // 事件給的加練點數, 一半變成一顆 "加練" 骰
    if (p.pts > 0) { const v = Math.ceil(p.pts / 2); y.dice.push({ v, label: '加練' }); p.pts = 0; }
    log(s, 'practice', `🧢 週六練球出席 ${attended}/${Q_PRACTICES} 次${items.length ? ` (缺席: ${items.map(([nm, c]) => `${nm} ${c}`).join(', ')})` : ' (全勤!)'}.`);
    const mine = y.dice.slice(d0);
    const faces = mine.filter((d) => d.label === '骰').map((d) => DIE_FACE[d.v]).join(' ');
    const bonus = mine.find((d) => d.label === '加練');
    log(s, 'dice', `🎲 練球骰 ${n} 顆${mods.length ? ` (${mods.join(', ')})` : ''}${faces ? `: ${faces}` : ''}${bonus ? ` + 事件加練 ${bonus.v} 點` : ''}${newSix ? ` · 28 歲前的 6 累計 ${p.sixes}/5` : ''}`);
    if (!p.genius && p.sixes >= 5 && p.age < 28) {
      p.genius = true;
      log(s, 'good', '🌟 隱藏素質解鎖: 天才! 28 歲前五度擲出 6, 從此每顆練球骰至少 4 點.');
    }
  },

  alloc(s) {
    const dice = (s.y.dice || []).map((d) => ({ ...d, used: null }));
    s.y.dice = [];
    if (!dice.length) return;
    s.prompt = { type: 'alloc', key: 'alloc', title: '分配練球骰', keys: trainableKeys(s.p.role), dice };
  },

  games(s) { playQuarter(s); },
  seasonEnd(s) { endSeason(s); },
  yearEnd(s) { endYear(s); },
};

// ============ 各種回答 ============
const HANDLERS = {
  role(s, i) {
    s.p.role = ROLES[i].id;
    log(s, 'act', `🎯 今年定位: ${ROLES[i].name}`);
  },
  evening(s, i) {
    const p = s.p, ev = EVENINGS[i];
    p.evening = ev.id;
    s.y.evening = ev.id;
    log(s, 'act', `🌙 平日晚上 (半年): ${eveningName(s, ev)}`);
    // 每個選擇都有得有失
    const txt = applyFx(s, eveningFx(s, ev));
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
      const it = data.it, d = 3 + it.grade;
      if (p.shuoshuo) {
        p.rapport = clamp(p.rapport - 3, 0, 100);
        log(s, 'line', `📱 你貼了新裝備, ${mate} 回: "說說哥終於買了喔?" 大家還是不太理你. (隊友感情 -3)`);
      } else if (rng.chance(0.65)) {
        p.rapport = clamp(p.rapport + d, 0, 100);
        p.mood = clamp(p.mood + 5, 0, 100);
        log(s, 'line', `📱 群組炸鍋! ${mate}: "也太帥了吧!!" 一排羨慕的貼圖. (隊友感情 +${d}, 心情 +5)`);
      } else {
        p.rapport = clamp(p.rapport - d, 0, 100);
        log(s, 'line', `📱 ${mate} 回: "又在炫富." 群組安靜了五分鐘. (隊友感情 -${d})`);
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
    const msg = !s.p.partner && res.solo ? res.solo : res.msg;
    log(s, 'event', `${tag}${fill(s, c.label, data.mate)}: ${fill(s, msg, data.mate)}${fx ? ` (${fx})` : ''}`);
  },
  meet(s, i, data) {
    const rng = rngOf(s);
    const p = s.p;
    p.runners = p.runners || [];
    const act = i === 0 ? 'runner' : data.direct && i === 1 ? 'date' : 'skip';
    if (act === 'skip') { log(s, 'love', `你決定專心打球. ${data.name} 後來好像也沒再出現了.`); return; }
    if (act === 'runner') {
      p.runners.push(data.name);
      log(s, 'love', `🏃 你和 ${data.name} 加了 LINE, 變成跑友. (目前跑友 ${p.runners.length} 個)`);
      return;
    }
    if (rng.chance(clamp(0.35 + p.mood / 200, 0.1, 0.85))) {
      startDating(s, data.name);
    } else {
      p.exes.push(data.name);
      log(s, 'love', `💔 ${data.name} 說: "你人很好, 但是..."`);
      p.mood = clamp(p.mood - 6, 0, 100);
    }
  },
  runner(s, i, data) {
    const rng = rngOf(s);
    const p = s.p;
    if (i === 1) { log(s, 'love', `🏃 和 ${data.name} 跑了 10 公里, 吃完宵夜各自回家. 單純的跑友.`); return; }
    p.runners = p.runners.filter((n) => n !== data.name);
    if (i === 2) { log(s, 'love', `🏃 你和 ${data.name} 慢慢沒聯絡了.`); return; }
    if (rng.chance(clamp(0.3 + p.mood / 200, 0.1, 0.8))) startDating(s, data.name);
    else {
      p.exes.push(data.name);
      p.mood = clamp(p.mood - 6, 0, 100);
      log(s, 'love', `💔 ${data.name}: "我們還是當跑友就好..." 後來連跑友都當不成了. (心情 -6)`);
    }
  },
  tempt(s, i, data) {
    const p = s.p;
    if (i === 2) { log(s, 'love', `📱 你把手機翻過來, 假裝沒看到.`); return; }
    if (i === 1) {
      p.runners = p.runners.filter((n) => n !== data.name);
      log(s, 'love', `📱 你回: "我有另一半了." ${data.name} 回了一個 OK 的貼圖.`);
      return;
    }
    p.affair = data.name;
    p.mood = clamp(p.mood + 6, 0, 100);
    log(s, 'bad', `🤫 你跟 ${p.partner.name} 說要去練球, 其實是去找 ${data.name}. (心情 +6, 每季有 30% 會被抓包)`);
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

function startDating(s, name) {
  const p = s.p;
  p.runners = (p.runners || []).filter((n) => n !== name);
  p.partner = { name, aff: 55, married: false, since: s.year };
  p.mood = clamp(p.mood + 10, 0, 100);
  log(s, 'love', `💕 成功了! 你和 ${name} 開始交往. 從現在起, 感情會影響你的心情和球場表現. (心情 +10)`);
}

// 出軌被抓包: Threads 公審
function caught(s) {
  const p = s.p, pt = p.partner, who = p.affair;
  p.affair = null;
  p.runners = (p.runners || []).filter((n) => n !== who);
  p.exes.push(who);
  p.threads = (p.threads || 0) + 1;
  p.mood = clamp(p.mood - 20, 0, 100);
  p.rapport = clamp(p.rapport - 15, 0, 100);
  if (!pt) { log(s, 'bad', `🧵 你和 ${who} 的事被發到 Threads, 全隊都看到了. (心情 -20, 隊友感情 -15)`); return; }
  log(s, 'bad', `🧵 被抓包了! ${pt.name} 在 Threads 發了一篇長文公審你, 一天破萬讚, 連隊友都在分享. (心情 -20, 隊友感情 -15)`);
  if (pt.married) {
    pt.aff = clamp(pt.aff - 45, 0, 100);
    log(s, 'bad', `💔 ${pt.name} 搬回娘家了. (感情 -45)`);
  } else {
    p.exes.push(pt.name);
    p.partner = null;
    log(s, 'bad', `💔 ${pt.name} 封鎖了你所有的帳號. 你們分手了.`);
  }
}

// 平日晚上: 單身時不會出現另一半
const eveningName = (s, e) => (e.id === 'love' && !s.p.partner ? '陪家人 / 朋友' : e.name);
const eveningDesc = (s, e) => (s.p.partner ? e.desc : e.desc.replace(/,?\s*感情 [+-]\d+/g, '').replace(/,?\s*週末比較不用約會/, '').replace(/\/\s*$/, '').replace(/^\s*\/\s*/, '').trim() || '心情 +3');
function eveningFx(s, e) {
  const p = s.p, fx = { ...e.fx };
  if (e.id === 'love' && !p.partner) fx.mood = (fx.mood || 0) + 3;
  if (e.id !== 'ot') fx.career = (fx.career || 0) - Math.round(jobOf(p).pressure);
  if (e.id === 'gym') {
    p.gymYears += 1 / QUARTERS;
    const rng = rngOf(s);
    fx.ab = {};
    if (rng.chance(0.4)) fx.ab.sta = 1;
    if (rng.chance(0.4)) fx.ab.pow = 1;
  }
  return fx;
}

function showShop(s) {
  const y = s.y, p = s.p;
  const opts = y.stock.map((it) => ({
    label: `${itemName(it)} — ${it.price.toLocaleString()} 元`,
    sub: `${GEAR[it.type].name} · ${GRADES[it.grade]}`,
    disabled: it.price > p.budget,
  }));
  opts.push({ label: '離開裝備店', sub: `剩餘預算 ${p.budget.toLocaleString()} 元` });
  ask(s, 'shop', `🧤 運動用品店 (${s.y.q <= 2 ? '上半年' : '下半年'})`, `預算 ${p.budget.toLocaleString()} 元. 今天架上有:${p.promisesOld ? ` (你去年在群組喊過 ${p.promisesOld} 次 "買", 今年沒買就算數)` : ''}`, opts);
}

function drawCard(s, cat) {
  const rng = rngOf(s);
  const used = s.y.cards;
  const ok = EVENTS.filter((e) => e.cat === cat && (!e.when || e.when(s)));
  let pool = ok.filter((e) => !used.includes(e.id));
  if (!pool.length) pool = ok.filter((e) => e.id !== used[used.length - 1]); // 一年 16 張, 牌不夠就重複, 但不連續
  if (!pool.length) return;
  const ev = rng.weighted(pool);
  used.push(ev.id);
  const mate = mateName(s, rng);
  // 成功率高的選項排在上面
  const order = ev.choices.map((c, i) => i).sort((a, b) => oddsOf(s, ev.choices[b]) - oddsOf(s, ev.choices[a]));
  const pct = (c) => `成功率 ${Math.round(oddsOf(s, c) * 100)}%`;
  const catName = { practice: '練球', game: '比賽', line: 'LINE 群', life: '生活' }[cat];
  ask(s, 'card', `事件｜第 ${s.y.q} 季 · ${catName}｜${ev.title}`, fill(s, ev.text, mate),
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
  // 打得好的人搞笑叫幽默, 打不好的人搞笑才叫 "氣氛"
  if (fx.vibe && p.form < 0.5) { p.vibe = (p.vibe || 0) + fx.vibe; parts.push(`氣氛隊友指數 +${fx.vibe}`); }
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

// ============ 每一季的比賽 ============
function playQuarter(s) {
  const rng = rngOf(s);
  const p = s.p, y = s.y, job = jobOf(p), q = y.q;
  const st = emptyStats();
  if (!y.opps) {
    y.opps = LEAGUE.opponents.map((o) => ({ ...o, rating: clamp(o.rating + rng.ri(-3, 3), 25, 75) }));
    y.table = {};
    for (const n of [TEAM.name, ...y.opps.map((o) => o.name)]) y.table[n] = { w: 0, l: 0, t: 0 };
  }
  const opps = y.opps, table = y.table;
  // 賽程: 這季聯賽每隊各 1 場 + 隊內賽穿插
  const games = [];
  for (let r = 0; r < SCHEDULE.leagueGames / QUARTERS; r++) games.push({ opp: r % opps.length, intra: false });
  for (let i = 0; i < Q_INTRA[q]; i++) games.splice(rng.ri(0, games.length), 0, { intra: true });
  // 先決定哪些週日不能來
  const sr = (x) => Math.floor(x + rng.R());
  const otFactor = (1 + (50 - p.career) / 100) * (p.evening === 'ot' ? 0.6 : 1);
  let miss = rng.poisson((job.sunOT * otFactor) / QUARTERS) + y.missGame + sr(y.injuryWeeks * 0.6);
  for (const by of p.kids) if (s.year - by < 1) miss += sr(5 / QUARTERS);
  miss += sr(p.injuries.filter((x) => x.chronic).length / QUARTERS);
  if (y.grounded) miss = games.length;
  const missSet = new Set();
  while (missSet.size < Math.min(games.length, miss)) missSet.add(rng.ri(0, games.length - 1));

  const rate = y.qRate || 0;
  const bfOvr = batOvr(p) * 0.75 + fieldOvr(p) * 0.25;
  const bench = y.pen.bench ? 0.6 : 1;
  const batStart = clamp((0.25 + (bfOvr - 42) / 20 + rate * 0.25 + (p.rapport - 50) / 300) * bench, 0.05, 0.97);
  const pitStart = clamp((0.08 + (pitchOvr(p) - 42) / 30 + rate * 0.12) * bench, 0.02, 0.5);
  // 感情不好, 上場沒心情: 暫時把心情壓低
  const realMood = p.mood;
  if (y.pen.game) p.mood = clamp(p.mood - 30, 0, 100);
  let played = 0;
  games.forEach((g, idx) => {
    const opp = g.intra ? { name: '隊內紅白對抗', rating: TEAM.rating } : opps[g.opp];
    let bat = null, pitch = null;
    const absent = missSet.has(idx) || y.hurt > 0;
    if (absent && !missSet.has(idx)) y.hurt--;
    if (!absent) {
      if (p.role !== 'P') bat = g.intra || rng.chance(batStart) ? 'start' : rng.chance(0.5) ? 'pinch' : null;
      if (p.role !== 'F') pitch = rng.chance(g.intra ? 0.5 : pitStart) ? 'start' : rng.chance(0.35) ? 'relief' : null;
      if (p.role === 'P' && pitch === 'start' && rng.chance(0.3)) bat = 'start'; // 投手也上場打擊
    } else y.missedGames++;
    const pos = rng.chance(0.7) || p.pos2 === p.pos1 ? p.pos1 : p.pos2;
    const m = simulateGame(p, { oppRating: opp.rating, teamRating: TEAM.rating, bat, pitch, pos }, rng);
    addStats(st, m.stats);
    if (bat || pitch) played++;
    if (m.stats.hr && y.highlights.length < 3) y.highlights.push(`第 ${q} 季 vs ${opp.name} 敲出全壘打`);
    if (m.stats.w && m.stats.outs >= 18 && y.highlights.length < 3) y.highlights.push(`第 ${q} 季 vs ${opp.name} 主投 ${Math.floor(m.stats.outs / 3)} 局拿下勝投`);
    // 比賽中受傷
    if ((bat || pitch) && rng.chance(0.006 + Math.max(0, p.age - 30) * 0.0015)) {
      const inj = rng.pick(['大腿拉傷', '腳踝扭傷', '手指挫傷', '腰閃到']);
      y.hurt = rng.ri(2, 5);
      p.injuries.push({ name: inj, chronic: false, year: s.year });
      log(s, 'bad', `🤕 比賽中${inj}, 休息 ${y.hurt} 場.`);
    }
    if (!g.intra) {
      const me = table[TEAM.name], o = table[opp.name];
      if (m.result === 'W') { me.w++; o.l++; } else if (m.result === 'L') { me.l++; o.w++; } else { me.t++; o.t++; }
      const others = opps.filter((x) => x.name !== opp.name);
      for (let i = 0; i + 1 < others.length; i += 2) {
        const r = simulateOther(others[i].rating, others[i + 1].rating, rng);
        const A = table[others[i].name], B = table[others[i + 1].name];
        if (r === 'A') { A.w++; B.l++; } else if (r === 'B') { A.l++; B.w++; } else { A.t++; B.t++; }
      }
    }
  });
  p.mood = realMood;
  addStats(y.stats, st);
  const me = table[TEAM.name];
  const parts = [];
  if (st.pa) parts.push(`打擊 ${st.pa} 打席 ${st.h} 安 ${st.hr} 轟`);
  if (st.outs) parts.push(`投 ${Math.floor(st.outs / 3)} 局 失 ${st.er} 分`);
  log(s, 'me', `📊 這季出賽 ${played}/${games.length} 場${parts.length ? ` · ${parts.join(' · ')}` : ''} · 球隊累計 ${me.w} 勝 ${me.l} 敗 ${me.t} 和`);
}

// ============ 賽季結算 (第 4 季打完) ============
function endSeason(s) {
  const rng = rngOf(s);
  const p = s.p, y = s.y, st = y.stats, table = y.table;
  const rank = standings(table);
  const pos = rank.findIndex((t) => t.name === TEAM.name) + 1;
  const me = table[TEAM.name];
  s.lastTable = table;
  y.record = `${me.w}-${me.l}-${me.t}`;
  y.finish = pos === 1 ? '冠軍' : `第 ${pos} 名`;
  y.practiceRate = y.attended / SCHEDULE.practices;
  y.war = warLine(st);
  // 表現 (給精神喊話等事件用): 0 ~ 1
  const perf = (st.pa ? clamp((avg(st) - 0.18) / 0.25, 0, 1) : 0.3) * (p.role === 'P' ? 0 : 1)
    + (st.outs ? clamp((7 - era(st)) / 6, 0, 1) : 0.3) * (p.role === 'F' ? 0 : 1);
  p.form = clamp(perf / (p.role === 'TW' ? 2 : 1), 0, 1);
  addStats(s.career.stats, st);
  // 有沒有常來練球, 隊友都看在眼裡
  if (y.attended >= 36) p.rapport = clamp(p.rapport + 4, 0, 100);
  else if (y.attended < 20) p.rapport = clamp(p.rapport - 4, 0, 100);

  log(s, 'h', `⚾ ${LEAGUE.name}: ${TEAM.name} ${me.w} 勝 ${me.l} 敗 ${me.t} 和, ${y.finish}${pos === 1 ? '! 🏆' : ''}`);
  const parts = [];
  if (st.pa) parts.push(`打擊 ${st.g} 場 ${st.pa} 打席, 打擊率 ${avg(st).toFixed(3).replace(/^0/, '')}, ${st.hr} 轟 ${st.rbi} 打點 ${st.sb} 盜`);
  if (st.outs) parts.push(`投球 ${st.pg} 場 ${Math.floor(st.outs / 3)} 局, ${st.w} 勝 ${st.l} 敗 ${st.sv} 救援, 防禦率 ${era(st).toFixed(2)}`);
  if (!parts.length) parts.push('今年幾乎沒有上場機會...');
  log(s, 'me', `📊 ${parts.join(' | ')}`);
  log(s, 'me', `📈 WAR: 投手 ${y.war.pit.toFixed(1)} / 野手 ${y.war.bat.toFixed(1)} / 平均 ${y.war.avg.toFixed(1)} · 練球 ${y.attended}/${SCHEDULE.practices}`);
  if (y.missedGames) log(s, 'info', `今年缺席了 ${y.missedGames} 場比賽.`);
  for (const h of y.highlights) log(s, 'good', `✨ ${h}`);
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
        log(s, 'bad', `🥶 你和 ${pt.name} 陷入冷戰, 家裡的空氣比冬天的球場還冷. (心情 -12, 冷戰兩年會離婚)`);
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
