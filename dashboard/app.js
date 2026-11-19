// Token Launch Radar v2 — dashboard app (static, no network).
//
// Reads window.RADAR (written by main.ts as data.js beside this page): the summary and
// every board row with its implied value, model factors, risk flags and farm plan. Renders
// the sortable, filterable board and a detail view for every protocol. Hash routes:
//   #/protocol/<slug>  open that protocol's detail view
//   #watchlist          watchlist only
//   #cat=<category>     filter to a category
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA || !Array.isArray(DATA.rows)) {
    document.getElementById('rows').innerHTML =
      '<tr><td colspan="10">No radar data found: data.js did not load.</td></tr>';
    return;
  }
  var rows = DATA.rows;
  var summary = DATA.summary;

  // ---------- formatting ----------
  function fmtUsd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n;
  }
  function fmtPct(v) {
    if (v === null || v === undefined) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return days + 'd';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---------- state ----------
  var state = { q: '', cat: '', chain: '', floor: 0, sort: 'rank', watchOnly: false, selected: null };
  var sortKeys = {
    rank: function (a, b) { return a.rank - b.rank; },
    value: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
    tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
    chg: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
    age: function (a, b) { return b.age_days - a.age_days; },
  };

  // ---------- header stats ----------
  document.getElementById('asOf').textContent = summary.as_of;
  document.getElementById('stats').innerHTML =
    '<div><dt>Protocols ranked</dt><dd><b>' + rows.length + '</b></dd></div>' +
    '<div><dt>Watchlist</dt><dd><b>' + summary.watchlist + '</b></dd></div>' +
    '<div><dt>Total implied value</dt><dd>' + fmtUsd(summary.total_implied_usd) + '</dd></div>' +
    '<div><dt>Median peer multiple</dt><dd>' + summary.global_multiple.toFixed(3) + '&times;</dd></div>' +
    '<div><dt>Median TVL</dt><dd>' + fmtUsd(summary.median_tvl_usd) + '</dd></div>';

  // ---------- filter controls ----------
  var catSel = document.getElementById('cat');
  var chainSel = document.getElementById('chain');
  var cats = [], chains = [];
  rows.forEach(function (r) {
    if (cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort().forEach(function (c) { catSel.add(new Option(c, c)); });
  chains.sort().forEach(function (c) { chainSel.add(new Option(c, c)); });

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.watchOnly && !r.watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.floor) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    return list.sort(sortKeys[state.sort] || sortKeys.rank);
  }

  // ---------- board ----------
  var tbody = document.getElementById('rows');
  function renderBoard() {
    var list = filtered();
    document.getElementById('count').textContent = list.length + ' of ' + rows.length + ' shown';
    document.getElementById('empty').hidden = list.length > 0;
    tbody.innerHTML = list.map(function (r) {
      var chg = r.change_7d === null ? '<td class="num">—</td>'
        : '<td class="num ' + (r.change_7d < 0 ? 'neg' : 'pos') + '">' + fmtPct(r.change_7d) + '</td>';
      var flags = r.risk_flags.length
        ? '<span class="flag">' + esc(r.risk_flags[0]) + (r.risk_flags.length > 1 ? ' (+' + (r.risk_flags.length - 1) + ')' : '') + '</span>'
        : '<span class="flag ok">—</span>';
      var badge = r.watchlist
        ? '<span class="badge watch">&#9733; Watchlist</span>'
        : (r.tvl_usd < summary.floor_usd ? '<span class="badge early">Early find</span>' : '');
      return '<tr data-slug="' + esc(r.slug) + '" class="' + (r.watchlist ? 'watch' : '') + (state.selected === r.slug ? ' sel' : '') + '">' +
        '<td class="num">' + (r.watchlist ? '<span class="star">&#9733;</span> ' : '') + r.rank + '</td>' +
        '<td><b>' + esc(r.name) + '</b>' + badge + '</td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' + chg +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num"><b>' + fmtUsd(r.implied_value_usd) + '</b></td>' +
        '<td class="num">' + r.peer_multiple.toFixed(3) + '&times;</td>' +
        '<td>' + flags + '</td></tr>';
    }).join('');
  }

  // ---------- detail view ----------
  var detail = document.getElementById('detail');
  function renderDetail() {
    var r = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].slug === state.selected) { r = rows[i]; break; }
    if (!r) { detail.hidden = true; detail.innerHTML = ''; return; }
    var flags = r.risk_flags.length
      ? '<h3>Risk flags</h3><ul class="flags">' + r.risk_flags.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>'
      : '<h3>Risk flags</h3><p class="flag ok">None flagged.</p>';
    detail.innerHTML =
      '<a class="back" href="#board">&larr; Back to the board</a>' +
      '<h2>' + esc(r.name) + ' <span class="badge watch">' + (r.watchlist ? '&#9733; Watchlist' : 'Rank #' + r.rank) + '</span></h2>' +
      '<p class="sub">' + esc(r.category) + ' &middot; ' + esc(r.chains.join(', ')) + ' &middot; tracked since ' +
      (r.listed_at || 'unknown') + ' (' + fmtAge(r.age_days) + ') &middot; ' +
      (r.watchlist ? 'on the watchlist' : 'below the watchlist floor — an early find') + '</p>' +
      '<div class="model">' +
      '<div><dt>Implied value</dt><dd>' + fmtUsd(r.implied_value_usd) + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + fmtUsd(r.tvl_usd) + '<small>' + fmtPct(r.change_7d) + ' in 7 days</small></dd></div>' +
      '<div><dt>Peer multiple</dt><dd>' + r.peer_multiple.toFixed(3) + '&times;<small>median mcap/TVL of its category&rsquo;s tokens</small></dd></div>' +
      '<div><dt>Momentum</dt><dd>' + r.momentum.toFixed(2) + '&times;<small>from the 7-day change</small></dd></div>' +
      '<div><dt>Age factor</dt><dd>' + r.age_factor.toFixed(2) + '&times;<small>' + fmtAge(r.age_days) + ' with no token</small></dd></div>' +
      '<div><dt>Reach</dt><dd>' + r.breadth_factor.toFixed(2) + '&times;<small>' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '</small></dd></div>' +
      '</div>' +
      '<p class="note">Implied value = TVL &times; peer multiple &times; momentum &times; age &times; reach. ' +
      'This radar&rsquo;s own claim from the snapshot&rsquo;s figures — ' + esc(r.name) + ' records no token, which is the record, not proof it has none.</p>' +
      flags +
      '<h3>How to farm it — six steps</h3><ol class="steps">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    detail.hidden = false;
  }

  function render() { renderBoard(); renderDetail(); }

  // ---------- events ----------
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
  catSel.addEventListener('change', function (e) { state.cat = e.target.value; renderBoard(); });
  chainSel.addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  document.getElementById('floor').addEventListener('change', function (e) { state.floor = +e.target.value; renderBoard(); });
  document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
  document.getElementById('watchOnly').addEventListener('change', function (e) { state.watchOnly = e.target.checked; renderBoard(); });
  tbody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    location.hash = '#/protocol/' + tr.getAttribute('data-slug');
  });
  document.querySelectorAll('th[data-k]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-k');
      if (k === 'name') { state.sort = 'rank'; }
      else if (sortKeys[k]) { state.sort = k; }
      else return;
      document.getElementById('sort').value = state.sort;
      renderBoard();
    });
  });

  // ---------- hash routing ----------
  function applyHash() {
    var h = location.hash || '';
    state.selected = null;
    var m = h.match(/^#\/protocol\/([A-Za-z0-9._-]+)$/);
    if (m) { state.selected = m[1]; render(); window.scrollTo(0, Math.max(0, detail.offsetTop - 12)); return; }
    if (h === '#watchlist') {
      state.watchOnly = true;
      document.getElementById('watchOnly').checked = true;
    }
    var cm = h.match(/^#cat=(.+)$/);
    if (cm) {
      var c = decodeURIComponent(cm[1]);
      if (cats.indexOf(c) >= 0) { state.cat = c; catSel.value = c; }
    }
    render();
  }
  window.addEventListener('hashchange', applyHash);
  applyHash();
})();
