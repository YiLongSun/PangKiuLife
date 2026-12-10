// 球員能力 (球探 20~80 量表, 和原作一樣: 50 = 聯盟平均, 70 以上 = 明星)
import { clamp } from '../core/rng.js';
import { START_AGE } from '../data/team.js';

export const AB_NAMES = {
  vel: '球速', ctl: '控球', brk: '變化球', sta: '體力',
  con: '打擊', pow: '力量', eye: '選球', spd: '速度',
  fld: '守備', arm: '臂力',
};
export const PITCH_KEYS = ['vel', 'ctl', 'brk', 'sta'];
export const BAT_KEYS = ['con', 'pow', 'eye', 'spd'];
export const FIELD_KEYS = ['fld', 'arm'];
export const AB_MIN = 20, AB_MAX = 80, AB_START = 40;

// 這一年可以把點數加在哪些能力 (依出賽定位)
export function trainableKeys(role) {
  if (role === 'P') return [...PITCH_KEYS];
  if (role === 'F') return ['sta', ...BAT_KEYS, ...FIELD_KEYS];
  return Object.keys(AB_NAMES);
}

// 升一級要花幾點: 越高越貴 (參考原作的成本曲線, 球速/控球/變化球最陡)
export const PITCH_TOOLS = ['vel', 'ctl', 'brk'];
export function abCost(cur, k = '') {
  if (PITCH_TOOLS.includes(k)) {
    if (cur < 50) return 1;
    if (cur < 58) return 2;
    if (cur < 66) return 4;
    return 7;
  }
  if (cur < 50) return 1;
  if (cur < 60) return 2;
  if (cur < 70) return 3;
  return 4;
}

export function grade(v) {
  if (v >= 70) return 'A';
  if (v >= 60) return 'B';
  if (v >= 50) return 'C';
  if (v >= 40) return 'D';
  if (v >= 30) return 'E';
  return 'F';
}

export function createPlayer(opts) {
  const ab = {};
  for (const k of Object.keys(AB_NAMES)) ab[k] = AB_START; // 大家起點都一樣
  return {
    name: opts.name || '無名氏',
    number: opts.number ?? '',
    pos1: opts.pos1 || 'SS',
    pos2: opts.pos2 || opts.pos1 || 'SS',
    jobId: opts.jobId || 'eng',
    age: START_AGE,
    ab,
    role: 'TW',
    evening: 'chill',
    mood: 60,
    career: 55,
    rapport: 50,
    budget: 0,
    partner: opts.partner ? { name: opts.partner, aff: 60, married: false, since: 0 } : null,
    exes: [],
    kids: [],          // 出生年份
    gear: [],          // 買過/抽到的手套球棒
    promises: 0,       // 今年在群組回 "買" 的次數
    promisesOld: 0,    // 去年喊的 "買", 今年逛裝備店時還可以兌現
    shuoshuo: false,   // 說說哥 (被唾棄)
    shuoCount: 0,
    injuries: [],      // { name, chronic, year }
    injuryWeeks: 0,    // 今年還要休幾週
    gymYears: 0,       // 累積健身年數
    form: 0.5,         // 上一季表現 0~1 (影響精神喊話之類的成功率)
    pts: 0,            // 事件卡給的額外練球點數 (會變成一顆 "加練" 骰)
    carry: {},         // 每項能力未滿一級的進度 (原作的進度槽)
    sixes: 0,          // 28 歲前擲出 6 的次數, 累積 5 次解鎖天才
    genius: false,     // 天才: 每顆骰至少 4 點
    vibe: 0,           // 氣氛隊友指數: 只會搞笑不會打球 (負面)
    divorced: 0,       // 離婚次數
    runners: [],       // 跑友 (不影響感情與心情, 可以很多個)
    affair: null,      // 正在偷偷約的跑友 (出軌)
    threads: 0,        // 在 Threads 被公審的次數
  };
}

// 把一顆骰的點數加到某能力 (原作的做法): 點數依成本曲線升級, 不足一級的部分存進進度槽.
// 回傳升了幾級
export function addPoints(p, k, v) {
  if (!p.carry) p.carry = {};
  let cur = p.ab[k], bud = v + (p.carry[k] || 0);
  const start = cur;
  while (cur < AB_MAX) {
    const cost = abCost(cur, k);
    if (bud < cost) break;
    bud -= cost; cur++;
  }
  p.ab[k] = cur;
  p.carry[k] = cur >= AB_MAX ? 0 : bud;
  return cur - start;
}

// 分配一點到某能力 (回傳是否成功)
export function spendPoint(p, k) {
  const cost = abCost(p.ab[k], k);
  if (p.ab[k] >= AB_MAX || p.pts < cost) return false;
  p.pts -= cost;
  p.ab[k] += 1;
  return true;
}

export function pitchOvr(p) {
  const a = p.ab;
  return Math.round(a.vel * 0.3 + a.ctl * 0.3 + a.brk * 0.25 + a.sta * 0.15);
}
export function batOvr(p) {
  const a = p.ab;
  return Math.round(a.con * 0.4 + a.pow * 0.25 + a.eye * 0.2 + a.spd * 0.15);
}
export function fieldOvr(p) {
  return Math.round(p.ab.fld * 0.6 + p.ab.arm * 0.4);
}
export function overall(p) {
  const pit = pitchOvr(p), bat = Math.round(batOvr(p) * 0.75 + fieldOvr(p) * 0.25);
  return Math.max(pit, bat);
}

// 老化: 35 歲起體能類下降, 40 歲起加劇; 健身可以延緩
export function ageDecline(p, rng) {
  const lost = {};
  if (p.age < 35) return lost;
  const physical = ['vel', 'sta', 'pow', 'spd', 'arm'];
  const skill = ['ctl', 'brk', 'con', 'eye', 'fld'];
  const base = p.age >= 40 ? 2 : 1;
  const fit = p.evening === 'gym' ? -1 : 0;
  for (const k of physical) {
    const d = Math.max(0, base + fit + (rng.R() < 0.4 ? 1 : 0));
    if (d) { p.ab[k] = clamp(p.ab[k] - d, AB_MIN, AB_MAX); lost[k] = d; }
  }
  if (p.age >= 40) {
    for (const k of skill) {
      if (rng.R() < 0.4) { p.ab[k] = clamp(p.ab[k] - 1, AB_MIN, AB_MAX); lost[k] = 1; }
    }
  }
  return lost;
}
