// Token Launch Radar — dashboard logic.
//
// The data file holds one compact array per protocol. A row array reads, in
// order: slug, name, category index, chain indices, TVL in dollars, seven
// day change in per cent (or null), tenure in years (or null), peer
// multiple, growth factor, tenure factor, implied value in dollars, rank,
// watchlist flag (1 or 0), peer count, peer basis code (0 same category
// and TVL band, 1 same category, 2 TVL band, 3 every protocol).

// Turn one compact row array into a named object the page can read.
function decodeRow(a, data) {
  return {
    slug: a[0],
    name: a[1],
    category: data.categories[a[2]],
    chains: a[3].map((i) => data.chains[i]),
    tvl: a[4],
    change7d: a[5],
    tenureYears: a[6],
    peerMultiple: a[7],
    growthFactor: a[8],
    tenureFactor: a[9],
    implied: a[10],
    rank: a[11],
    watchlist: a[12] === 1,
    peerCount: a[13],
    peerBasis: a[14],
  };
}

// Plain words for a peer basis code, so the reader sees what the multiple
// was measured against.
function peerBasisText(code, count) {
  if (code === 0) return count + ' token-bearing peers in the same category and TVL band';
  if (code === 1) return count + ' token-bearing peers in the same category';
  if (code === 2) return count + ' token-bearing peers in a similar TVL band';
  return count + ' token-bearing peers across all categories';
}

// Recompute the implied value from the row's own stored components.
// This is the same multiplication the entrypoint ran: TVL times the peer
// multiple, times the growth tilt, times the tenure premium.
function valueFromComponents(row) {
  return Math.round(row.tvl * row.peerMultiple * row.growthFactor * row.tenureFactor);
}

function formatUsd(value) {
  return '$' + Math.round(value).toLocaleString('en-US');
}

function formatShortUsd(value) {
  if (value >= 1e9) return '$' + (value / 1e9).toFixed(2) + 'B';
  if (value >= 1e6) return '$' + (value / 1e6).toFixed(1) + 'M';
  if (value >= 1e3) return '$' + (value / 1e3).toFixed(1) + 'K';
  return '$' + String(Math.round(value));
}

function formatPct(value) {
  if (value === null || value === undefined) return '—';
  const sign = value > 0 ? '+' : '';
  return sign + value.toFixed(1) + '%';
}

function formatYears(value) {
  if (value === null || value === undefined) return '—';
  if (value < 1) return Math.round(value * 12) + ' mo';
  return value.toFixed(1) + ' yr';
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

const data = window.TOKEN_RADAR_DATA;
const rows = data.rows.map((a) => decodeRow(a, data));
const bySlug = new Map(rows.map((r) => [r.slug, r]));

const els = {
  q: document.getElementById('q'),
  cat: document.getElementById('f-cat'),
  chain: document.getElementById('f-chain'),
  status: document.getElementById('f-status'),
  sort: document.getElementById('f-sort'),
  count: document.getElementById('count'),
  tbody: document.getElementById('rows'),
  detail: document.getElementById('detail'),
};

document.getElementById('stat-rows').textContent = rows.length + ' protocols';
document.getElementById('stat-watch').textContent =
  rows.filter((r) => r.watchlist).length + ' on the watchlist';
document.getElementById('stat-date').textContent = 'Snapshot ' + data.asOf;

for (const c of data.categories) els.cat.appendChild(el('option', c, ''));
for (const c of data.chains) els.chain.appendChild(el('option', c, ''));

// Keep only the rows the current filters allow, then order them.
function applyFilters() {
  const q = els.q.value.trim().toLowerCase();
  const cat = els.cat.value;
  const chain = els.chain.value;
  const status = els.status.value;
  let out = rows.filter((r) => {
    if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1) return false;
    if (cat && r.category !== cat) return false;
    if (chain && r.chains.indexOf(chain) === -1) return false;
    if (status === 'watchlist' && !r.watchlist) return false;
    if (status === 'below' && r.watchlist) return false;
    return true;
  });
  const sort = els.sort.value;
  const by = {
    implied: (a, b) => b.implied - a.implied,
    tvl: (a, b) => b.tvl - a.tvl,
    growth: (a, b) => (b.change7d ?? -1e9) - (a.change7d ?? -1e9),
    tenure: (a, b) => (b.tenureYears ?? -1) - (a.tenureYears ?? -1),
    name: (a, b) => (a.name < b.name ? -1 : 1),
  };
  out = out.slice().sort(by[sort] || by.implied);
  return out;
}

function renderBoard() {
  const list = applyFilters();
  els.tbody.innerHTML = '';
  for (const r of list) {
    const tr = document.createElement('tr');
    if (selectedSlug === r.slug) tr.className = 'selected';
    tr.appendChild(el('td', String(r.rank), 'num rank'));
    const nameCell = document.createElement('td');
    nameCell.appendChild(el('span', r.name, 'name'));
    if (r.watchlist) nameCell.appendChild(el('span', 'Watchlist', 'badge'));
    nameCell.appendChild(document.createElement('br'));
    nameCell.appendChild(el('span', r.slug, 'slug'));
    tr.appendChild(nameCell);
    tr.appendChild(el('td', r.category));
    tr.appendChild(el('td', r.chains.join(', ')));
    tr.appendChild(el('td', formatShortUsd(r.tvl), 'num'));
    const chg = el('td', formatPct(r.change7d), 'num');
    if (r.change7d !== null && r.change7d > 0) chg.className = 'num up';
    if (r.change7d !== null && r.change7d < 0) chg.className = 'num down';
    tr.appendChild(chg);
    tr.appendChild(el('td', formatYears(r.tenureYears), 'num'));
    tr.appendChild(el('td', formatUsd(r.implied), 'num'));
    tr.addEventListener('click', () => showDetail(r.slug, true));
    els.tbody.appendChild(tr);
  }
  els.count.textContent = 'Showing ' + list.length + ' of ' + rows.length + ' protocols';
}

let selectedSlug = null;

// The detail view for one protocol: its figures, the arithmetic behind its
// rank, and the five concrete steps to farm it. When the reader opens it
// from a row click, the page scrolls it into view; when it opens from a
// link, it already sits above the board, so no scroll is needed.
function showDetail(slug, scroll) {
  const r = bySlug.get(slug);
  if (!r) return;
  selectedSlug = slug;
  const farm = window.TokenRadarFarm;
  const steps = farm.farmStepsFor({
    name: r.name,
    category: r.category,
    chain: r.chains[0] || 'Ethereum',
    tvlText: formatShortUsd(r.tvl),
  });

  document.getElementById('d-name').textContent = '#' + r.rank + ' ' + r.name;
  document.getElementById('d-sub').textContent =
    r.slug + ' · ' + r.category + ' · ' + r.chains.join(', ') +
    (r.watchlist ? ' · on the watchlist' : ' · below the watchlist floor') +
    ' · records no token';

  const figures = document.getElementById('d-figures');
  figures.innerHTML = '';
  const figure = (label, value) => {
    const box = document.createElement('div');
    box.appendChild(el('dt', label));
    box.appendChild(el('dd', value));
    figures.appendChild(box);
  };
  figure('TVL', formatUsd(r.tvl));
  figure('7-day change', formatPct(r.change7d));
  figure('Tenure, no token', formatYears(r.tenureYears));
  figure('Peer multiple', '×' + r.peerMultiple.toFixed(3));
  figure('Implied value', formatUsd(r.implied));

  document.getElementById('d-why').textContent =
    r.name + ' ranks #' + r.rank + ' because its TVL of ' + formatUsd(r.tvl) +
    ' times a peer multiple of ×' + r.peerMultiple.toFixed(3) + ' (' +
    peerBasisText(r.peerBasis, r.peerCount) + '), tilted by ' +
    (r.change7d === null ? 'no reported seven-day change' : 'seven-day growth of ' + formatPct(r.change7d)) +
    ' and by ' + formatYears(r.tenureYears) + ' listed with no token, gives an implied value of ' +
    formatUsd(r.implied) + '.';

  const table = document.getElementById('d-breakdown');
  table.innerHTML = '';
  const line = (label, value, total) => {
    const tr = document.createElement('tr');
    if (total) tr.className = 'total';
    tr.appendChild(el('td', label));
    tr.appendChild(el('td', value));
    table.appendChild(tr);
  };
  line('TVL', formatUsd(r.tvl));
  line('Peer multiple (' + peerBasisText(r.peerBasis, r.peerCount) + ')', '×' + r.peerMultiple.toFixed(3));
  line('Growth tilt (7-day ' + formatPct(r.change7d) + ', damped)', '×' + r.growthFactor.toFixed(2));
  line('Tenure premium (' + formatYears(r.tenureYears) + ' with no token)', '×' + r.tenureFactor.toFixed(2));
  line('Implied value', formatUsd(valueFromComponents(r)), true);

  const list = document.getElementById('d-steps');
  list.innerHTML = '';
  for (const step of steps) list.appendChild(el('li', step));

  els.detail.hidden = false;
  renderBoard();
  if (scroll) document.getElementById('detail').scrollIntoView({ block: 'nearest' });
  writeHash();
}

function hideDetail() {
  selectedSlug = null;
  els.detail.hidden = true;
  renderBoard();
  writeHash();
}

document.getElementById('d-close').addEventListener('click', hideDetail);

function writeHash() {
  const parts = [];
  if (selectedSlug) parts.push('detail=' + encodeURIComponent(selectedSlug));
  if (els.cat.value) parts.push('cat=' + encodeURIComponent(els.cat.value));
  if (els.status.value) parts.push('status=' + encodeURIComponent(els.status.value));
  history.replaceState(null, '', parts.length ? '#' + parts.join('&') : '#');
}

// A link can open the board filtered, or straight into one protocol's
// detail view, so a screenshot can show each state on its own.
function readHash() {
  const hash = location.hash.replace(/^#/, '');
  if (!hash) return;
  for (const part of hash.split('&')) {
    const [key, value] = part.split('=');
    const decoded = decodeURIComponent(value || '');
    if (key === 'detail') selectedSlug = decoded;
    if (key === 'cat') els.cat.value = decoded;
    if (key === 'status') els.status.value = decoded;
    if (key === 'q') els.q.value = decoded;
  }
}

for (const control of [els.q, els.cat, els.chain, els.status, els.sort]) {
  control.addEventListener(control === els.q ? 'input' : 'change', () => {
    renderBoard();
    writeHash();
  });
}

readHash();
renderBoard();
if (selectedSlug) showDetail(selectedSlug, false);
