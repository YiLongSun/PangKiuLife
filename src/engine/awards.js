// 隊內獎項, 人生總結算, 生涯稱號
import { TEAM, TEAMMATES } from '../data/team.js';
import { GRADES } from '../data/gear.js';
import { avg, era } from './match.js';
import { warLine } from './war.js';

// 隊友的年度成績是亂數生成的 "對手", 你要贏過他們才拿得到獎
function mateSeason(rng) {
  return { avg: 0.2 + rng.R() * 0.18, hr: rng.poisson(0.8), sb: rng.poisson(2.5), era: 3.5 + rng.R() * 5, war: rng.R() * 1.6 };
}

export function seasonAwards(s, rng) {
  const y = s.y, st = y.stats, p = s.p;
  const mates = TEAMMATES.map(() => mateSeason(rng));
  const best = (k, dir = 1) => mates.reduce((b, m) => (dir * m[k] > dir * b ? m[k] : b), dir > 0 ? -Infinity : Infinity);
  const out = [];
  if (st.pa >= 40 && avg(st) > best('avg')) out.push(`隊內打擊王 (${avg(st).toFixed(3).replace(/^0/, '')})`);
  if (st.hr >= 1 && st.hr > best('hr')) out.push(`隊內全壘打王 (${st.hr} 轟)`);
  if (st.sb >= 3 && st.sb > best('sb')) out.push(`隊內盜壘王 (${st.sb} 盜)`);
  if (st.outs >= 45 && era(st) < best('era', -1)) out.push(`隊內最佳投手 (防禦率 ${era(st).toFixed(2)})`);
  if (y.war.total > best('war') && y.war.total >= 0.8) out.push(`隊內 MVP (WAR ${y.war.total.toFixed(1)})`);
  if (y.attended >= 45) out.push('練球全勤獎');
  if (p.rapport >= 85) out.push('年度人緣王');
  if (y.finish === '冠軍') out.push('聯賽冠軍');
  return out;
}

export function finalScore(s) {
  const p = s.p, c = s.career;
  const w = warLine(c.stats);
  const gloves = p.gear.filter((g) => g.type === 'glove');
  const bats = p.gear.filter((g) => g.type === 'bat');
  const bestG = gloves.length ? Math.max(...gloves.map((g) => g.grade)) : -1;
  const bestB = bats.length ? Math.max(...bats.map((g) => g.grade)) : -1;
  const chronic = p.injuries.filter((x) => x.chronic);
  const married = !!(p.partner && p.partner.married);

  const parts = {
    field: Math.round(w.total * 4 + c.champs * 3 + c.awards.length * 1.5),
    gear: Math.round(Math.min(40, gloves.length * 2) + Math.min(30, bats.length * 1.5) + (bestG + 1) * 5 + (bestB + 1) * 4),
    family: (married ? 20 : p.partner ? 6 : 0) + p.kids.length * 8 - (p.divorced || 0) * 12
      + (p.partner ? Math.round((p.partner.aff - 50) / 5) : 0),
    team: Math.round((p.rapport - 40) / 3) - (p.shuoshuo ? 20 : 0) - (p.vibe || 0) * 2,
    body: -chronic.length * 6 - Math.min(10, p.injuries.length - chronic.length),
  };
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  let family;
  if (married) family = `已婚 (${p.partner.name})${p.kids.length ? `, ${p.kids.length} 個孩子` : ', 還沒有孩子'}`;
  else if (p.partner) family = `和 ${p.partner.name} 交往中`;
  else family = p.divorced ? '離婚, 單身' : '單身';
  if (married && p.partner.aff < 25) family += ' (冷戰中)';
  if (!married && p.divorced && p.kids.length) family += `, ${p.kids.length} 個孩子週末見`;
  return {
    total, parts, war: w,
    gloves: gloves.length, bats: bats.length,
    bestGlove: bestG >= 0 ? GRADES[bestG] : '無', bestBat: bestB >= 0 ? GRADES[bestB] : '無',
    gearSpent: p.gear.filter((g) => g.from === 'buy').reduce((a, g) => a + g.price, 0),
    family, married, kids: p.kids.length,
    chronic: chronic.map((x) => x.name),
    injuries: p.injuries.length,
    injuryText: chronic.length ? `身上有 ${chronic.map((x) => x.name).join(', ')}` : p.injuries.length ? `受過 ${p.injuries.length} 次傷, 沒有留下舊傷` : '全身健康, 毫髮無傷',
  };
}

export function careerTitles(s) {
  const p = s.p, c = s.career, st = c.stats, f = s.final;
  const t = [];
  if (f.war.total >= 15) t.push(`${TEAM.name}傳奇`);
  if (st.pa > 0 && st.outs > 0 && f.war.bat >= 3 && f.war.pit >= 3) t.push('新竹大谷');
  if (st.hr >= 20) t.push(`${TEAM.name}大砲`);
  if (st.w >= 30) t.push('不動的王牌');
  if (c.champs >= 3) t.push('冠軍拼圖');
  if (f.gloves >= 8) t.push('手套收藏家');
  if (f.bats >= 8) t.push('球棒軍火庫');
  if (p.shuoshuo) t.push('說說哥');
  if ((p.vibe || 0) >= 3) t.push('氣氛隊友');
  if (p.divorced) t.push('為棒球犧牲家庭的男人');
  if (f.kids >= 3) t.push('自組一支球隊中');
  if (c.practices >= 700) t.push('練球鐵人');
  if (f.chronic.length >= 2) t.push('全身是傷的戰士');
  if (!t.length) t.push('快樂的週末戰士');
  return t.slice(0, 4);
}
