// WAR (勝場貢獻值), 依乙組 7 局制簡化.
// 概念和大聯盟一樣: 比 "替補球員" 多貢獻幾分 → 換算成幾勝.
//
// 野手 WAR = (打擊得分 + 跑壘得分 + 守備得分 + 守位調整 + 替補水準調整) / 每勝分數
// 投手 WAR = (替補投手失分率 - 你的失分率) × 投球局數 / 7 / 每勝分數
// 平均 WAR = (投手 WAR + 野手 WAR) / 2  (Alan 指定的欄位)

import { POSITIONS } from '../data/jobs.js';
import { INNINGS } from './match.js';

// 聯盟基準 (由自動模擬校正而來, 見 tests/)
export const LG = {
  woba: 0.306,       // 聯盟平均 wOBA (能力 45 的球員打 45 的對手, 模擬 2 萬場的結果)
  wobaScale: 1.2,
  ra7: 5.6,          // 聯盟平均每 7 局失分 (同上)
  runsPerWin: 12,    // 乙組比分高 (每 9 局約 6.7 分), 約 12 分換 1 勝
  gamesPerSeason: 27,
};

const W = { bb: 0.69, e: 0.72, s: 0.89, d: 1.27, t: 1.62, hr: 2.1 };

export function woba(st) {
  if (!st.pa) return 0;
  const singles = st.h - st.d - st.t - st.hr;
  return (W.bb * st.bb + W.s * singles + W.d * st.d + W.t * st.t + W.hr * st.hr) / st.pa;
}

export function battingWAR(st) {
  if (!st.pa) return 0;
  const batRuns = ((woba(st) - LG.woba) / LG.wobaScale) * st.pa;
  const runRuns = st.sb * 0.2;
  const fieldRuns = -st.e * 0.8 + (st.gs ? 0 : 0);
  let posRuns = 0;
  for (const [pos, g] of Object.entries(st.posG || {})) {
    const adj = POSITIONS.find((x) => x.id === pos)?.adj || 0;
    posRuns += (adj / 162) * g * 3; // 乙組一場的權重較大 (場次少)
  }
  const replRuns = (st.pa / 100) * 4; // 每 100 打席約 4 分的替補水準
  return (batRuns + runRuns + fieldRuns + posRuns + replRuns) / LG.runsPerWin;
}

export function pitchingWAR(st) {
  if (!st.outs) return 0;
  const ip = st.outs / 3;
  const ra7 = (st.er * INNINGS) / ip;
  const repl = LG.ra7 * 1.05;
  return ((repl - ra7) * ip) / INNINGS / LG.runsPerWin;
}

export function warLine(st) {
  const b = battingWAR(st), p = pitchingWAR(st);
  return { bat: b, pit: p, avg: (b + p) / 2, total: b + p };
}

export const fmtWar = (x) => (x >= 0 ? '' : '') + x.toFixed(1);
