// 比賽模擬 (7 局制). 每場逐打席模擬你的表現, 再用球隊實力估算比分.
import { clamp } from '../core/rng.js';
import { batOvr, pitchOvr, fieldOvr } from './player.js';

export const INNINGS = 7;
export const LEAGUE_AVG = 45; // 乙組聯盟平均實力 (20~80 量表)

export function emptyStats() {
  return {
    g: 0, gs: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, rbi: 0, r: 0, bb: 0, k: 0, sb: 0, e: 0,
    pg: 0, pgs: 0, outs: 0, er: 0, pk: 0, pbb: 0, ph: 0, w: 0, l: 0, sv: 0,
    posG: {}, // 各守位出賽數
  };
}

export function addStats(a, b) {
  for (const k of Object.keys(a)) {
    if (k === 'posG') {
      for (const [pk, v] of Object.entries(b.posG || {})) a.posG[pk] = (a.posG[pk] || 0) + v;
    } else a[k] += b[k] || 0;
  }
  return a;
}

// 狀態修正: 心情 (次要因素)
export function moodMod(p) {
  return (p.mood - 50) / 12;
}

function plateAppearance(p, oppRating, mod, rng) {
  const a = p.ab;
  const con = a.con + mod, pow = a.pow + mod;
  const diff = (batOvr(p) + mod - oppRating) / 60;
  const pBB = clamp(0.09 + (a.eye - 45) / 300, 0.03, 0.2);
  const pE = 0.06; // 乙組的失誤上壘
  const pK = clamp(0.2 - (con - 45) / 200 + (oppRating - 45) / 200, 0.06, 0.42);
  const pH = clamp(0.235 + diff * 0.27, 0.1, 0.4);
  const r = rng.R();
  if (r < pBB) return 'BB';
  if (r < pBB + pE) return 'E';
  if (r < pBB + pE + pK) return 'K';
  if (r < pBB + pE + pK + pH) {
    const hrShare = clamp(0.04 + (pow - 45) / 160, 0.01, 0.3);
    const tShare = clamp(0.03 + (a.spd - 45) / 400, 0.005, 0.1);
    const dShare = clamp(0.17 + (pow - 45) / 350, 0.08, 0.3);
    const h = rng.R();
    if (h < hrShare) return 'HR';
    if (h < hrShare + tShare) return '3B';
    if (h < hrShare + tShare + dShare) return '2B';
    return '1B';
  }
  return 'OUT';
}

// 模擬一場比賽
// ctx: { oppRating, teamRating, bat: 'start'|'pinch'|null, pitch: 'start'|'relief'|null, pos }
export function simulateGame(p, ctx, rng) {
  const st = emptyStats();
  const mod = moodMod(p);
  const played = !!(ctx.bat || ctx.pitch);
  if (played) st.g = 1;

  if (ctx.bat) {
    if (ctx.bat === 'start') { st.gs = 1; st.posG[ctx.pos] = 1; }
    const n = ctx.bat === 'start' ? (rng.chance(0.4) ? 4 : 3) : 1;
    for (let i = 0; i < n; i++) {
      const res = plateAppearance(p, ctx.oppRating, mod, rng);
      st.pa++;
      if (res !== 'BB') st.ab++;
      if (res === 'BB') st.bb++;
      if (res === 'K') st.k++;
      const hit = ['1B', '2B', '3B', 'HR'].includes(res);
      if (hit) st.h++;
      if (res === '2B') st.d++;
      if (res === '3B') st.t++;
      if (res === 'HR') { st.hr++; st.r++; st.rbi += 1 + Math.min(3, rng.poisson(0.8)); }
      else if (hit && rng.chance(res === '1B' ? 0.33 : 0.55)) st.rbi += rng.chance(0.3) ? 2 : 1;
      if (['1B', 'BB', 'E'].includes(res) && p.ab.spd > 40 && rng.chance((p.ab.spd - 35) / 120) && rng.chance(0.78)) st.sb++;
      if (res !== 'HR' && ['1B', '2B', '3B', 'BB', 'E'].includes(res) && rng.chance(res === '3B' ? 0.75 : res === '2B' ? 0.55 : 0.33 + p.ab.spd / 400)) st.r++;
    }
    if (ctx.bat === 'start') {
      const hard = { C: 1.2, SS: 1.2, '2B': 1.05, '3B': 1.05, CF: 1.1 }[ctx.pos] || 0.85;
      if (rng.chance(clamp((60 - fieldOvr(p)) / 100, 0.03, 0.4) * hard)) st.e++;
    }
  }

  let pitched = null;
  if (ctx.pitch) {
    const skill = pitchOvr(p) + mod;
    const maxInn = ctx.pitch === 'start'
      ? clamp(Math.round(2 + (p.ab.sta - 30) / 10) + rng.ri(-1, 1), 1, INNINGS)
      : rng.ri(1, 2);
    let er = 0, k = 0, bb = 0, h = 0, outs = 0;
    for (let inn = 0; inn < maxInn; inn++) {
      const lam = clamp(0.8 * Math.exp((ctx.oppRating - skill) / 40), 0.15, 3);
      const runs = rng.poisson(lam);
      er += runs;
      h += rng.poisson(lam * 0.9 + 0.3);
      k += rng.poisson(clamp(0.7 + (p.ab.vel + p.ab.brk - 2 * ctx.oppRating) / 90, 0.1, 1.6));
      bb += rng.poisson(clamp(0.6 - (p.ab.ctl - 45) / 50, 0.05, 2));
      outs += 3;
      if (runs >= 5) break; // 爆掉換投
    }
    st.pg = 1; st.pgs = ctx.pitch === 'start' ? 1 : 0;
    st.outs = outs; st.er = er; st.pk = Math.min(k, outs); st.pbb = bb; st.ph = h;
    pitched = { outs, er, start: ctx.pitch === 'start' };
  }

  // 比分
  const contrib = played ? (Math.max(batOvr(p), pitchOvr(p)) + mod - 45) / 10 : 0;
  const ours = ctx.teamRating + contrib;
  const ourLam = clamp(5.5 + (ours - ctx.oppRating) / 4, 1.5, 12);
  const oppLam = clamp(5.5 + (ctx.oppRating - ours) / 4, 1.5, 12);
  const us = Math.max(rng.poisson(ourLam * 0.85) + st.r, st.rbi);
  let them;
  if (pitched) {
    const rest = Math.max(0, INNINGS * 3 - pitched.outs) / (INNINGS * 3);
    them = pitched.er + rng.poisson(oppLam * rest);
  } else them = rng.poisson(oppLam);
  if (st.e && rng.chance(0.5)) them += 1;
  const result = us > them ? 'W' : us < them ? 'L' : 'T';
  if (pitched) {
    if (pitched.start && result === 'W' && pitched.outs >= 12) st.w = 1;
    if (!pitched.start && result === 'W' && us - them <= 3 && pitched.er === 0) st.sv = 1;
    if (result === 'L' && pitched.er >= Math.ceil(them / 2)) st.l = 1;
  }
  return { us, them, result, stats: st };
}

export function simulateOther(aRating, bRating, rng) {
  const x = rng.poisson(clamp(5.5 + (aRating - bRating) / 4, 1.5, 12));
  const y = rng.poisson(clamp(5.5 + (bRating - aRating) / 4, 1.5, 12));
  return x > y ? 'A' : x < y ? 'B' : 'T';
}

// ---- 打擊/投球率值 ----
export const avg = (st) => (st.ab ? st.h / st.ab : 0);
export const obp = (st) => (st.pa ? (st.h + st.bb) / st.pa : 0);
export const slg = (st) => (st.ab ? (st.h + st.d + st.t * 2 + st.hr * 3) / st.ab : 0);
export const era = (st) => (st.outs ? (st.er * INNINGS * 3) / st.outs : 0); // 7 局制防禦率
export const ipText = (outs) => `${Math.floor(outs / 3)}${outs % 3 ? '.' + (outs % 3) : ''}`;
export const fmt3 = (x) => x.toFixed(3).replace(/^0/, '');
