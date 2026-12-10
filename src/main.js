// 網頁介面: 把遊戲狀態畫到畫面上, 把玩家的點擊交給 engine/game.js
import { TEAM, LEAGUE } from './data/team.js';
import { JOBS, POSITIONS, ROLES } from './data/jobs.js';
import { PARTNERS } from './data/partners.js';
import { GEAR, GRADES } from './data/gear.js';
import { randomSeed } from './core/rng.js';
import { newGame, answer, allocDie, autoAlloc, finishAlloc, DIE_FACE, retire, jobOf, posName, shareText, SAVE_VERSION } from './engine/game.js';
import { AB_NAMES, abCost, grade, pitchOvr, batOvr, fieldOvr, AB_MAX } from './engine/player.js';
import { avg, era, ipText, fmt3 } from './engine/match.js';
import { warLine } from './engine/war.js';

const SAVE_KEY = 'pangkiulife-save-v2';
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let S = null;
let shown = 0;

/* ========== 存檔 ========== */
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* 忽略 */ } }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    return s && s.v === SAVE_VERSION && s.phase !== 'ended' ? s : null;
  } catch (e) { return null; }
}

/* ========== 開始畫面 ========== */
function initStart() {
  $('start-sub').textContent = `${TEAM.city}${TEAM.name} 棒球人生模擬器`;
  const posOpts = POSITIONS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
  $('in-pos1').innerHTML = posOpts;
  $('in-pos2').innerHTML = posOpts;
  $('in-pos1').value = 'SS';
  $('in-pos2').value = '2B';
  $('in-job').innerHTML = JOBS.map((j) => `<option value="${j.id}">${j.name}</option>`).join('');
  $('in-partner').innerHTML = '<option value="">單身</option>' + PARTNERS.map((n) => `<option value="${esc(n)}">女友: ${esc(n)}</option>`).join('');
  const syncJob = () => { $('job-desc').textContent = `${jobOf({ jobId: $('in-job').value }).desc}. (職業不影響預算, 只影響能不能去練球)`; };
  $('in-job').onchange = syncJob;
  syncJob();

  const urlSeed = new URLSearchParams(location.search).get('seed');
  if (urlSeed) { $('in-seed').value = urlSeed; $('in-seed').closest('details').open = true; }

  $('start-form').onsubmit = (e) => {
    e.preventDefault();
    S = newGame({
      name: $('in-name').value.trim() || '無名氏',
      number: $('in-number').value.trim(),
      pos1: $('in-pos1').value, pos2: $('in-pos2').value,
      jobId: $('in-job').value,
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
  $('game').hidden = false;
  $('log').innerHTML = '';
  shown = 0;
  render();
}

/* ========== 狀態面板 ========== */
const bar = (label, v) => `<div class="bar ${v < 25 ? 'warn' : ''}"><span>${label}</span><div class="track"><i style="width:${v}%"></i></div><b>${v}</b></div>`;

function renderStatus() {
  const p = S.p;
  const ab = (k) => { const v = p.ab[k], g = grade(v); return `<div class="ab"><span>${AB_NAMES[k]}</span><b class="g g-${g}">${g}</b><small>${v}</small></div>`; };
  const gloves = p.gear.filter((g) => g.type === 'glove'), bats = p.gear.filter((g) => g.type === 'bat');
  const best = (arr) => (arr.length ? GRADES[Math.max(...arr.map((g) => g.grade))] : '無');
  const pt = p.partner;
  const love = pt ? `${pt.married ? '💍 老婆' : '💕 女友'}: ${esc(pt.name)}` : '單身';
  const kids = p.kids.length ? ` · 👶 ${p.kids.length} 個孩子` : '';
  const chronic = p.injuries.filter((x) => x.chronic).map((x) => x.name);
  const role = ROLES.find((r) => r.id === p.role)?.name || '';
  const st = S.career.stats, w = warLine(st);

  $('status').innerHTML = `
    <div class="card me">
      <div class="jersey">${esc(p.number || '?')}</div>
      <div>
        <h2>${esc(p.name)}</h2>
        <p>${p.age} 歲 · ${jobOf(p).name} · ${role}</p>
        <p class="muted">守位: ${posName(p.pos1)} / ${posName(p.pos2)}</p>
        <p class="muted">投球 <b>${grade(pitchOvr(p))}</b> · 打擊 <b>${grade(batOvr(p))}</b> · 守備 <b>${grade(fieldOvr(p))}</b></p>
      </div>
    </div>
    <div class="card">
      <h3>人生</h3>
      ${bar('心情', p.mood)}
      ${bar('事業', p.career)}
      ${bar('隊友', p.rapport)}
      ${pt ? bar('感情', pt.aff) : ''}
      <p class="life-line">${love}${kids}</p>
      ${chronic.length ? `<p class="life-line bad">🩹 ${chronic.join(', ')}</p>` : ''}
      ${p.shuoshuo ? '<p class="life-line bad">🗣️ 說說哥 (被隊友唾棄)</p>' : p.promises ? `<p class="life-line">📱 群組喊 "買" 未兌現: ${p.promises} 次 (累計 ${p.shuoCount})</p>` : ''}
      <div class="money">💰 棒球預算 ${p.budget.toLocaleString()} 元</div>
      <p class="life-line">🧤 手套 ${gloves.length} (最高 ${best(gloves)}) · 🏏 球棒 ${bats.length} (最高 ${best(bats)})</p>
    </div>
    <div class="card"><h3>投球</h3><div class="abs">${['vel', 'ctl', 'brk', 'sta'].map(ab).join('')}</div></div>
    <div class="card"><h3>打擊 & 守備</h3><div class="abs">${['con', 'pow', 'eye', 'spd', 'fld', 'arm'].map(ab).join('')}</div></div>
    <div class="card"><h3>生涯成績</h3><p class="stat-line">
      打擊率 ${fmt3(avg(st))} · ${st.h} 安 ${st.hr} 轟 ${st.rbi} 打點<br>
      投球 ${ipText(st.outs)} 局 · ${st.w} 勝 · 防禦率 ${era(st).toFixed(2)}<br>
      WAR 投 ${w.pit.toFixed(1)} / 野 ${w.bat.toFixed(1)} / 平均 ${w.avg.toFixed(1)}<br>
      冠軍 ${S.career.champs} 次 · 練球 ${S.career.practices} 次</p></div>
  `;
}

function renderTop() {
  $('tb-team').textContent = `${TEAM.city}${TEAM.name}`;
  const yr = S.startYear + S.year - 1;
  $('tb-info').textContent = S.phase === 'ended' ? '已引退' : `${yr} 年 · ${S.p.age} 歲 · 第 ${S.year} 季`;
}

function renderLog() {
  const box = $('log');
  if (shown > S.log.length) { box.innerHTML = ''; shown = 0; }
  for (let i = shown; i < S.log.length; i++) {
    const l = S.log[i];
    const div = document.createElement('div');
    div.className = `entry t-${l.type} new`;
    div.textContent = l.text;
    box.appendChild(div);
  }
  shown = S.log.length;
  box.scrollTop = box.scrollHeight;
}

/* ========== 行動區 ========== */
function renderActions() {
  const box = $('actions');
  const pr = S.prompt;
  if (S.phase === 'ended') return renderEnding();
  if (!pr) { box.innerHTML = ''; return; }
  if (pr.type === 'alloc') return renderAlloc();
  box.innerHTML = `
    <div class="event"><h3>${esc(pr.title)}</h3>${pr.text ? `<p>${esc(pr.text)}</p>` : ''}
      <div class="choices">${pr.options.map((o, i) => `
        <button data-i="${i}" ${o.disabled ? 'disabled' : ''}><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('')}
      </div>
    </div>`;
  box.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => act(() => answer(S, +b.dataset.i))));
}

let selDie = 0;
function renderAlloc() {
  const p = S.p, pr = S.prompt, keys = pr.keys;
  const left = pr.dice.filter((d) => !d.used);
  if (!pr.dice[selDie] || pr.dice[selDie].used) selDie = pr.dice.findIndex((d) => !d.used);
  const sel = pr.dice[selDie];
  $('actions').innerHTML = `
    <div class="event"><h3>🎲 分配練球骰</h3>
      <p>${left.length ? `先點一顆骰, 再點要加的能力. 整顆骰的點數會加到同一項能力 (和原作一樣). 能力越高升級越貴, 不滿一級的點數會存在進度槽.` : '骰子都分配完了!'}</p>
      <div class="dice">${pr.dice.map((d, i) => `
        <button class="die ${i === selDie ? 'on' : ''} ${d.used ? 'used' : ''}" data-d="${i}" ${d.used ? 'disabled' : ''} title="${d.label} ${d.v} 點">
          <b>${d.label === '骰' ? DIE_FACE[d.v] : '+' + d.v}</b><small>${d.used ? AB_NAMES[d.used] : d.label === '骰' ? d.v + ' 點' : '加練'}</small>
        </button>`).join('')}
      </div>
      <div class="alloc">${keys.map((k) => {
        const cost = abCost(p.ab[k], k), carry = (p.carry && p.carry[k]) || 0;
        const can = sel && !sel.used && p.ab[k] < AB_MAX;
        const gain = can ? previewGain(p, k, sel.v) : 0;
        return `<button data-k="${k}" ${can ? '' : 'disabled'}><span>${AB_NAMES[k]}</span><b class="g g-${grade(p.ab[k])}">${p.ab[k]}</b><small>進度 ${carry}/${cost}${gain ? ` · <em>+${gain}</em>` : ''}</small></button>`;
      }).join('')}</div>
      <div class="btns"><button id="al-auto" ${left.length ? '' : 'disabled'}>幫我分配剩下的骰</button><button class="primary" id="al-done">完成${left.length ? ' (剩下的骰自動分配)' : ''}</button></div>
    </div>`;
  $('actions').querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { selDie = +b.dataset.d; renderAlloc(); }));
  $('actions').querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { allocDie(S, selDie, b.dataset.k); save(); renderStatus(); renderLog(); renderAlloc(); }));
  $('al-auto').onclick = () => { autoAlloc(S); save(); renderStatus(); renderLog(); renderAlloc(); };
  $('al-done').onclick = () => act(() => finishAlloc(S));
}

// 預覽: 這顆骰加到這項能力會升幾級
function previewGain(p, k, v) {
  let cur = p.ab[k], bud = v + ((p.carry && p.carry[k]) || 0);
  while (cur < AB_MAX && bud >= abCost(cur, k)) { bud -= abCost(cur, k); cur++; }
  return cur - p.ab[k];
}

function renderEnding() {
  const f = S.final, st = S.career.stats, w = f.war;
  const url = `${location.origin}${location.pathname}?seed=${encodeURIComponent(S.seed)}`;
  const row = (label, v) => `<tr><td>${label}</td><td class="num ${v < 0 ? 'bad' : ''}">${v > 0 ? '+' : ''}${v}</td></tr>`;
  $('actions').innerHTML = `
    <div class="event ending">
      <h3>👋 ${esc(S.p.name)} 的棒球人生</h3>
      <p class="muted">${esc(S.retireReason || '')}. 在${TEAM.name}打了 ${S.career.seasons.length} 季.</p>
      <div class="score"><span>人生總分</span><b>${f.total}</b></div>
      <p class="titles">${S.titles.map((t) => `<span>${esc(t)}</span>`).join('')}</p>
      <div class="end-grid">
        <div>
          <h4>⚾ 場上</h4>
          <p>打擊率 ${fmt3(avg(st))}, ${st.h} 安 ${st.hr} 轟 ${st.rbi} 打點 ${st.sb} 盜<br>
          投球 ${ipText(st.outs)} 局, ${st.w} 勝 ${st.l} 敗 ${st.sv} 救援, 防禦率 ${era(st).toFixed(2)}<br>
          <b>WAR 投手 ${w.pit.toFixed(1)} / 野手 ${w.bat.toFixed(1)} / 平均 ${w.avg.toFixed(1)}</b><br>
          冠軍 ${S.career.champs} 次, 獎項 ${S.career.awards.length} 座</p>
        </div>
        <div>
          <h4>🧤 裝備</h4>
          <p>手套 ${f.gloves} 個 (最高 ${f.bestGlove})<br>球棒 ${f.bats} 支 (最高 ${f.bestBat})<br>總共花了 ${f.gearSpent.toLocaleString()} 元</p>
        </div>
        <div>
          <h4>💍 家庭</h4>
          <p>${esc(f.family)}</p>
        </div>
        <div>
          <h4>🩹 身體</h4>
          <p>${esc(f.injuryText)}</p>
        </div>
      </div>
      <table class="breakdown">${row('場上表現', f.parts.field)}${row('裝備收藏', f.parts.gear)}${row('家庭', f.parts.family)}${row('隊友評價', f.parts.team)}${row('身體狀況', f.parts.body)}</table>
      ${careerTable()}
      <div class="btns">
        <button class="primary" id="b-share">📋 複製成績貼到 LINE 群</button>
        <button id="b-again">🔄 再活一次</button>
      </div>
    </div>`;
  $('b-share').onclick = async () => {
    const txt = shareText(S, url);
    try { await navigator.clipboard.writeText(txt); $('b-share').textContent = '✅ 已複製!'; } catch (e) { prompt('複製下面的文字:', txt); }
  };
  $('b-again').onclick = restart;
}

function careerTable() {
  const rows = S.career.seasons.map((y) => `<tr><td>${y.year}</td><td>${y.age}</td><td>${ROLES.find((r) => r.id === y.role)?.name || ''}</td><td>${y.attended}</td><td>${fmt3(avg(y.stats))}</td><td>${y.stats.hr}</td><td>${ipText(y.stats.outs)}</td><td>${y.stats.outs ? era(y.stats).toFixed(2) : '-'}</td><td>${y.war.pit.toFixed(1)}</td><td>${y.war.bat.toFixed(1)}</td><td>${y.war.avg.toFixed(1)}</td><td>${y.finish}</td><td>${y.awards.map(esc).join('<br>')}</td></tr>`).join('');
  return `<div class="table-wrap"><table class="career"><tr><th>年</th><th>歲</th><th>定位</th><th>練球</th><th>打擊率</th><th>轟</th><th>局數</th><th>防禦率</th><th>投WAR</th><th>野WAR</th><th>均WAR</th><th>名次</th><th>獎項</th></tr>${rows}</table></div>`;
}

function render() {
  renderTop();
  renderStatus();
  renderLog();
  renderActions();
  $('menu-seed').textContent = `種子碼: ${S.seed}`;
}

function act(fn) { fn(); save(); render(); }

function restart() {
  localStorage.removeItem(SAVE_KEY);
  location.href = location.pathname;
}

function showInfo(html) {
  $('info-body').innerHTML = html;
  $('menu').close();
  $('info-dialog').showModal();
}

/* ========== 選單 ========== */
function initMenu() {
  $('btn-menu').onclick = () => $('menu').showModal();
  $('m-close').onclick = () => $('menu').close();
  $('info-close').onclick = () => $('info-dialog').close();
  $('m-standings').onclick = () => {
    const last = S.lastTable;
    if (!last) return showInfo('<p>還沒打完第一季喔.</p>');
    const rows = Object.entries(last).map(([n, r]) => ({ n, ...r })).sort((a, b) => b.w - a.w);
    showInfo(`<h3>${LEAGUE.name} (最近一季)</h3><table class="standings"><tr><th>隊伍</th><th>勝</th><th>敗</th><th>和</th></tr>${rows.map((r) => `<tr class="${r.n === TEAM.name ? 'us' : ''}"><td>${esc(r.n)}</td><td>${r.w}</td><td>${r.l}</td><td>${r.t}</td></tr>`).join('')}</table>`);
  };
  $('m-career').onclick = () => showInfo(S.career.seasons.length ? `<h3>生涯年表</h3>${careerTable()}` : '<p>還沒打完第一季喔.</p>');
  $('m-gear').onclick = () => {
    const rows = S.p.gear.map((g) => `<tr><td>${g.year}</td><td>${GEAR[g.type].name}</td><td>${esc(g.brand)} ${esc(g.model)}</td><td>${GRADES[g.grade]}</td><td>${g.from === 'lottery' ? '尾牙抽中' : g.price.toLocaleString()}</td></tr>`).join('');
    showInfo(S.p.gear.length ? `<h3>裝備收藏</h3><div class="table-wrap"><table class="career"><tr><th>年</th><th>種類</th><th>品項</th><th>等級</th><th>價格</th></tr>${rows}</table></div>` : '<p>還沒有任何裝備. 運動用品店每年開一次.</p>');
  };
  $('m-retire').onclick = () => {
    if (S.phase === 'ended') return $('menu').close();
    if (confirm('確定要現在就引退嗎? (今年的成績不會列入)')) { $('menu').close(); act(() => retire(S, '自己宣布引退')); }
  };
  $('m-new').onclick = () => { if (confirm('確定要放棄目前的進度嗎?')) restart(); };
}

initStart();
initMenu();
