'use strict';

const BRANDS = [
  {name: 'Dein FoodCoach', color: '#f5b942'},
  {name: 'kurtsummermarketing', color: '#8b7bff'},
  {name: 'Fantastische Fakten Essen', color: '#3ddc97'},
  {name: 'GastroKICommunity', color: '#ff8a5b'},
  {name: 'Prompt Werk', color: '#4cc3ff'}
];
const NETWORKS = {
  instagram: {label: 'Instagram', color: '#e1306c'},
  facebook: {label: 'Facebook', color: '#1877f2'},
  tiktok: {label: 'TikTok', color: '#25f4ee'},
  youtube: {label: 'YouTube', color: '#ff3b30'}
};

const nf = new Intl.NumberFormat('de-DE');
const nf1 = new Intl.NumberFormat('de-DE', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const nfc = new Intl.NumberFormat('de-DE', {notation: 'compact', maximumFractionDigits: 1});
const fmt = (n) => (n == null ? '–' : nf.format(Math.round(n)));
const fmtBig = (n) => (n == null ? '–' : Math.abs(n) >= 1e6 ? nfc.format(n) : nf.format(Math.round(n)));
const signed = (n) => (n == null ? '–' : (n > 0 ? '+' : n < 0 ? '−' : '±') + nf.format(Math.abs(Math.round(n))));
const dayMs = 864e5;
const toDate = (s) => new Date(s + 'T00:00:00Z');
const iso = (d) => d.toISOString().slice(0, 10);
const deDate = (s) => toDate(s).toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC'});
const shortDate = (s) => toDate(s).toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', timeZone: 'UTC'});

const state = {data: null, days: 30, sort: {key: 'views', dir: -1}, tab: BRANDS[0].name, charts: {},
  brands: new Set(BRANDS.map((b) => b.name)), nets: new Set(Object.keys(NETWORKS))};

/* Kanal-Auswahl, im Browser gemerkt */
(function restoreSelection() {
  try {
    const s = JSON.parse(localStorage.getItem('sm-auswahl') || 'null');
    if (s && Array.isArray(s.brands) && Array.isArray(s.nets)) {
      state.brands = new Set(s.brands.filter((n) => BRANDS.some((b) => b.name === n)));
      state.nets = new Set(s.nets.filter((n) => n in NETWORKS));
    }
  } catch (e) { /* Auswahl einfach zurücksetzen */ }
})();
function saveSelection() {
  try { localStorage.setItem('sm-auswahl', JSON.stringify({brands: [...state.brands], nets: [...state.nets]})); } catch (e) { /* egal */ }
}
const isOn = (c) => state.brands.has(c.brand) && state.nets.has(c.network);
const activeChannels = () => state.data.channels.filter(isOn);
const activeBrands = () => BRANDS.filter((b) => state.brands.has(b.name) && state.data.channels.some((c) => c.brand === b.name && isOn(c)));

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.setAttribute('style', v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  kids.flat().forEach((c) => c != null && e.append(c.nodeType ? c : document.createTextNode(String(c))));
  return e;
}

function brandColor(name) { return (BRANDS.find((b) => b.name === name) || {color: '#999'}).color; }

/* Zeitfenster und Kennzahlen */
function lastDate() {
  let max = null;
  state.data.channels.forEach((c) => Object.keys(c.days || {}).forEach((d) => { if (!max || d > max) max = d; }));
  return max;
}
function windowDates(end, days, offset = 0) {
  const e = toDate(end).getTime() - offset * days * dayMs;
  const list = [];
  for (let i = days - 1; i >= 0; i--) list.push(iso(new Date(e - i * dayMs)));
  return list;
}
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);

function summarize(ch, dates) {
  const rows = dates.map((d) => (ch.days || {})[d]).filter(Boolean);
  const sum = (k) => rows.reduce((s, r) => s + (num(r[k]) || 0), 0);
  const has = (k) => rows.some((r) => num(r[k]) != null);
  let followers = null;
  for (let i = rows.length - 1; i >= 0 && followers == null; i--) if (num(rows[i].followers) > 0) followers = rows[i].followers;
  const net = has('gained') || has('lost') ? sum('gained') - sum('lost') : has('delta') ? sum('delta') : null;
  const views = has('views') ? sum('views') : null;
  const interactions = has('interactions') ? sum('interactions') : has('likes') || has('comments') ? sum('likes') + sum('comments') : null;
  const reach = has('reach') ? Math.round(sum('reach')) : null;
  return {
    key: ch.key, brand: ch.brand, network: ch.network, handle: ch.handle,
    label: ch.brand + ' · ' + NETWORKS[ch.network].label,
    covered: rows.length, followers, net, views, reach, interactions,
    pageViews: has('pageViews') ? sum('pageViews') : null,
    content: has('content') ? sum('content') : null,
    rate: views > 0 && interactions != null ? Math.round((interactions / views) * 1000) / 10 : null
  };
}
function total(list, k) {
  const vals = list.map((r) => r[k]).filter((v) => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
}

/* Zeichnen */
function renderAll() {
  const end = lastDate();
  if (!end) {
    document.getElementById('lede').textContent = 'Noch keine Daten vorhanden. Sobald der tägliche Abruf gelaufen ist, erscheinen hier die Zahlen.';
    return;
  }
  const dates = windowDates(end, state.days);
  const prev = windowDates(end, state.days, 1);
  renderPicker();
  const chans = activeChannels();
  if (!chans.length) { renderEmpty(); return; }
  document.querySelectorAll('.hide-when-empty').forEach((x) => { x.hidden = false; });
  const cur = chans.map((c) => summarize(c, dates));
  const before = chans.map((c) => summarize(c, prev));
  const prevCovered = before.reduce((s, r) => s + r.covered, 0) >= cur.reduce((s, r) => s + r.covered, 0) * 0.6;

  document.getElementById('range').textContent = deDate(dates[0]) + ' – ' + deDate(end);
  const up = state.data.updated ? new Date(state.data.updated) : null;
  document.getElementById('updated').textContent = up ? 'Aktualisiert: ' + up.toLocaleString('de-DE', {dateStyle: 'medium', timeStyle: 'short'}) : '';

  renderLede(cur);
  renderKpis(cur, before, prevCovered);
  renderTrend(dates);
  renderShare(cur);
  renderFollowers(cur);
  renderBrands(cur);
  renderTable(cur);
  renderTabs();
  renderChannels(cur, dates);
  const errs = state.data.errors || [];
  const ep = document.getElementById('errors');
  ep.hidden = !errs.length;
  ep.textContent = errs.length ? 'Beim letzten Abruf fehlten einzelne Werte: ' + errs.slice(0, 6).join(' · ') + (errs.length > 6 ? ' …' : '') : '';
}

function renderLede(cur) {
  const lede = document.getElementById('lede');
  const views = total(cur, 'views');
  const net = total(cur, 'net');
  const top = cur.filter((r) => r.views != null).sort((a, b) => b.views - a.views)[0];
  lede.replaceChildren(
    'In den letzten ' + state.days + ' Tagen kamen ' + (cur.length === state.data.channels.length ? 'alle Kanäle' : 'die ' + cur.length + ' ausgewählten Kanäle') + ' zusammen auf ', el('b', {}, fmt(views)), ' Aufrufe und ',
    el('b', {}, signed(net)), ' Follower netto.',
    ...(top ? [' Spitzenreiter ist ', el('b', {}, top.label), ' mit ', el('b', {}, fmt(top.views)), ' Aufrufen.'] : [])
  );
}

function renderKpis(cur, before, prevCovered) {
  document.querySelectorAll('.kpi').forEach((card) => {
    const k = card.dataset.kpi;
    const v = total(cur, k);
    card.querySelector('.kpi-value').textContent = k === 'net' ? signed(v) : fmtBig(v);
    const d = card.querySelector('.kpi-delta');
    d.className = 'kpi-delta';
    d.textContent = '';
    if (!prevCovered) { d.textContent = 'Vergleich folgt, sobald genug Verlauf da ist'; return; }
    const p = total(before, k);
    if (k === 'followers') {
      // nur Kanäle vergleichen, die in beiden Zeiträumen eine Follower-Zahl haben
      const pairs = cur.map((r, i) => [r.followers, before[i].followers]).filter(([a, b]) => a != null && b != null);
      if (pairs.length) { const diff = pairs.reduce((s, [a, b]) => s + a - b, 0); d.textContent = signed(diff) + ' ggü. Vorzeitraum'; d.classList.add(diff >= 0 ? 'up' : 'down'); }
      return;
    }
    if (k === 'net') { if (p != null) d.textContent = 'Vorzeitraum: ' + signed(p); return; }
    if (v != null && p) {
      const pct = ((v - p) / p) * 100;
      d.textContent = (pct >= 0 ? '▲ +' : '▼ −') + nf1.format(Math.abs(pct)) + ' % ggü. Vorzeitraum';
      d.classList.add(pct >= 0 ? 'up' : 'down');
    }
  });
}

function chartDefaults() {
  Chart.defaults.color = '#9aa1bf';
  Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
  Chart.defaults.borderColor = '#2a3054';
  Chart.defaults.plugins.tooltip.backgroundColor = '#0d1020';
  Chart.defaults.plugins.tooltip.borderColor = '#2a3054';
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.callbacks.label = (ctx) => ' ' + (ctx.dataset.label ? ctx.dataset.label + ': ' : '') + fmt(ctx.parsed.y ?? ctx.parsed.x ?? ctx.parsed);
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.animation.duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600;
}
function makeChart(id, canvas, config) {
  if (state.charts[id]) state.charts[id].destroy();
  state.charts[id] = new Chart(canvas, config);
}
function gradient(canvas, color) {
  const g = canvas.getContext('2d').createLinearGradient(0, 0, 0, canvas.clientHeight || 300);
  g.addColorStop(0, color + '55');
  g.addColorStop(1, color + '00');
  return g;
}

function renderTrend(dates) {
  const canvas = document.getElementById('chartTrend');
  const datasets = activeBrands().map((b) => {
    const chans = activeChannels().filter((c) => c.brand === b.name);
    const data = dates.map((d) => {
      let s = null;
      chans.forEach((c) => { const v = num(((c.days || {})[d] || {}).views); if (v != null) s = (s || 0) + v; });
      return s;
    });
    return {label: b.name, data, borderColor: b.color, backgroundColor: gradient(canvas, b.color), fill: true, tension: 0, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2, spanGaps: true};
  });
  makeChart('trend', canvas, {
    type: 'line',
    data: {labels: dates.map(shortDate), datasets},
    options: {
      maintainAspectRatio: false, interaction: {mode: 'index', intersect: false},
      scales: {y: {beginAtZero: true, ticks: {callback: (v) => fmtBig(v)}}, x: {grid: {display: false}, ticks: {maxTicksLimit: 8}}},
      plugins: {legend: {position: 'bottom'}}
    }
  });
}

function renderShare(cur) {
  const canvas = document.getElementById('chartShare');
  const brands = activeBrands();
  const vals = brands.map((b) => total(cur.filter((r) => r.brand === b.name), 'views') || 0);
  const sum = vals.reduce((a, b) => a + b, 0);
  makeChart('share', canvas, {
    type: 'doughnut',
    data: {labels: brands.map((b) => b.name), datasets: [{data: vals, backgroundColor: brands.map((b) => b.color), borderColor: '#171b33', borderWidth: 3, hoverOffset: 8}]},
    options: {
      maintainAspectRatio: false, cutout: '64%',
      plugins: {
        legend: {position: 'bottom'},
        tooltip: {callbacks: {label: (ctx) => ' ' + ctx.label + ': ' + fmt(ctx.parsed) + (sum ? ' (' + nf1.format((ctx.parsed / sum) * 100) + ' %)' : '')}}
      }
    }
  });
}

function renderFollowers(cur) {
  const canvas = document.getElementById('chartFollowers');
  const rows = cur.filter((r) => r.followers != null).sort((a, b) => b.followers - a.followers);
  canvas.parentElement.style.height = Math.max(260, rows.length * 30 + 40) + 'px';
  makeChart('followers', canvas, {
    type: 'bar',
    data: {labels: rows.map((r) => r.label), datasets: [{label: 'Follower', data: rows.map((r) => r.followers), backgroundColor: rows.map((r) => NETWORKS[r.network].color), borderRadius: 6, barThickness: 16}]},
    options: {
      indexAxis: 'y', maintainAspectRatio: false,
      scales: {x: {beginAtZero: true, ticks: {callback: (v) => fmtBig(v)}}, y: {grid: {display: false}, ticks: {autoSkip: false, font: {size: 11}}}},
      plugins: {legend: {display: false}, tooltip: {callbacks: {label: (ctx) => ' ' + fmt(ctx.parsed.x) + ' Follower'}}}
    }
  });
}

function renderBrands(cur) {
  const box = document.getElementById('brands');
  box.replaceChildren(...activeBrands().map((b) => {
    const rows = cur.filter((r) => r.brand === b.name);
    const net = total(rows, 'net');
    return el('article', {class: 'brand', style: '--c:' + b.color, tabindex: '0', role: 'button', 'aria-label': b.name + ' im Detail ansehen',
      onclick: () => openTab(b.name, true), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTab(b.name, true); } }},
      el('h3', {}, b.name),
      el('dl', {class: 'brand-stats'},
        el('div', {}, el('dt', {}, 'Follower'), el('dd', {}, fmtBig(total(rows, 'followers')))),
        el('div', {}, el('dt', {}, 'Netto'), el('dd', {class: net > 0 ? 'up' : net < 0 ? 'down' : ''}, signed(net))),
        el('div', {}, el('dt', {}, 'Aufrufe'), el('dd', {}, fmtBig(total(rows, 'views')))),
        el('div', {}, el('dt', {}, 'Interaktionen'), el('dd', {}, fmtBig(total(rows, 'interactions'))))
      ),
      el('div', {class: 'chips'}, rows.map((r) => el('span', {class: 'chip', style: '--n:' + NETWORKS[r.network].color}, el('span', {class: 'dot'}), NETWORKS[r.network].label)))
    );
  }));
}

function renderTable(cur) {
  const {key, dir} = state.sort;
  const rows = cur.slice().sort((a, b) => {
    const x = a[key], y = b[key];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return typeof x === 'string' ? x.localeCompare(y, 'de') * dir : (x - y) * dir;
  });
  document.querySelectorAll('#table th').forEach((th) => {
    th.setAttribute('tabindex', '0');
    th.setAttribute('aria-sort', th.dataset.sort === key ? (dir < 0 ? 'descending' : 'ascending') : 'none');
  });
  const tb = document.querySelector('#table tbody');
  tb.replaceChildren(...rows.map((r) => el('tr', {},
    el('td', {}, el('div', {class: 'chan'}, el('span', {class: 'dot', style: '--n:' + NETWORKS[r.network].color}), el('div', {}, NETWORKS[r.network].label, el('span', {class: 'brand-name'}, r.brand)))),
    el('td', {class: 'num'}, fmt(r.followers)),
    el('td', {class: 'num ' + (r.net > 0 ? 'up' : r.net < 0 ? 'down' : '')}, signed(r.net)),
    el('td', {class: 'num'}, fmt(r.views)),
    el('td', {class: 'num'}, fmt(r.reach)),
    el('td', {class: 'num'}, fmt(r.interactions)),
    el('td', {class: 'num'}, r.rate == null ? '–' : nf1.format(r.rate)),
    el('td', {class: 'num'}, fmt(r.content))
  )));
}

function renderTabs() {
  const box = document.getElementById('tabs');
  const list = activeBrands();
  if (list.length && !list.some((b) => b.name === state.tab)) state.tab = list[0].name;
  box.replaceChildren(...list.map((b) => el('button', {type: 'button', class: 'tab', role: 'tab', style: '--c:' + b.color, 'aria-selected': String(state.tab === b.name), onclick: () => openTab(b.name, false)},
    el('span', {class: 'dot', style: '--n:' + b.color}), b.name)));
}

function openTab(name, scroll) {
  state.tab = name;
  renderTabs();
  const end = lastDate();
  const dates = windowDates(end, state.days);
  renderChannels(activeChannels().map((c) => summarize(c, dates)), dates);
  if (scroll) document.getElementById('tabs').scrollIntoView({behavior: 'smooth', block: 'start'});
}

function stat(label, value, cls) { return el('div', {}, el('dt', {}, label), el('dd', {class: cls || ''}, value)); }

function renderChannels(cur, dates) {
  const box = document.getElementById('channels');
  Object.keys(state.charts).filter((k) => k.startsWith('spark-')).forEach((k) => { state.charts[k].destroy(); delete state.charts[k]; });
  const chans = activeChannels().filter((c) => c.brand === state.tab);
  const cards = chans.map((c) => {
    const r = cur.find((x) => x.key === c.key);
    const n = NETWORKS[c.network];
    const isYT = c.network === 'youtube';
    const second = c.network === 'facebook' ? stat('Seitenaufrufe', fmt(r.pageViews)) : isYT ? stat('pro 100 Aufrufe', r.rate == null ? '–' : nf1.format(r.rate)) : stat('Reichweite', fmt(r.reach));
    const canvas = el('canvas', {role: 'img', 'aria-label': 'Aufrufe pro Tag, ' + r.label});
    const card = el('article', {class: 'chan-card', style: '--n:' + n.color},
      el('div', {class: 'chan-top'}, el('h3', {}, el('span', {class: 'dot'}), n.label), el('span', {class: 'handle'}, c.handle || '')),
      el('div', {class: 'chan-body'},
        el('dl', {class: 'chan-stats'},
          stat(isYT ? 'Abonnenten' : 'Follower', fmt(r.followers)),
          stat('Netto', signed(r.net), r.net > 0 ? 'up' : r.net < 0 ? 'down' : ''),
          stat('Aufrufe', fmt(r.views)),
          second,
          stat(isYT ? 'Likes + Komm.' : 'Interaktionen', fmt(r.interactions)),
          stat(c.network === 'tiktok' || isYT ? 'Videos' : 'Beiträge', fmt(r.content))
        ),
        el('p', {class: 'sub', style: 'margin:0 0 6px'}, 'Aufrufe pro Tag'),
        el('div', {class: 'spark'}, canvas)
      )
    );
    return {card, canvas, c, n};
  });
  const nodes = [];
  if (state.tab === 'Prompt Werk') nodes.push(el('p', {class: 'note', style: 'grid-column:1/-1'}, 'Prompt Werk ist seit 20.12.2026 in Metricool verbunden. Für die Tage davor fehlen manche Werte.'));
  box.replaceChildren(...nodes, ...cards.map((x) => x.card));
  cards.forEach(({canvas, c, n}) => {
    const data = dates.map((d) => num(((c.days || {})[d] || {}).views));
    makeChart('spark-' + c.key, canvas, {
      type: 'line',
      data: {labels: dates.map(shortDate), datasets: [{label: 'Aufrufe', data, borderColor: n.color, backgroundColor: gradient(canvas, n.color.length === 7 ? n.color : '#ffffff'), fill: true, tension: 0, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2, spanGaps: true}]},
      options: {maintainAspectRatio: false, interaction: {mode: 'index', intersect: false},
        scales: {x: {grid: {display: false}, ticks: {maxTicksLimit: 5, font: {size: 10}}}, y: {beginAtZero: true, ticks: {maxTicksLimit: 4, font: {size: 10}, callback: (v) => fmtBig(v)}}},
        plugins: {legend: {display: false}}}
    });
  });
}

/* Auswahlleiste */
function pickButton(label, color, on, onClick) {
  return el('button', {type: 'button', class: 'pick', style: '--n:' + color, 'aria-pressed': String(on), onclick: onClick},
    el('span', {class: 'dot'}), label, el('span', {class: 'check', 'aria-hidden': 'true'}, on ? '✓' : ''));
}
function toggle(set, key) {
  if (set.has(key)) set.delete(key); else set.add(key);
  saveSelection();
  renderAll();
}
function renderPicker() {
  const present = (fn) => state.data.channels.some(fn);
  document.getElementById('pickBrands').replaceChildren(...BRANDS.filter((b) => present((c) => c.brand === b.name))
    .map((b) => pickButton(b.name, b.color, state.brands.has(b.name), () => toggle(state.brands, b.name))));
  document.getElementById('pickNets').replaceChildren(...Object.entries(NETWORKS).filter(([k]) => present((c) => c.network === k))
    .map(([k, n]) => pickButton(n.label, n.color, state.nets.has(k), () => toggle(state.nets, k))));
  const on = activeChannels().length, all = state.data.channels.length;
  document.getElementById('pickCount').replaceChildren(el('b', {}, String(on)), ' von ' + all + ' Kanälen ausgewählt');
  document.getElementById('pickAll').disabled = on === all;
}
function renderEmpty() {
  document.querySelectorAll('.hide-when-empty').forEach((x) => { x.hidden = true; });
  document.getElementById('lede').textContent = 'Keine Kanäle ausgewählt. Wähle oben mindestens eine Marke und ein Netzwerk.';
}
document.getElementById('pickAll').addEventListener('click', () => {
  state.brands = new Set(BRANDS.map((b) => b.name));
  state.nets = new Set(Object.keys(NETWORKS));
  saveSelection();
  if (state.data) renderAll();
});

/* Start */
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  state.days = Number(b.dataset.days);
  document.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  if (state.data) renderAll();
}));
document.querySelectorAll('#table th').forEach((th) => {
  const go = () => {
    const k = th.dataset.sort;
    state.sort = {key: k, dir: state.sort.key === k ? -state.sort.dir : k === 'label' ? 1 : -1};
    if (state.data) renderAll();
  };
  th.addEventListener('click', go);
  th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
});

fetch('data/data.json?t=' + Date.now(), {cache: 'no-store'})
  .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
  .then((data) => { state.data = data; chartDefaults(); renderAll(); })
  .catch(() => { document.getElementById('lede').textContent = 'Die Daten konnten nicht geladen werden. Bitte später neu laden.'; });
