// 網頁介面: 把遊戲狀態畫到畫面上, 把玩家的點擊交給 engine/game.js
// 版面配置參考原作 YaKyoLife: 記分板 / 紀錄卡片 / 操作區, 手機單欄, 桌面三欄.
import { TEAM, LEAGUE, START_AGE } from './data/team.js';
import { JOBS, POSITIONS, ROLES } from './data/jobs.js';
import { PARTNERS } from './data/partners.js';
import { GEAR, GRADES } from './data/gear.js';
import { randomSeed } from './core/rng.js';
import { newGame, answer, allocDie, autoAlloc, finishAlloc, retire, jobOf, posName, shareText, SAVE_VERSION, THRESH } from './engine/game.js';
import { AB_NAMES, abCost, grade, pitchOvr, batOvr, fieldOvr, AB_MAX } from './engine/player.js';

// 球技: 依今年的出賽定位, 把能力 (20~80) 換算成 0~100
function skillOf(p) {
  const bat = batOvr(p) * 0.75 + fieldOvr(p) * 0.25, pit = pitchOvr(p);
  const v = p.role === 'P' ? pit : p.role === 'F' ? bat : Math.max(bat, pit) * 0.7 + Math.min(bat, pit) * 0.3;
  return Math.round(Math.max(0, Math.min(100, ((v - 20) / 60) * 100)));
}
import { avg, era, ipText, fmt3 } from './engine/match.js';
import { warLine } from './engine/war.js';

const SAVE_KEY = 'pangkiulife-save-v3';
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let S = null;
let shown = 0;       // 已經畫到畫面上的紀錄筆數
let detailTab = 'ab';
let pause = null;    // 重大事件: 先停在操作區, 讓玩家看清楚再繼續

/* ========== 存檔 ========== */
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* 忽略 */ } }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    return s && s.v === SAVE_VERSION && s.phase !== 'ended' ? s : null;
  } catch (e) { return null; }
}

/* ========== 開始畫面 ========== */
// 分段按鈕 (原作的 seg 樣式)
function seg(el, items, value, onPick) {
  el.innerHTML = items.map((it) => `<button type="button" data-v="${it.v}" class="${it.v === value ? 'on' : ''}">${esc(it.label)}</button>`).join('');
  el.dataset.value = value;
  el.querySelectorAll('button').forEach((b) => (b.onclick = () => {
    el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    el.dataset.value = b.dataset.v;
    if (onPick) onPick(b.dataset.v);
  }));
}
const SHORT_POS = { C: '捕手', SS: '游擊', '2B': '二壘', CF: '中外野', '3B': '三壘', RF: '右外野', LF: '左外野', '1B': '一壘' };

function initStart() {
  $('start-sub').textContent = `${TEAM.city}乙組 · 棒球人生模擬器`;
  const pos = POSITIONS.map((p) => ({ v: p.id, label: SHORT_POS[p.id] || p.name }));
  seg($('seg-pos1'), pos, 'SS');
  seg($('seg-pos2'), pos, '2B');
  const syncJob = (id) => { $('job-desc').textContent = `${jobOf({ jobId: id }).desc}. (職業不影響預算, 只影響能不能去練球)`; };
  seg($('seg-job'), JOBS.map((j) => ({ v: j.id, label: j.name })), JOBS[0].id, syncJob);
  syncJob(JOBS[0].id);
  $('in-partner').innerHTML = '<option value="">單身</option>' + PARTNERS.map((n) => `<option value="${esc(n)}">女友: ${esc(n)}</option>`).join('');

  const urlSeed = new URLSearchParams(location.search).get('seed');
  $('in-seed').value = urlSeed || randomSeed();
  $('seed-re').onclick = () => { $('in-seed').value = randomSeed(); };

  $('start-form').onsubmit = (e) => {
    e.preventDefault();
    S = newGame({
      name: $('in-name').value.trim() || '無名氏',
      number: $('in-number').value.trim(),
      pos1: $('seg-pos1').dataset.value, pos2: $('seg-pos2').dataset.value,
      jobId: $('seg-job').dataset.value,
      partner: $('in-partner').value || null,
    }, $('in-seed').value.trim() || randomSeed());
    enterGame();
  };

  const saved = load();
  if (saved) {
    $('btn-continue').hidden = false;
    $('btn-continue').textContent = `繼續: ${saved.p.name} (${saved.p.age} 歲)`;
    $('btn-continue').onclick = () => { S = saved; enterGame(); };
  }
}

function enterGame() {
  $('start').hidden = true;
  $('app').hidden = false;
  $('log').innerHTML = '';
  shown = 0;
  pause = null;
  render();
  requestAnimationFrame(() => { $('log').scrollTop = $('log').scrollHeight; });
}

/* ========== 記分板 ========== */
const yearOf = (y) => S.startYear + y - 1;

function renderBoard() {
  const p = S.p, w = warLine(S.career.stats);
  $('bd-jersey').textContent = p.number || '?';
  $('bd-name').textContent = p.name;
  const role = { TW: '二刀流', P: '投手', F: '野手' }[p.role] || '';
  const chips = [`<span class="chip">${SHORT_POS[p.pos1] || posName(p.pos1)}</span>`, `<span class="chip hl">${role}</span>`];
  if (p.shuoshuo) chips.push('<span class="chip bad">說說哥</span>');
  $('bd-role').innerHTML = chips.join('');
  const ended = S.phase === 'ended';
  $('bd-team').innerHTML = `<span class="lbl">${esc(jobOf(p).name)}</span><span class="row"><span class="nm">${TEAM.name}</span><span class="badge">${ended ? '引退' : `第 ${S.year} 年`}</span></span>`;
  $('bd-age').textContent = p.age;
  $('bd-year').textContent = yearOf(S.year);
  $('bd-war').textContent = w.avg.toFixed(1);
  $('bd-budget').textContent = p.budget >= 10000 ? `${(p.budget / 10000).toFixed(1)}萬` : p.budget.toLocaleString();
  if ($('board').classList.contains('detail-open')) renderDetail();
}

// 狀態條. marks = 門檻 (低於第一個門檻會變紅)
const meter = (k, v, cls = '', marks = []) => `<div class="meter ${cls} ${marks.length ? (v < marks[0] ? 'warn' : '') : v < 25 ? 'warn' : ''}"><span class="k">${k}</span><span class="bar"><i style="width:${v}%"></i>${marks.map((m) => `<em style="left:${m}%"></em>`).join('')}</span><span class="v">${v}</span></div>`;
const kv = (k, v) => `<div class="kv"><span class="k">${k}</span><span class="v">${v}</span></div>`;

function abHtml() {
  const p = S.p;
  const row = (k) => { const v = p.ab[k]; return `<div class="meter"><span class="k">${AB_NAMES[k]}</span><span class="bar"><i style="width:${((v - 20) / 60) * 100}%"></i></span><span class="v g g-${grade(v)}">${v}</span></div>`; };
  return `<div class="sec-h">投球 ${grade(pitchOvr(p))}</div><div class="abgrid">${['vel', 'ctl', 'brk', 'sta'].map(row).join('')}</div>
    <div class="sec-h">打擊 ${grade(batOvr(p))} · 守備 ${grade(fieldOvr(p))}</div><div class="abgrid">${['con', 'pow', 'eye', 'spd', 'fld', 'arm'].map(row).join('')}</div>`;
}

function lifeHtml() {
  const p = S.p, pt = p.partner;
  const gloves = p.gear.filter((g) => g.type === 'glove'), bats = p.gear.filter((g) => g.type === 'bat');
  const best = (arr) => (arr.length ? GRADES[Math.max(...arr.map((g) => g.grade))] : '無');
  const love = pt ? `${pt.married ? '💍 老婆' : '💕 女友'} ${esc(pt.name)}${pt.married && pt.aff < 20 ? ' (冷戰中)' : ''}` : p.divorced ? '離婚, 單身' : '單身';
  const chronic = p.injuries.filter((x) => x.chronic).map((x) => x.name);
  const unpaid = p.promises + (p.promisesOld || 0);
  return `<div class="sec-h">人生</div>
    ${meter('球技', skillOf(p), 'skill')}${meter('心情', p.mood)}${meter('事業', p.career)}${meter('隊友感情', p.rapport, '', [THRESH.rap1])}${pt ? meter('感情', pt.aff, 'love', [THRESH.aff1, THRESH.aff2]) : ''}
    <p class="thresh-note">隊友感情 &lt; ${THRESH.rap1}, 感情 &lt; ${THRESH.aff1}: 這季可能影響練球或比賽. 感情 &lt; ${THRESH.aff2}: 整季禁足.</p>
    <div class="sec-h">生活</div>
    ${kv('感情', love)}
    ${p.kids.length ? kv('小孩', `${p.kids.length} 個`) : ''}
    ${(p.runners || []).length ? kv('🏃 跑友', esc(p.runners.join(', '))) : ''}
    ${p.threads ? kv('🧵 Threads 公審', `<span class="bad">${p.threads} 次</span>`) : ''}
    ${kv('棒球預算', `${p.budget.toLocaleString()} 元`)}
    ${kv('🧤 手套', `${gloves.length} 個 (最高 ${best(gloves)})`)}
    ${kv('🏏 球棒', `${bats.length} 支 (最高 ${best(bats)})`)}
    ${chronic.length ? kv('🩹 舊傷', `<span class="bad">${chronic.join(', ')}</span>`) : ''}
    ${p.shuoshuo ? kv('🗣️', '<span class="bad">說說哥 (被隊友唾棄)</span>') : unpaid ? kv('📱 喊 "買" 未兌現', `${unpaid} 次 (累計 ${p.shuoCount})`) : ''}
    ${p.vibe ? kv('氣氛隊友指數', `<span class="bad">${p.vibe}</span>`) : ''}`;
}

function careerHtml() {
  const st = S.career.stats, w = warLine(st);
  return `<div class="sec-h">生涯成績</div>
    ${kv('打擊', `${fmt3(avg(st))}, ${st.h} 安 ${st.hr} 轟 ${st.rbi} 打點`)}
    ${kv('投球', `${ipText(st.outs)} 局 ${st.w} 勝 防禦率 ${era(st).toFixed(2)}`)}
    ${kv('WAR', `投 ${w.pit.toFixed(1)} / 野 ${w.bat.toFixed(1)} / 平均 ${w.avg.toFixed(1)}`)}
    ${kv('冠軍 / 練球', `${S.career.champs} 次 / ${S.career.practices} 次`)}
    ${S.career.seasons.length ? careerTable() : ''}`;
}

function renderDetail() {
  const tabs = [['ab', '能力'], ['life', '人生'], ['car', '生涯']];
  const body = detailTab === 'ab' ? abHtml() : detailTab === 'life' ? lifeHtml() : careerHtml();
  $('bd-detail').innerHTML = `<div class="bd-tabs">${tabs.map(([k, n]) => `<button class="bd-tab ${k === detailTab ? 'on' : ''}" data-t="${k}">${n}</button>`).join('')}</div>${body}`;
  $('bd-detail').querySelectorAll('.bd-tab').forEach((b) => (b.onclick = () => { detailTab = b.dataset.t; renderDetail(); }));
}

function renderSide() {
  $('side-status').innerHTML = lifeHtml() + abHtml();
}

/* ========== 生涯時間軸 ========== */
function renderTimeline() {
  const yrs = [];
  for (let y = 1; y <= S.year; y++) {
    const ss = S.career.seasons[y - 1];
    yrs.push({ y, now: y === S.year && S.phase !== 'ended', champ: ss && ss.finish === '冠軍', fin: ss ? ss.finish : '' });
  }
  $('tl-list').innerHTML = yrs.map((t) => `<button class="tl-item ${t.now ? 'now' : ''}" data-y="${t.y}"><span class="dot"></span><span class="t">${yearOf(t.y)} · ${START_AGE + t.y - 1} 歲${t.fin ? ` · <b>${t.fin}</b>` : ''}</span></button>`).join('');
  $('tl-strip').innerHTML = yrs.map((t) => `<button class="tl-chip ${t.now ? 'now' : ''} ${t.champ ? 'champ' : ''}" data-y="${t.y}">${yearOf(t.y)}</button>`).join('');
  $('tl-seed').textContent = S.seed;
  document.querySelectorAll('[data-y]').forEach((b) => (b.onclick = () => {
    const blk = $(`yr-${b.dataset.y}`);
    if (!blk) return;
    blk.classList.remove('collapsed');
    blk.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  $('tl-strip').querySelector('.now')?.scrollIntoView({ block: 'nearest', inline: 'end' });
}

/* ========== 紀錄: 依年份分段, 同一段的紀錄合成一張卡片 ========== */
const GOLD = ['入隊', '賽季', '引退'];
function yearBlock(y) {
  let blk = $(`yr-${y}`);
  if (blk) return blk;
  // 新的一年: 把前面的年份收起來
  $('log').querySelectorAll('.yr-block').forEach((b) => b.classList.add('collapsed'));
  blk = document.createElement('section');
  blk.className = 'yr-block';
  blk.id = `yr-${y}`;
  blk.innerHTML = `<div class="yr-head"><span class="caret"></span>${yearOf(y)} 年 · ${START_AGE + y - 1} 歲 · 第 ${y} 年</div><div class="yr-body"></div>`;
  blk.firstChild.onclick = () => blk.classList.toggle('collapsed');
  $('log').appendChild(blk);
  return blk;
}

function renderLog() {
  if (shown > S.log.length) { $('log').innerHTML = ''; shown = 0; }
  for (let i = shown; i < S.log.length; i++) {
    const l = S.log[i];
    const body = yearBlock(l.year).querySelector('.yr-body');
    let card = body.lastElementChild;
    const g = l.g || '紀錄';
    if (!card || card.dataset.g !== g) {
      card = document.createElement('div');
      card.className = `card ${GOLD.includes(g) ? 'gold' : g === '感情與家庭' ? 'love' : ''}`;
      card.dataset.g = g;
      card.innerHTML = `<h4>${esc(g)}</h4>`;
      body.appendChild(card);
    }
    const ln = document.createElement('div');
    ln.className = `ln t-${l.type}${l.big ? ' big' : ''}`;
    ln.textContent = l.text;
    card.appendChild(ln);
  }
  // 結算卡
  if (S.phase === 'ended' && !$('ending')) $('log').insertAdjacentHTML('beforeend', endingHtml());
  shown = S.log.length;
}

/* ========== 操作區 ========== */
function renderAct() {
  const box = $('act'), pr = S.prompt;
  // 每個新的決定都從操作區最上面開始顯示
  $('act-side').scrollTop = 0; box.scrollTop = 0;
  if (pause) return renderPause();
  if (S.phase === 'ended') return renderEndAct();
  if (!pr) { box.innerHTML = ''; return; }
  if (pr.type === 'alloc') return renderAlloc();
  const [cat, title] = pr.title.startsWith('事件｜') ? (() => { const x = pr.title.split('｜'); return [`事件 · ${x[1]}`, x[2]]; })() : ['', pr.title];
  box.innerHTML = `
    ${cat ? `<span class="act-cat">${esc(cat)}</span>` : ''}
    <div class="act-title">${esc(title)}</div>
    ${pr.text ? `<p class="act-text">${esc(pr.text)}</p>` : ''}
    ${pr.options.map((o, i) => `<button class="btn" data-i="${i}" ${o.disabled ? 'disabled' : ''}>${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('')}`;
  box.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => act(() => answer(S, +b.dataset.i))));
}

// 重大事件: 操作區先顯示發生了什麼, 等一下才能按繼續
function renderPause() {
  const box = $('act');
  box.innerHTML = `
    <span class="act-cat">重大事件</span>
    <div class="act-title">⚠️ 先停一下</div>
    <div class="pause-list">${pause.map((l) => `<div class="ln t-${l.type}">${esc(l.text)}</div>`).join('')}</div>
    <button class="btn main" id="b-ack" disabled>知道了, 繼續</button>`;
  $('act-side').classList.remove('flash');
  void $('act-side').offsetWidth; // 重新觸發動畫
  $('act-side').classList.add('flash');
  setTimeout(() => { const b = $('b-ack'); if (b) b.disabled = false; }, 900);
  $('b-ack').onclick = () => { pause = null; renderAct(); };
}

let selDie = 0;
function renderAlloc() {
  const p = S.p, pr = S.prompt;
  const left = pr.dice.filter((d) => !d.used);
  if (!pr.dice[selDie] || pr.dice[selDie].used) selDie = pr.dice.findIndex((d) => !d.used);
  const sel = pr.dice[selDie];
  $('act').innerHTML = `
    <div class="act-title">🎲 分配練球骰</div>
    <p class="pool">${left.length ? `點一顆骰, 再點能力 · 剩 ${left.length} 顆` : '骰子都分配完了!'}</p>
    <div id="dice">${pr.dice.map((d, i) => {
      const bonus = d.label !== '骰';
      return `<button class="die ${bonus ? 'bonus' : ''} ${d.v === 6 && !bonus ? 'six' : ''} ${i === selDie ? 'active' : ''} ${d.used ? 'used' : ''}" data-d="${i}" ${d.used ? 'disabled' : ''} title="${bonus ? '事件加練' : '練球骰'} ${d.v} 點">${bonus ? '+' + d.v : d.v}</button>`;
    }).join('')}</div>
    <div id="al-rows">${pr.keys.map((k) => {
      const v = p.ab[k], cost = abCost(v, k), carry = (p.carry && p.carry[k]) || 0;
      const can = sel && !sel.used && v < AB_MAX;
      const gain = can ? previewGain(p, k, sel.v) : 0;
      const w = ((v - 20) / 60) * 100, gw = (gain / 60) * 100;
      return `<button class="abrow" data-k="${k}" ${can ? '' : 'disabled'}>
        <span class="nm">${AB_NAMES[k]}</span>
        <span class="bar"><i style="width:${w}%"></i>${gain ? `<s style="left:${w}%;width:${gw}%"></s>` : ''}</span>
        <span class="val"><span class="g g-${grade(v)}">${v}</span>${gain ? ` <b>+${gain}</b>` : ''} <small>${carry}/${cost}</small></span>
      </button>`;
    }).join('')}</div>
    <div class="row2"><button class="btn" id="al-auto" ${left.length ? '' : 'disabled'}>幫我分配</button><button class="btn main" id="al-done">完成${left.length ? ' (剩下自動)' : ''}</button></div>`;
  $('act').querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { selDie = +b.dataset.d; renderAlloc(); }));
  $('act').querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { allocDie(S, selDie, b.dataset.k); save(); renderBoard(); renderLog(); renderSide(); renderAlloc(); scrollLog(); }));
  $('al-auto').onclick = () => { autoAlloc(S); save(); renderBoard(); renderLog(); renderSide(); renderAlloc(); scrollLog(); };
  $('al-done').onclick = () => act(() => finishAlloc(S));
}

// 預覽: 這顆骰加到這項能力會升幾級
function previewGain(p, k, v) {
  let cur = p.ab[k], bud = v + ((p.carry && p.carry[k]) || 0);
  while (cur < AB_MAX && bud >= abCost(cur, k)) { bud -= abCost(cur, k); cur++; }
  return cur - p.ab[k];
}

/* ========== 引退結算 ========== */
function endingHtml() {
  const f = S.final, st = S.career.stats, w = f.war;
  const row = (label, v) => `<tr><td>${label}</td><td class="${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}</td></tr>`;
  return `<div class="card gold" id="ending">
    <h4>${esc(S.p.name)} 的棒球人生</h4>
    <p class="muted">${esc(S.retireReason || '')}. 在${TEAM.name}打了 ${S.career.seasons.length} 季.</p>
    <div class="score"><span>人生總分</span><b>${f.total}</b></div>
    <div class="titles">${S.titles.map((t) => `<span class="chip hl">${esc(t)}</span>`).join('')}</div>
    <div class="end-grid">
      <div><h5>⚾ 場上</h5>打擊率 ${fmt3(avg(st))}, ${st.h} 安 ${st.hr} 轟 ${st.rbi} 打點<br>投球 ${ipText(st.outs)} 局, ${st.w} 勝 ${st.l} 敗, 防禦率 ${era(st).toFixed(2)}<br><b>WAR 投 ${w.pit.toFixed(1)} / 野 ${w.bat.toFixed(1)} / 平均 ${w.avg.toFixed(1)}</b><br>冠軍 ${S.career.champs} 次, 獎項 ${S.career.awards.length} 座</div>
      <div><h5>🧤 裝備</h5>手套 ${f.gloves} 個 (最高 ${f.bestGlove})<br>球棒 ${f.bats} 支 (最高 ${f.bestBat})<br>總共花了 ${f.gearSpent.toLocaleString()} 元</div>
      <div><h5>💍 家庭</h5>${esc(f.family)}</div>
      <div><h5>🩹 身體</h5>${esc(f.injuryText)}</div>
    </div>
    <table>${row('場上表現', f.parts.field)}${row('裝備收藏', f.parts.gear)}${row('家庭', f.parts.family)}${row('隊友評價', f.parts.team)}${row('身體狀況', f.parts.body)}</table>
  </div>`;
}

function renderEndAct() {
  const url = `${location.origin}${location.pathname}?seed=${encodeURIComponent(S.seed)}`;
  $('act').innerHTML = `
    <div class="act-title">👋 引退了. 人生總分 ${S.final.total}</div>
    <button class="btn main" id="b-share">📋 複製成績貼到 LINE 群</button>
    <div class="row2"><button class="btn" id="b-career">📜 生涯年表</button><button class="btn" id="b-again">🔄 再活一次</button></div>`;
  $('b-share').onclick = async () => {
    const txt = shareText(S, url);
    try { await navigator.clipboard.writeText(txt); $('b-share').textContent = '✅ 已複製!'; } catch (e) { prompt('複製下面的文字:', txt); }
  };
  $('b-career').onclick = () => showInfo(`<h3>生涯年表</h3>${careerTable()}`);
  $('b-again').onclick = restart;
}

function careerTable() {
  const rows = S.career.seasons.map((y) => `<tr><td>${y.year}</td><td>${y.age}</td><td>${ROLES.find((r) => r.id === y.role)?.name || ''}</td><td>${y.attended}</td><td>${fmt3(avg(y.stats))}</td><td>${y.stats.hr}</td><td>${ipText(y.stats.outs)}</td><td>${y.stats.outs ? era(y.stats).toFixed(2) : '-'}</td><td>${y.war.pit.toFixed(1)}</td><td>${y.war.bat.toFixed(1)}</td><td>${y.war.avg.toFixed(1)}</td><td>${y.finish}</td><td>${y.awards.map(esc).join(', ')}</td></tr>`).join('');
  return `<div class="table-wrap"><table><tr><th>年</th><th>歲</th><th>定位</th><th>練球</th><th>打擊率</th><th>轟</th><th>局數</th><th>防禦率</th><th>投WAR</th><th>野WAR</th><th>均WAR</th><th>名次</th><th>獎項</th></tr>${rows}</table></div>`;
}

/* ========== 主繪製 ========== */
function render() {
  renderBoard();
  renderTimeline();
  renderLog();
  renderSide();
  renderAct();
  $('menu-seed').textContent = `種子碼: ${S.seed}`;
}

// 紀錄區自己捲動: 有新紀錄就捲到最下面, 操作區不動
function scrollLog() {
  const el = $('log');
  requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
}

function act(fn) {
  const before = S.log.length;
  fn();
  const bigs = S.log.slice(before).filter((l) => l.big);
  if (bigs.length) pause = bigs;
  save();
  render();
  if (S.log.length > before) scrollLog();
}

function restart() {
  localStorage.removeItem(SAVE_KEY);
  location.href = location.pathname;
}

function showInfo(html) {
  $('info-body').innerHTML = html;
  if ($('menu').open) $('menu').close();
  $('info-dialog').showModal();
}

/* ========== 選單 ========== */
function initMenu() {
  $('btn-menu').onclick = () => $('menu').showModal();
  $('m-close').onclick = () => $('menu').close();
  $('info-close').onclick = () => $('info-dialog').close();
  $('bd-more').onclick = () => {
    const open = $('board').classList.toggle('detail-open');
    $('bd-more').setAttribute('aria-expanded', open);
    if (open) renderDetail();
  };
  $('m-standings').onclick = () => {
    const last = S.lastTable;
    if (!last) return showInfo('<p>還沒打完第一季喔.</p>');
    const rows = Object.entries(last).map(([n, r]) => ({ n, ...r })).sort((a, b) => b.w - a.w);
    showInfo(`<h3>${LEAGUE.name} (最近一季)</h3><table><tr><th>隊伍</th><th>勝</th><th>敗</th><th>和</th></tr>${rows.map((r) => `<tr class="${r.n === TEAM.name ? 'us' : ''}"><td>${esc(r.n)}</td><td>${r.w}</td><td>${r.l}</td><td>${r.t}</td></tr>`).join('')}</table>`);
  };
  $('m-career').onclick = () => showInfo(S.career.seasons.length ? `<h3>生涯年表</h3>${careerTable()}` : '<p>還沒打完第一季喔.</p>');
  $('m-gear').onclick = () => {
    const rows = S.p.gear.map((g) => `<tr><td>${g.year}</td><td>${GEAR[g.type].name}</td><td>${esc(g.brand)} ${esc(g.model)}</td><td>${GRADES[g.grade]}</td><td>${g.from === 'lottery' ? '尾牙抽中' : g.price.toLocaleString()}</td></tr>`).join('');
    showInfo(S.p.gear.length ? `<h3>裝備收藏</h3><div class="table-wrap"><table><tr><th>年</th><th>種類</th><th>品項</th><th>等級</th><th>價格</th></tr>${rows}</table></div>` : '<p>還沒有任何裝備. 運動用品店每年開一次.</p>');
  };
  $('m-retire').onclick = () => {
    if (S.phase === 'ended') return $('menu').close();
    if (confirm('確定要現在就引退嗎? (今年的成績不會列入)')) { $('menu').close(); act(() => retire(S, '自己宣布引退')); }
  };
  $('m-new').onclick = () => { if (confirm('確定要放棄目前的進度嗎?')) restart(); };
}

initStart();
initMenu();
