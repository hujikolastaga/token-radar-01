// Verdict Radar offline dashboard: recomputes rows in-browser, audits totals, prices scenario $/hr,
// sorts table rows in-place with moveBefore(), and opens per-protocol valuation/peer/farm modal.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) return;
  var root = document.getElementById('radar-root');
  var statusEl = document.getElementById('live-status');
  var dialog = document.getElementById('detail-dialog');
  var coll = new Intl.Collator('en-US', { numeric: true, sensitivity: 'base' });
  var HIGH_GAS = { Ethereum: 1, Bitcoin: 1 };
  var LOW_GAS = { Solana: 1, Sui: 1, Aptos: 1, Stellar: 1, Tron: 1, Sei: 1, TON: 1, 'Hyperliquid L1': 1, Near: 1 };
  var mp = D.model_params;

  var st = {
    tab: 'radar', verdict: 'ALL', cohort: 'all', cat: 'all', chain: 'all', q: '',
    dep: 'plan', drop: mp.default_drop_pct, wk: mp.default_horizon_weeks,
    sortCol: 'rank', sortDir: 'ascending', selected: null, theme: 'light',
  };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var s = n < 0 ? '-' : '', a = Math.abs(n);
    if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return s + '$' + (a >= 1e4 ? Math.round(a / 1e3) + 'K' : (a / 1e3).toFixed(1) + 'K');
    return s + '$' + (a >= 10 ? Math.round(a) : a.toFixed(1));
  }
  var fmtSUsd = function (n) { return (n > 0 ? '+' : '') + fmtUsd(n); };
  var fmtPct = function (n) { return n === null || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; };
  var fmtAge = function (d) { return d === null ? 'n/a' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d) + 'd'; };
  var sigm = function (z) { return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)); };

  function el(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        var v = attrs[k];
        if (v === null || v === undefined) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, String(v));
      }
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (!c && c !== '') continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) n.appendChild(x); });
      else n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return n;
  }

  function kv(k, v, cls) {
    return el('div', { class: 'kv' }, el('span', { text: k }), el('b', { class: cls || null, text: v }));
  }

  function recomputeValuation(r) {
    var age = r.age_days === null ? mp.val_med_age_days : r.age_days;
    var lp = mp.val_intercept + mp.val_slope_log_tvl * Math.log(Math.max(1, r.tvl_usd) / 1e8) + mp.val_slope_log_age * Math.log(1 + age / 365);
    var cond = Math.max(1, Math.round(Math.exp(lp)));
    var ow = mp.odds_weights;
    var oAge = r.age_days === null ? mp.odds_med_age_days : r.age_days;
    var ch7 = Math.max(-60, Math.min(120, r.change_7d === null ? 0 : r.change_7d)) / 100;
    var ck = 'cat:' + (r.category || 'Other');
    var z = ow.intercept + ow.age * Math.log(1 + oAge / 365) + ow.size * Math.log(Math.max(1, r.tvl_usd) / 1e8) + ow.growth * ch7 + (ow[ck] || 0);
    var odds = sigm(z);
    return { cond: cond, odds: odds, implied: Math.max(1, Math.round(cond * odds)), z: z, catC: ow[ck] || 0 };
  }

  function verifyBoardAgreement() {
    var ok = 0, mono = true, total = 0, wl = 0;
    for (var i = 0; i < D.rows.length; i++) {
      var r = D.rows[i], rec = recomputeValuation(r);
      total += r.implied_value_usd;
      if (r.cohort === 'watchlist') wl++;
      if (i > 0 && r.implied_value_usd > D.rows[i - 1].implied_value_usd) mono = false;
      if (Math.abs(rec.implied - r.implied_value_usd) / Math.max(1, r.implied_value_usd) <= 0.015) ok++;
    }
    var asum = D.accounting.reduce(function (s, g) { return s + g.count; }, 0);
    return { ok: ok === D.rows.length, match: ok, mono: mono, totOk: total === mp.checksum_board_total, total: total, wlOk: wl === D.watchlist_size, wl: wl, acctOk: asum === D.total_protocols, asum: asum };
  }

  function actionSpec(r) {
    var c = (r.category || '').toLowerCase(), n = r.name;
    if (/lending|cdp|collateral/.test(c)) return { kind: 'Lending / CDP supply', act: 0, spr: 0.012, verb: function (cap, ch) { return 'Supply ' + fmtUsd(cap) + ' USDC collateral on ' + n + ' (' + ch + '), health >= 2.0.'; } };
    if (/dex|amm/.test(c)) return { kind: 'DEX liquidity & swaps', act: 1, spr: 0.028, verb: function (cap, ch) { return 'LP ' + fmtUsd(cap) + ' in ' + n + "'s core pool on " + ch + ' with weekly volume.'; } };
    if (/perp|deriv/.test(c)) return { kind: 'Perps margin & hedges', act: 1, spr: 0.028, verb: function (cap, ch) { return 'Deposit ' + fmtUsd(cap) + ' USDC margin on ' + n + ' (' + ch + ') and hedge delta.'; } };
    if (/curator|alloc/.test(c)) return { kind: 'Curated yield vault', act: 0, spr: 0.012, verb: function (cap, ch) { return 'Deposit ' + fmtUsd(cap) + ' USDC into ' + n + "'s audited vault on " + ch + '.'; } };
    if (/rwa|stable/.test(c)) return { kind: 'Yield RWA / stable', act: 0, spr: 0.012, verb: function (cap, ch) { return 'Mint or hold ' + fmtUsd(cap) + ' of ' + n + "'s yield asset on " + ch + '.'; } };
    if (/yield|basis|farm/.test(c)) return { kind: 'Yield / basis position', act: 0, spr: 0.012, verb: function (cap, ch) { return 'Allocate ' + fmtUsd(cap) + ' into ' + n + "'s primary yield strategy on " + ch + '.'; } };
    if (/prediction/.test(c)) return { kind: 'Prediction market LP', act: 1, spr: 0.025, verb: function (cap, ch) { return 'Fund ' + fmtUsd(cap) + ' USDC on ' + n + ' (' + ch + ') in balanced markets.'; } };
    return { kind: 'Protocol liquidity', act: 0, spr: 0.02, verb: function (cap, ch) { return 'Deploy ' + fmtUsd(cap) + ' USDC into ' + n + "'s audited pool on " + ch + '.'; } };
  }

  function computeFarmScenario(r) {
    var ch = r.chains.length ? r.chains[0] : 'Ethereum';
    var txFee = HIGH_GAS[ch] ? 3.5 : LOW_GAS[ch] ? 0.1 : 0.4;
    var dep = st.dep === 'plan' ? r.plan_capital_usd : Number(st.dep);
    var sp = actionSpec(r);
    var wa = sp.act ? st.wk : Math.ceil(st.wk / 2);
    var gas = txFee * 4 + txFee * 0.8 * wa;
    var slip = sp.act ? dep * 0.001 : 0;
    var carry = dep * sp.spr * (st.wk / 52);
    var cost = gas + slip + carry;
    var hrs = 0.8 + wa * 0.1;
    var sw = Math.min(1, st.wk / mp.season_weeks);
    var drop = r.implied_value_usd * (st.drop / 100) * (dep / Math.max(r.tvl_usd, 1e6)) * sw;
    var ev = drop - cost;
    var nph = ev / Math.max(0.1, hrs);
    var v = ev > 0 && nph >= mp.farm_wage_floor ? 'FARM' : ev > 0 ? 'MARGINAL' : 'SKIP';
    return { ch: ch, txFee: txFee, dep: dep, sp: sp, wa: wa, gas: gas, slip: slip, carry: carry, cost: cost, hrs: hrs, sw: sw, drop: drop, ev: ev, nph: nph, v: v };
  }

  function buildScatterSvg() {
    var ns = 'http:' + '//www.w3.org/2000/svg';
    var sEl = function (t, a) { var n = document.createElementNS(ns, t); for (var k in a) n.setAttribute(k, String(a[k])); return n; };
    var W = 380, H = 166, ml = 38, mr = 10, mt = 8, mb = 22, pw = W - ml - mr, ph = H - mt - mb;
    var minX = Math.log10(5e6), maxX = Math.log10(1.2e10), minY = Math.log10(1e5), maxY = Math.log10(5e9);
    var sx = function (v) { return ml + ((Math.log10(Math.max(1e5, v)) - minX) / (maxX - minX)) * pw; };
    var sy = function (v) { return mt + ph - ((Math.log10(Math.max(1e5, v)) - minY) / (maxY - minY)) * ph; };
    var svg = sEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart-svg', role: 'img' });
    svg.appendChild(sEl('title', {})).textContent = 'Market Cap vs TVL for 92 traded peers and conformal P25-P75 band';

    [[1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B'], [1e10, '$10B']].forEach(function (t) {
      var x = sx(t[0]);
      svg.appendChild(sEl('line', { x1: x, y1: mt, x2: x, y2: mt + ph, stroke: 'var(--border)' }));
      svg.appendChild(sEl('text', { x: x, y: H - 6, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 9, 'font-family': 'var(--font-mono)' })).textContent = t[1];
    });
    [[1e6, '$1M'], [1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']].forEach(function (t) {
      var y = sy(t[0]);
      svg.appendChild(sEl('line', { x1: ml, y1: y, x2: W - mr, y2: y, stroke: 'var(--border)' }));
      svg.appendChild(sEl('text', { x: ml - 4, y: y + 3, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 9, 'font-family': 'var(--font-mono)' })).textContent = t[1];
    });
    var medLag = Math.log(1 + mp.val_med_age_days / 365), up = [], lo = [], mid = [];
    for (var s = 0; s <= 24; s++) {
      var tvl = Math.pow(10, minX + (s / 24) * (maxX - minX));
      var pred = Math.exp(mp.val_intercept + mp.val_slope_log_tvl * Math.log(tvl / 1e8) + mp.val_slope_log_age * medLag);
      var x = sx(tvl).toFixed(1);
      up.push(x + ',' + sy(pred * mp.val_q50_mult).toFixed(1));
      lo.unshift(x + ',' + sy(pred / mp.val_q50_mult).toFixed(1));
      mid.push(x + ',' + sy(pred).toFixed(1));
    }
    svg.appendChild(sEl('polygon', { points: up.concat(lo).join(' '), fill: 'var(--accent)', opacity: '0.16' }));
    svg.appendChild(sEl('polyline', { points: mid.join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.8 }));
    D.peers.forEach(function (p) {
      var cy = sy(p.mcap_usd);
      if (cy >= mt && cy <= mt + ph) svg.appendChild(sEl('circle', { cx: sx(p.tvl_usd).toFixed(1), cy: cy.toFixed(1), r: 2.5, fill: 'var(--c-peer)', opacity: '0.78' }));
    });
    D.rows.slice(0, 60).forEach(function (r) {
      var cy = sy(r.implied_value_usd);
      if (cy >= mt && cy <= mt + ph) svg.appendChild(sEl('circle', { cx: sx(r.tvl_usd).toFixed(1), cy: cy.toFixed(1), r: 2.0, fill: 'var(--info)', opacity: '0.75' }));
    });
    return svg;
  }

  function nearestPeers(r) {
    var lt = Math.log(Math.max(1, r.tvl_usd));
    return D.peers.map(function (p) {
      return { p: p, d: Math.abs(Math.log(Math.max(1, p.tvl_usd)) - lt) + (p.category === r.category ? 0 : 1.1) };
    }).sort(function (a, b) { return a.d - b.d || (a.p.slug < b.p.slug ? -1 : 1); }).slice(0, 5).map(function (x) { return x.p; });
  }

  function readHash() {
    var h = window.location.hash.replace(/^#/, '');
    if (!h) return;
    var p = new URLSearchParams(h);
    if (p.get('tab')) st.tab = p.get('tab');
    if (p.get('v')) st.verdict = p.get('v');
    if (p.get('coh')) st.cohort = p.get('coh');
    if (p.get('cat')) st.cat = p.get('cat');
    if (p.get('ch')) st.chain = p.get('ch');
    if (p.get('q')) st.q = p.get('q');
    if (p.get('dep')) st.dep = p.get('dep');
    if (p.get('drop')) st.drop = Math.max(2, Math.min(15, Number(p.get('drop')) || st.drop));
    if (p.get('wk')) st.wk = Math.max(4, Math.min(26, Number(p.get('wk')) || st.wk));
    if (p.get('p')) st.selected = p.get('p');
    if (p.get('theme')) st.theme = p.get('theme');
  }

  function writeHash() {
    var p = new URLSearchParams();
    if (st.tab !== 'radar') p.set('tab', st.tab);
    if (st.verdict !== 'ALL') p.set('v', st.verdict);
    if (st.cohort !== 'all') p.set('coh', st.cohort);
    if (st.cat !== 'all') p.set('cat', st.cat);
    if (st.chain !== 'all') p.set('ch', st.chain);
    if (st.q) p.set('q', st.q);
    if (st.dep !== 'plan') p.set('dep', st.dep);
    if (st.drop !== mp.default_drop_pct) p.set('drop', String(st.drop));
    if (st.wk !== mp.default_horizon_weeks) p.set('wk', String(st.wk));
    if (st.selected) p.set('p', st.selected);
    if (st.theme !== 'light') p.set('theme', st.theme);
    var s = p.toString();
    window.history.replaceState(null, '', s ? '#' + s : window.location.pathname + window.location.search);
  }

  function vStyle(v) {
    return v === 'FARM' ? { cls: 'v-farm', sym: '▲ ' } : v === 'MARGINAL' ? { cls: 'v-marginal', sym: '◆ ' } : { cls: 'v-skip', sym: '✕ ' };
  }

  function openDetail(slug) {
    var r = D.rows.find(function (x) { return x.slug === slug; });
    if (!r) return;
    st.selected = slug;
    writeHash();
    var rec = recomputeValuation(r), sc = computeFarmScenario(r), vs = vStyle(sc.v), comps = nearestPeers(r);
    var holdDays = st.wk * 7;
    var steps = [
      { t: 'Create a dedicated cold-funded wallet for ' + sc.ch + ' and fund ' + fmtUsd(sc.dep) + ' USDC cleanly.', m: 'Cost: ' + fmtUsd(sc.txFee * 1.5) + ' gas | Time: 10 min' },
      { t: sc.sp.verb(sc.dep, sc.ch), m: 'Cost: ' + fmtUsd(sc.dep) + ' capital, ' + fmtUsd(sc.txFee * 1.5) + ' gas' + (sc.slip > 0 ? ', ' + fmtUsd(sc.slip) + ' spread' : '') + ' | Time: 20 min' },
      { t: 'Execute ' + (sc.sp.act ? 'weekly swap/hedge volume' : 'bi-weekly claim/rebalance checkpoints') + ' for ' + st.wk + ' weeks.', m: 'Cost: ' + fmtUsd(sc.txFee * 0.8 * sc.wa) + ' gas | Time: ' + Math.round(sc.wa * 6) + ' min total' },
      { t: 'Hold for ' + holdDays + ' days (' + Math.round(sc.sw * 100) + '% of ' + mp.season_weeks + 'w season) at ' + (sc.sp.spr * 100).toFixed(1) + '% APR net carry.', m: 'Cost: ' + fmtUsd(sc.carry) + ' carry | Time: ' + holdDays + ' days' },
      { t: 'Claim only on ' + r.name + "'s verified domain; unwind early if TVL falls >30%.", m: 'Cost: ' + fmtUsd(sc.txFee) + ' unwind gas | Time: 12 min' },
      { t: 'Log realized tokens vs ' + fmtUsd(sc.cost) + ' modeled cost (' + sc.v + ': ' + fmtSUsd(sc.ev) + ', ' + fmtSUsd(sc.nph) + '/h).', m: 'Cost: $0 | Time: 6 min' },
    ];

    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('div', { class: 'proto-top' },
          el('span', { class: 'meta-chip', text: 'Rank #' + r.rank + ' / ' + D.board_size }),
          el('span', { class: 'cohort-badge ' + (r.cohort === 'watchlist' ? 'cohort-wl' : r.cohort === 'off_list' ? 'cohort-off' : 'cohort-early'), text: r.cohort === 'watchlist' ? 'Watchlist' : r.cohort === 'off_list' ? 'Off-list >=$50M' : 'Early <$50M' }),
          el('span', { class: 'verdict-pill ' + vs.cls, text: vs.sym + sc.v }),
          r.kin_token ? el('span', { class: 'cohort-badge cohort-kin', text: 'Kin token: ' + r.kin_token }) : null
        ),
        el('h2', { id: 'detail-title', text: r.name }),
        el('p', { class: 'proto-sub', text: (r.category || 'Other') + ' · ' + (r.chains.length ? r.chains.join(', ') : 'Unknown') + ' · Listed ' + (r.listed_at || 'unknown') + ' (' + fmtAge(r.age_days) + ')' })
      ),
      el('form', { method: 'dialog' }, el('button', { type: 'submit', class: 'btn-util', text: 'Close', onclick: function () { st.selected = null; writeHash(); } }))
    ));

    dialog.appendChild(el('div', { class: 'detail-grid' },
      el('section', { class: 'detail-card' },
        el('h3', { text: 'Valuation & Conformal Band' }),
        kv('Snapshot TVL (7d)', fmtUsd(r.tvl_usd) + ' (' + fmtPct(r.change_7d) + ')'),
        kv('Value if launched', fmtUsd(r.conditional_value_usd)),
        kv('Peer token odds', Math.round(r.launch_odds * 100) + '% (z ' + rec.z.toFixed(2) + ', cat ' + (rec.catC >= 0 ? '+' : '') + rec.catC.toFixed(2) + ')'),
        kv('Implied value', fmtUsd(r.implied_value_usd)),
        kv('P25-P75 (50% conformal)', fmtUsd(r.p25_usd) + ' - ' + fmtUsd(r.p75_usd)),
        kv('P10-P90 (80% conformal)', fmtUsd(r.p10_usd) + ' - ' + fmtUsd(r.p90_usd)),
        el('p', { class: 'proto-sub', text: 'Browser recompute: ' + fmtUsd(rec.implied) + ' vs board ' + fmtUsd(r.implied_value_usd) + '. Reflects peers, not a launch guarantee.' })
      ),
      el('section', { class: 'detail-card' },
        el('h3', { text: 'Costed Farm Economics (' + st.wk + 'w, ' + st.drop + '% drop)' }),
        kv('Strategy / chain', sc.sp.kind + ' (' + sc.ch + ')'),
        kv('Capital deployed', fmtUsd(sc.dep) + ' (' + ((sc.dep / Math.max(1, r.tvl_usd)) * 100).toFixed(4) + '% TVL)'),
        kv('Expected gross drop', fmtUsd(sc.drop)),
        kv('Gas + spread + carry', fmtUsd(sc.gas) + ' + ' + fmtUsd(sc.slip) + ' + ' + fmtUsd(sc.carry) + ' = ' + fmtUsd(sc.cost)),
        kv('Net expected value', fmtSUsd(sc.ev), sc.ev >= 0 ? 'pos' : 'neg'),
        kv('Effort / Net per hour', sc.hrs.toFixed(1) + 'h · ' + fmtSUsd(sc.nph) + '/h', sc.nph >= 0 ? 'pos' : 'neg'),
        el('p', { class: 'proto-sub', text: 'FARM requires Net EV > $0 and >= $' + mp.farm_wage_floor + '/h after gas, spread, and net carry.' })
      )
    ));

    dialog.appendChild(el('section', { class: 'detail-sec' },
      el('h3', { text: 'Six-Step Execution Plan' }),
      el('ol', { class: 'plan-list' }, steps.map(function (x) { return el('li', null, el('b', { text: x.t }), el('span', { class: 'plan-meta', text: x.m })); }))
    ));

    dialog.appendChild(el('section', { class: 'detail-sec' },
      el('h3', { text: 'Nearest Traded Peers (Empirical Market Cap Comparables)' }),
      el('table', { class: 'mini-table' },
        el('thead', null, el('tr', null, el('th', { text: 'Peer' }), el('th', { text: 'Category' }), el('th', { class: 'num', text: 'TVL' }), el('th', { class: 'num', text: 'Actual Cap' }), el('th', { class: 'num', text: 'LOO Pred' }), el('th', { class: 'num', text: 'Miss' }))),
        el('tbody', null, comps.map(function (cp) {
          return el('tr', null, el('td', { text: cp.name }), el('td', { text: cp.category || 'Other' }), el('td', { class: 'num', text: fmtUsd(cp.tvl_usd) }), el('td', { class: 'num', text: fmtUsd(cp.mcap_usd) }), el('td', { class: 'num', text: fmtUsd(cp.loo_pred_usd) }), el('td', { class: 'num', text: 'x' + cp.miss_ratio.toFixed(2) }));
        }))
      )
    ));
    if (!dialog.open) dialog.showModal();
  }

  dialog.addEventListener('close', function () {
    st.selected = null;
    writeHash();
    var prev = document.querySelector('tbody tr[data-selected="true"]');
    if (prev) prev.setAttribute('data-selected', 'false');
  });

  function sortTableInPlace(table, button) {
    var th = button.closest('th');
    if (!th) return;
    var col = th.getAttribute('data-col'), type = th.getAttribute('data-type') || 'text';
    var dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
    st.sortCol = col; st.sortDir = dir;
    var cells = table.tHead.rows[0].cells;
    for (var i = 0; i < cells.length; i++) cells[i].removeAttribute('aria-sort');
    th.setAttribute('aria-sort', dir);
    var tbody = table.tBodies[0], idx = th.cellIndex, f = dir === 'ascending' ? 1 : -1;
    var keyed = Array.prototype.map.call(tbody.rows, function (tr) {
      var td = tr.cells[idx], raw = td.getAttribute('data-value');
      return { tr: tr, val: type === 'number' ? Number(raw !== null ? raw : td.textContent) : (raw !== null ? raw : td.textContent.trim()) };
    });
    keyed.sort(function (a, b) {
      if (type === 'number') return f * ((isFinite(a.val) ? a.val : -1e18) - (isFinite(b.val) ? b.val : -1e18));
      return f * coll.compare(String(a.val), String(b.val));
    });
    var mv = typeof tbody.moveBefore === 'function';
    keyed.forEach(function (k) { if (mv) tbody.moveBefore(k.tr, null); else tbody.appendChild(k.tr); });
    statusEl.textContent = 'Sorted by ' + button.textContent.trim() + ', ' + dir + ', ' + keyed.length + ' rows';
  }

  function wireSortableTable(table) {
    table.addEventListener('command', function (ev) { if (ev.command === '--sort' && ev.source) sortTableInPlace(table, ev.source); });
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      Array.prototype.forEach.call(table.tHead.querySelectorAll('button[command="--sort"]'), function (btn) {
        btn.addEventListener('click', function () { sortTableInPlace(table, btn); });
      });
    }
  }

  function buildRadarTable(enriched, maxImp) {
    if (enriched.length === 0) {
      return el('div', { class: 'table-panel' }, el('div', { class: 'empty-state' },
        el('h2', { text: 'No pre-token protocols match the current filters' }),
        el('p', { class: 'proto-sub', text: 'Reset filters to view all ' + D.board_size + ' pre-token protocols.' }),
        el('button', { type: 'button', class: 'btn-util', text: 'Reset filters', onclick: resetFilters })
      ));
    }
    var thSort = function (col, label, type, num) {
      var a = { scope: 'col', 'data-col': col, 'data-type': type, class: num ? 'num' : null };
      if (st.sortCol === col) a['aria-sort'] = st.sortDir;
      return el('th', a, el('button', { type: 'button', commandfor: 'radar-table', command: '--sort', text: label }));
    };
    var lMin = Math.log10(1e5), lMax = Math.log10(Math.max(1e8, maxImp * 3));
    var toP = function (v) { return Math.max(0, Math.min(100, ((Math.log10(Math.max(1e5, v)) - lMin) / (lMax - lMin)) * 100)); };
    var tbody = el('tbody');

    enriched.forEach(function (item) {
      var r = item.row, sc = item.sc, vs = vStyle(sc.v);
      var cCls = r.cohort === 'watchlist' ? 'cohort-wl' : r.cohort === 'off_list' ? 'cohort-off' : 'cohort-early';
      var cTxt = r.cohort === 'watchlist' ? 'Watchlist' : r.cohort === 'off_list' ? 'Off-list' : 'Early';
      var p25x = toP(r.p25_usd), p75x = toP(r.p75_usd), ptx = toP(r.implied_value_usd);

      tbody.appendChild(el('tr', { 'data-slug': r.slug, 'data-selected': st.selected === r.slug ? 'true' : 'false', onclick: function () { openDetail(r.slug); } },
        el('td', { class: 'num-cell', 'data-label': 'Rank', 'data-value': r.rank, text: String(r.rank) }),
        el('td', { 'data-label': 'Protocol', 'data-value': r.name },
          el('div', { class: 'proto-cell' },
            el('div', { class: 'proto-top' },
              el('button', { type: 'button', class: 'proto-btn', text: r.name, onclick: function (e) { e.stopPropagation(); openDetail(r.slug); } }),
              el('span', { class: 'cohort-badge ' + cCls, text: cTxt }),
              r.kin_token ? el('span', { class: 'cohort-badge cohort-kin', text: 'Kin:' + r.kin_token }) : null
            ),
            el('span', { class: 'proto-sub', text: (r.category || 'Other') + ' · ' + (r.chains.length ? r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') : 'n/a') })
          )
        ),
        el('td', { class: 'num-cell', 'data-label': 'TVL', 'data-value': r.tvl_usd, text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num-cell ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), 'data-label': '7d', 'data-value': r.change_7d === null ? -9999 : r.change_7d, text: fmtPct(r.change_7d) }),
        el('td', { class: 'num-cell', 'data-label': 'Age', 'data-value': r.age_days === null ? -1 : r.age_days, text: fmtAge(r.age_days) }),
        el('td', { class: 'num-cell', 'data-label': 'Odds', 'data-value': r.launch_odds },
          el('div', { class: 'odds-cell' }, el('span', { text: Math.round(r.launch_odds * 100) + '%' }), el('span', { class: 'odds-track', 'aria-hidden': 'true' }, el('span', { class: 'odds-fill', style: 'width:' + Math.round(r.launch_odds * 100) + '%' })))
        ),
        el('td', { class: 'num-cell', 'data-label': 'If Launched', 'data-value': r.conditional_value_usd, text: fmtUsd(r.conditional_value_usd) }),
        el('td', { class: 'num-cell', 'data-label': 'Implied (P25-P75)', 'data-value': r.implied_value_usd },
          el('div', { class: 'val-cell' },
            el('span', { class: 'val-main', text: fmtUsd(r.implied_value_usd) }),
            el('div', { class: 'whisker', 'aria-hidden': 'true' },
              el('span', { class: 'whisker-band', style: 'left:' + p25x.toFixed(1) + '%;width:' + Math.max(4, p75x - p25x).toFixed(1) + '%' }),
              el('span', { class: 'whisker-pt', style: 'left:' + Math.max(0, ptx - 1.5).toFixed(1) + '%' })
            ),
            el('span', { class: 'val-range', text: fmtUsd(r.p25_usd) + ' - ' + fmtUsd(r.p75_usd) })
          )
        ),
        el('td', { class: 'num-cell', 'data-label': 'Verdict / Net EV', 'data-value': sc.ev },
          el('div', { class: 'verdict-cell' },
            el('span', { class: 'verdict-pill ' + vs.cls, text: vs.sym + sc.v + ' ' + fmtSUsd(sc.ev) }),
            el('span', { class: 'verdict-sub', text: fmtUsd(sc.drop) + ' drop - ' + fmtUsd(sc.cost) + ' (' + fmtUsd(sc.dep) + ')' })
          )
        ),
        el('td', { class: 'num-cell ' + (sc.nph >= 0 ? 'pos' : 'neg'), 'data-label': 'Net / Hr', 'data-value': sc.nph, text: fmtSUsd(sc.nph) + '/h' })
      ));
    });

    var table = el('table', { id: 'radar-table', class: 'radar-table' },
      el('caption', { id: 'radar-caption', text: 'Pre-token protocols ranked by implied value (if launched x peer-record token odds). Click any row for valuation details, traded peers, and six-step farm plan.' }),
      el('thead', null, el('tr', null, thSort('rank', '#', 'number', 1), thSort('name', 'Protocol', 'text', 0), thSort('tvl', 'TVL', 'number', 1), thSort('chg', '7d', 'number', 1), thSort('age', 'Age', 'number', 1), thSort('odds', 'Odds', 'number', 1), thSort('cond', 'If Launched', 'number', 1), thSort('implied', 'Implied · P25-P75', 'number', 1), thSort('netev', 'Verdict · Net EV', 'number', 1), thSort('nph', 'Net / Hr', 'number', 1))),
      tbody
    );
    wireSortableTable(table);
    return el('div', { class: 'table-panel' }, el('div', { class: 'table-wrap', role: 'region', 'aria-labelledby': 'radar-caption', tabindex: '0' }, table));
  }

  function buildPeersTable() {
    return el('div', { class: 'table-panel' }, el('div', { class: 'table-wrap', role: 'region', 'aria-label': 'Standalone traded peer protocols', tabindex: '0' },
      el('table', { class: 'radar-table' },
        el('caption', { text: 'All ' + D.peers.length + ' standalone traded-token peers separated from the pre-token board and used to fit & cross-validate the model.' }),
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Traded Peer' }), el('th', { scope: 'col', class: 'num', text: 'TVL' }), el('th', { scope: 'col', class: 'num', text: '7d' }), el('th', { scope: 'col', class: 'num', text: 'Age' }), el('th', { scope: 'col', class: 'num', text: 'Actual Cap' }), el('th', { scope: 'col', class: 'num', text: 'LOO Pred' }), el('th', { scope: 'col', class: 'num', text: 'Miss' }))),
        el('tbody', null, D.peers.map(function (p) {
          return el('tr', null, el('td', null, el('b', { text: p.name }), el('div', { class: 'proto-sub', text: (p.category || 'Other') + ' · ' + p.chains.slice(0, 3).join(', ') })), el('td', { class: 'num-cell', text: fmtUsd(p.tvl_usd) }), el('td', { class: 'num-cell ' + (p.change_7d !== null && p.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(p.change_7d) }), el('td', { class: 'num-cell', text: fmtAge(p.age_days) }), el('td', { class: 'num-cell', text: fmtUsd(p.mcap_usd) }), el('td', { class: 'num-cell', text: fmtUsd(p.loo_pred_usd) }), el('td', { class: 'num-cell', text: 'x' + p.miss_ratio.toFixed(2) }));
        }))
      )
    ));
  }

  function exportCsv(list) {
    var hdr = ['rank', 'slug', 'name', 'cohort', 'category', 'tvl_usd', 'launch_odds', 'conditional_value_usd', 'implied_value_usd', 'p25_usd', 'p75_usd', 'deposit_usd', 'net_ev_usd', 'net_per_hour', 'verdict'];
    var lines = [hdr.join(',')].concat(list.map(function (x) {
      var r = x.row, s = x.sc;
      return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', r.cohort, '"' + (r.category || '') + '"', r.tvl_usd, r.launch_odds, r.conditional_value_usd, r.implied_value_usd, r.p25_usd, r.p75_usd, s.dep, s.ev.toFixed(2), s.nph.toFixed(2), s.v].join(',');
    }));
    var url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    var a = el('a', { href: url, download: 'verdict-radar-' + D.as_of + '.csv' });
    a.click();
    URL.revokeObjectURL(url);
  }

  function resetFilters() {
    st.verdict = 'ALL'; st.cohort = 'all'; st.cat = 'all'; st.chain = 'all'; st.q = '';
    st.dep = 'plan'; st.drop = mp.default_drop_pct; st.wk = mp.default_horizon_weeks;
    writeHash(); render();
  }

  function render() {
    document.documentElement.setAttribute('data-theme', st.theme);
    var audit = verifyBoardAgreement();
    var all = D.rows.map(function (r) { return { row: r, sc: computeFarmScenario(r) }; });
    var vc = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    all.forEach(function (x) { vc[x.sc.v]++; });
    var q = st.q.trim().toLowerCase();
    var filt = all.filter(function (x) {
      var r = x.row;
      if (st.verdict !== 'ALL' && x.sc.v !== st.verdict) return false;
      if (st.cohort !== 'all' && r.cohort !== st.cohort) return false;
      if (st.cat !== 'all' && (r.category || 'Other') !== st.cat) return false;
      if (st.chain !== 'all' && r.chains.indexOf(st.chain) < 0) return false;
      return !q || (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) >= 0;
    });

    var cats = Array.from(new Set(D.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(D.rows.reduce(function (a, r) { return a.concat(r.chains); }, []))).sort();
    var maxImp = D.rows.length ? D.rows[0].implied_value_usd : 1e8;
    var fTvl = filt.reduce(function (s, x) { return s + x.row.tvl_usd; }, 0);
    var fImp = filt.reduce(function (s, x) { return s + x.row.implied_value_usd; }, 0);

    root.textContent = '';
    root.appendChild(el('header', { class: 'masthead' },
      el('div', { class: 'brand' }, el('span', { class: 'brand-dot', 'aria-hidden': 'true' }), el('h1', { id: 'main-title', tabindex: '-1', text: 'Verdict Radar' }), el('span', { class: 'brand-sub', text: 'Pre-token protocol ledger, valued from peer record and costed in $/hour' })),
      el('div', { class: 'meta-bar' }, el('span', { class: 'meta-chip', text: 'Snapshot ' + D.as_of }), el('span', { class: 'meta-chip', text: D.model_version }), el('span', { class: 'meta-chip', text: D.total_protocols + ' protocols · offline' }), el('button', { type: 'button', class: 'theme-btn', text: st.theme === 'dark' ? 'Light theme' : 'Dark theme', onclick: function () { st.theme = st.theme === 'dark' ? 'light' : 'dark'; writeHash(); render(); } }))
    ));

    var kpi = function (lbl, val, sm, note, cls) {
      return el('div', { class: 'kpi-card ' + (cls || '') }, el('span', { class: 'kpi-label', text: lbl }), el('div', { class: 'kpi-val', text: val }, sm ? el('small', { text: sm }) : null), el('span', { class: 'kpi-note', text: note }));
    };
    root.appendChild(el('section', { class: 'kpi-grid', 'aria-label': 'Validation highlights' },
      kpi('Walk-Forward Miss', 'x' + mp.val_wf_med_miss.toFixed(2), 'vs x' + D.val_ablation[0].wf_metric.toFixed(2) + ' flat', mp.val_wf_test_n + ' newer priced by ' + mp.val_wf_train_n + ' older; LOO x' + mp.val_loo_med_miss.toFixed(2)),
      kpi('Conformal Honesty', mp.val_loo_cov50 + '% · ' + mp.val_loo_cov80 + '%', null, 'LOO inside P25-P75 (50%) & P10-P90 (80%); WF ' + mp.val_wf_cov50 + '% · ' + mp.val_wf_cov80 + '%', 'is-info'),
      kpi('Token Odds Brier', mp.odds_cv_brier.toFixed(3), 'vs ' + mp.odds_cv_base_brier.toFixed(3) + ' base', '10-fold ' + mp.odds_cv_acc + '% right; WF ' + mp.odds_wf_brier.toFixed(3) + ' vs ' + mp.odds_wf_base_brier.toFixed(3), 'is-info'),
      kpi('Double-Tested Terms', '2 of 5 · 4 of 5', null, 'Kept for value · token odds; noisy terms tested & dropped'),
      kpi('Worth Farming (>=$' + mp.farm_wage_floor + '/h)', vc.FARM + ' of ' + D.board_size, null, vc.MARGINAL + ' marginal, ' + vc.SKIP + ' skip net of gas, spread, carry', 'is-warn'),
      kpi('Watchlist Ranked', D.watchlist_size + ' / ' + D.watchlist_size, null, '+' + D.off_list_size + ' off-list >=$50M, +' + D.early_size + ' early <$50M')
    ));

    var tokSum = D.accounting[3].count + D.accounting[4].count + D.accounting[5].count;
    var exSum = D.accounting[6].count + D.accounting[7].count + D.accounting[8].count + D.accounting[9].count;
    root.appendChild(el('section', { class: 'acct-box', 'aria-label': 'Protocol accounting and self-audit' },
      el('div', { class: 'acct-head' }, el('span', { class: 'acct-title', text: 'Protocol Accounting: Every Snapshot Row Reconciled' }), el('span', { class: 'acct-sum', text: D.total_protocols + ' = ' + D.board_size + ' ranked pre-token + ' + tokSum + ' tokenized + ' + exSum + ' excluded pre-token' })),
      el('div', { class: 'seg-bar', role: 'img', 'aria-label': 'Segmented bar of all 758 protocols' }, D.accounting.map(function (g) { return el('span', { class: 'seg-item', style: 'flex:' + g.count + ';background:var(' + g.color_token + ')', title: g.label + ': ' + g.count }); })),
      el('div', { class: 'acct-legend' }, D.accounting.map(function (g) { return el('span', null, el('span', { class: 'leg-dot', style: 'background:var(' + g.color_token + ')' }), g.label + ' ', el('b', { text: String(g.count) })); })),
      el('div', { class: 'audit-strip' },
        el('span', { class: 'audit-pill' + (audit.ok ? '' : ' is-fail'), text: (audit.ok ? '✓ ' : '✕ ') + audit.match + '/' + D.board_size + ' rows recomputed in browser' }),
        el('span', { class: 'audit-pill' + (audit.mono ? '' : ' is-fail'), text: (audit.mono ? '✓ ' : '✕ ') + 'ranks 1-' + D.board_size + ' monotone' }),
        el('span', { class: 'audit-pill' + (audit.totOk ? '' : ' is-fail'), text: (audit.totOk ? '✓ ' : '✕ ') + 'board total ' + fmtUsd(audit.total) + ' verified' }),
        el('span', { class: 'audit-pill' + (audit.wlOk ? '' : ' is-fail'), text: (audit.wlOk ? '✓ ' : '✕ ') + 'watchlist ' + audit.wl + '/' + D.watchlist_size }),
        el('span', { class: 'audit-pill' + (audit.acctOk ? '' : ' is-fail'), text: (audit.acctOk ? '✓ ' : '✕ ') + 'ledger ' + audit.asum + '/' + D.total_protocols + ' protocols' })
      )
    ));

    var sTag = function (s) { return el('span', { class: 'tag ' + (s === 'baseline' ? 'tag-base' : s === 'kept' ? 'tag-kept' : 'tag-drop'), text: s === 'tested_dropped' ? 'dropped' : s }); };
    var abTable = function (rows, c1, c2, fmtFn) {
      return el('table', { class: 'mini-table' },
        el('thead', null, el('tr', null, el('th', { text: 'Term' }), el('th', { class: 'num', text: c1 }), el('th', { class: 'num', text: c2 }), el('th', { text: 'Rule' }))),
        el('tbody', null, rows.map(function (a) {
          return el('tr', { class: a.status === 'kept' ? 'is-kept' : a.status === 'tested_dropped' ? 'is-dropped' : '' }, el('td', { text: a.step }), el('td', { class: 'num', text: fmtFn(a.cv_metric) }), el('td', { class: 'num', text: fmtFn(a.wf_metric) }), el('td', null, sTag(a.status)));
        }))
      );
    };
    root.appendChild(el('section', { class: 'evidence-grid', 'aria-label': 'Out-of-sample evidence' },
      el('div', { class: 'ev-card' }, el('div', { class: 'ev-head' }, el('h2', { text: 'Value Model Ablation (' + D.peers_with_mcap + ' peers)' }), el('span', { class: 'ev-sub', text: 'median miss' })), abTable(D.val_ablation, 'LOO', 'Walk-Fwd', function (v) { return 'x' + v.toFixed(2); }), el('p', { class: 'ev-sub', text: 'ln(Cap) = ' + mp.val_intercept.toFixed(2) + ' + ' + mp.val_slope_log_tvl.toFixed(2) + ' ln(TVL/$100M) ' + mp.val_slope_log_age.toFixed(2) + ' ln(1+yrs). P25-P75 factor x' + mp.val_q50_mult.toFixed(2) + '.' })),
      el('div', { class: 'ev-card' }, el('div', { class: 'ev-head' }, el('h2', { text: 'Token Odds Ablation (' + D.standalone_size + ' peers)' }), el('span', { class: 'ev-sub', text: 'Brier score' })), abTable(D.odds_ablation, '10-Fold', 'Walk-Fwd', function (v) { return v.toFixed(3); }), el('p', { class: 'ev-sub', text: 'Base rate ' + Math.round(mp.odds_base_rate * 100) + '%. Logit: age +' + mp.odds_weights.age.toFixed(2) + ', size +' + mp.odds_weights.size.toFixed(2) + ', 7d ' + mp.odds_weights.growth.toFixed(2) + ' + shrunk category.' })),
      el('div', { class: 'ev-card' }, el('div', { class: 'ev-head' }, el('h2', { text: 'Cap vs TVL & Conformal Band' }), el('span', { class: 'ev-sub', text: '92 traded (amber) · 60 board (blue)' })), el('figure', { class: 'chart-fig' }, buildScatterSvg(), el('figcaption', { text: 'Shaded P25-P75 band (x' + mp.val_q50_mult.toFixed(2) + '). ' + mp.val_within_3x_loo + '% LOO and ' + mp.val_within_3x_wf + '% WF peers fall within x3.' })))
    ));

    var tabR = el('button', { type: 'button', role: 'tab', class: 'tab-btn', id: 'tab-radar', 'aria-selected': st.tab === 'radar' ? 'true' : 'false', text: 'Pre-Token Radar (' + D.board_size + ')', onclick: function () { st.tab = 'radar'; writeHash(); render(); } });
    var tabP = el('button', { type: 'button', role: 'tab', class: 'tab-btn', id: 'tab-peers', 'aria-selected': st.tab === 'peers' ? 'true' : 'false', text: 'Traded Peers (' + D.peers.length + ')', onclick: function () { st.tab = 'peers'; writeHash(); render(); } });
    var tabList = el('div', { class: 'tablist', role: 'tablist', 'aria-label': 'Board views' }, tabR, tabP);
    tabList.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        st.tab = st.tab === 'radar' ? 'peers' : 'radar'; writeHash(); render();
        var act = document.getElementById(st.tab === 'radar' ? 'tab-radar' : 'tab-peers');
        if (act) act.focus();
      }
    });
    var pill = function (lbl, p, fn) { return el('button', { type: 'button', class: 'pill-btn', 'aria-pressed': p ? 'true' : 'false', text: lbl, onclick: fn }); };
    var sIn = el('input', { type: 'search', id: 'search-q', value: st.q, placeholder: 'Name, category, chain' });
    sIn.addEventListener('input', function () { st.q = sIn.value; writeHash(); render(); });
    var cSel = el('select', { id: 'cat-sel' }, el('option', { value: 'all', text: 'All categories' }), cats.map(function (c) { return el('option', { value: c, text: c, selected: c === st.cat ? 'selected' : null }); }));
    cSel.addEventListener('change', function () { st.cat = cSel.value; writeHash(); render(); });
    var chSel = el('select', { id: 'chain-sel' }, el('option', { value: 'all', text: 'All chains' }), chains.map(function (c) { return el('option', { value: c, text: c, selected: c === st.chain ? 'selected' : null }); }));
    chSel.addEventListener('change', function () { st.chain = chSel.value; writeHash(); render(); });
    var dSel = el('select', { id: 'dep-sel' }, [['plan', 'Plan size'], ['2000', '$2,000'], ['10000', '$10,000'], ['25000', '$25,000']].map(function (o) { return el('option', { value: o[0], text: o[1], selected: st.dep === o[0] ? 'selected' : null }); }));
    dSel.addEventListener('change', function () { st.dep = dSel.value; writeHash(); render(); });
    var drSl = el('input', { type: 'range', id: 'drop-range', min: '2', max: '15', step: '1', value: String(st.drop) });
    drSl.addEventListener('input', function () { st.drop = Number(drSl.value); writeHash(); render(); });
    var wkSl = el('input', { type: 'range', id: 'wk-range', min: '4', max: '26', step: '2', value: String(st.wk) });
    wkSl.addEventListener('input', function () { st.wk = Number(wkSl.value); writeHash(); render(); });

    root.appendChild(el('search', { class: 'controls-bar', 'aria-label': 'Filter and farm controls' },
      el('div', { class: 'ctrl-row' },
        tabList,
        el('div', { class: 'pill-group', role: 'group', 'aria-label': 'Verdict filter' },
          pill('All ' + D.board_size, st.verdict === 'ALL', function () { st.verdict = 'ALL'; writeHash(); render(); }),
          pill('▲ Farm ' + vc.FARM, st.verdict === 'FARM', function () { st.verdict = 'FARM'; writeHash(); render(); }),
          pill('◆ Marginal ' + vc.MARGINAL, st.verdict === 'MARGINAL', function () { st.verdict = 'MARGINAL'; writeHash(); render(); }),
          pill('✕ Skip ' + vc.SKIP, st.verdict === 'SKIP', function () { st.verdict = 'SKIP'; writeHash(); render(); })
        ),
        el('div', { class: 'pill-group', role: 'group', 'aria-label': 'Cohort filter' },
          pill('All tiers', st.cohort === 'all', function () { st.cohort = 'all'; writeHash(); render(); }),
          pill('Watchlist ' + D.watchlist_size, st.cohort === 'watchlist', function () { st.cohort = 'watchlist'; writeHash(); render(); }),
          pill('Off-list ' + D.off_list_size, st.cohort === 'off_list', function () { st.cohort = 'off_list'; writeHash(); render(); }),
          pill('Early ' + D.early_size, st.cohort === 'early', function () { st.cohort = 'early'; writeHash(); render(); })
        ),
        el('span', { class: 'view-summary', text: st.tab === 'radar' ? filt.length + ' of ' + D.board_size + ' shown · ' + fmtUsd(fTvl) + ' TVL · ' + fmtUsd(fImp) + ' implied' : D.peers.length + ' traded peers' })
      ),
      st.tab === 'radar' ? el('div', { class: 'ctrl-row' },
        el('div', { class: 'field-inline' }, el('label', { for: 'search-q', text: 'Search' }), sIn),
        el('div', { class: 'field-inline' }, el('label', { for: 'cat-sel', text: 'Category' }), cSel),
        el('div', { class: 'field-inline' }, el('label', { for: 'chain-sel', text: 'Chain' }), chSel),
        el('div', { class: 'field-inline' }, el('label', { for: 'dep-sel', text: 'Deposit' }), dSel),
        el('div', { class: 'field-inline' }, el('label', { for: 'drop-range', text: 'Drop' }), drSl, el('span', { class: 'range-readout', text: st.drop + '%' })),
        el('div', { class: 'field-inline' }, el('label', { for: 'wk-range', text: 'Horizon' }), wkSl, el('span', { class: 'range-readout', text: st.wk + 'w' })),
        el('button', { type: 'button', class: 'btn-util', text: 'Reset', onclick: resetFilters }),
        el('button', { type: 'button', class: 'btn-util', text: 'CSV', onclick: function () { exportCsv(filt); } })
      ) : null
    ));

    root.appendChild(st.tab === 'radar' ? buildRadarTable(filt, maxImp) : buildPeersTable());
    root.setAttribute('aria-busy', 'false');
    var firstLoad = !window.__radarReady;
    window.__radarReady = true;
    if (firstLoad && st.selected && !dialog.open) openDetail(st.selected);
  }

  readHash();
  render();
})();
