// Admin "Placements" tab: sub-contractor requests -> candidates -> started -> fee paid.
// Needs worker-trades.js, us-states.js, job-config.js, admin-leads.js (normalizePhone) and escHtml().

var REQ_STATUSES = { new: '🔔 New (from website)', open: 'Open', filled: 'Filled', closed: 'Closed' };
var STAGES = { candidate: 'Candidate', applied: 'Applied', sent: 'Sent to company', interview: 'Interview',
               started: 'Started work', invoiced: 'Invoiced', paid: 'Paid', rejected: 'Rejected' };
var REQ_FIELDS = ['company_name','contact_name','contact_phone','contact_email','service_type','trade','trade_other','headcount','pay_rate','housing_provided','daily_allowance','state','city','start_date','end_date','fee_helper','fee_expert','form_url','status','notes'];
var _reqs = [], _places = [], _people = [], _reqId = null, _editId = null, _groupFor = null;
// shared by every trade of one company request
var GROUP_FIELDS = ['service_type','company_name','contact_name','contact_phone','contact_email','agreement_signed'];

function $id(id) { return document.getElementById(id); }
function money(n) { return '$' + Number(n || 0).toLocaleString('en-US'); }
function plMessage(text, isError) {
  var el = $id('pl-msg');
  el.textContent = text;
  el.style.color = isError ? 'var(--c-accent)' : 'var(--c-green)';
}
// staffing requests have no one-time hiring fee
function isStaffing(r) { return !!r && r.service_type === 'staffing'; }
function toggleFeeFields() {
  var off = $id('req-service_type').value === 'staffing';
  ['fee_helper','fee_expert'].forEach(function(f){ $id('req-' + f).closest('label').style.display = off ? 'none' : ''; });
}
function tradeName(r) {
  if (r.trade === 'other' && r.trade_other) return r.trade_other;
  return TRADE_LABELS[r.trade] ? TRADE_LABELS[r.trade].en : r.trade;
}
function toggleOtherTrade() { $id('req-trade_other').style.display = $id('req-trade').value === 'other' ? '' : 'none'; }
function currentRequest() { return _reqs.find(function(r){ return r.id === _reqId; }); }

function summarize(list) {
  var s = { total: 0, sent: 0, started: 0, due: 0, paid: 0 };
  list.forEach(function(p) {
    if (p.stage === 'rejected') return;
    s.total++;
    if (['sent','interview','started','invoiced','paid'].indexOf(p.stage) !== -1) s.sent++;
    if (['started','invoiced','paid'].indexOf(p.stage) !== -1) s.started++;
    if (p.stage === 'started' || p.stage === 'invoiced') s.due += Number(p.fee || 0);
    if (p.stage === 'paid') s.paid += Number(p.fee || 0);
  });
  return s;
}

async function loadPlacements() {
  if (!$id('req-trade').options.length) {
    fillCategorySelect($id('req-trade'), 'Trade…', function(c){ return c.en; });
    fillStateCodeOptions($id('req-state'), 'State…');
  }
  $id('req-service_type').onchange = toggleFeeFields;
  $id('req-trade').onchange = toggleOtherTrade;
  toggleFeeFields();
  toggleOtherTrade();
  var sb = getSupabase();
  var r = await sb.from('staff_requests').select('*').order('created_at', { ascending: false });
  var p = await sb.from('placements').select('*').order('created_at', { ascending: true });
  // candidates to pick from: form leads and registered workers (the admin may read both)
  var l = await sb.from('worker_leads').select('phone, full_name, state, main_trade_key, trade_fixed, other_trade_key, years, english, transport, certs, consent_share, status, ref_name, ref_phone');
  var m = await sb.from('businesses').select('business_name, whatsapp_phone, service_area, staffing_types, staffing_type_other, account_status, referrer_name, referrer_phone').eq('is_worker', true);
  var n = await sb.from('worker_admin').select('phone, status');
  var err = r.error || p.error || l.error || m.error || n.error;
  if (err) { plMessage('Could not load: ' + err.message, true); return; }
  // keep the trades of one request next to each other, newest request first
  var newest = {};
  r.data.forEach(function(x){ if (!newest[x.group_id] || x.created_at > newest[x.group_id]) newest[x.group_id] = x.created_at; });
  r.data.forEach(function(q){ if (q.trade) q.trade = tradeKey(q.trade); });
  _reqs = r.data.sort(function(a, b){ return newest[b.group_id].localeCompare(newest[a.group_id]) || a.group_id.localeCompare(b.group_id) || String(a.trade).localeCompare(String(b.trade)); });
  _places = p.data;
  var byPhone = {};
  (m.data || []).filter(function(w){ return w.account_status === 'active'; }).forEach(function(w) {
    var phone = normalizePhone(w.whatsapp_phone);
    if (phone) byPhone[phone] = { phone: phone, name: w.business_name || '', source: 'member', share: false,
      trades: workerTradeKeys(w), state: memberState(w.service_area),
      refPhone: normalizePhone(w.referrer_phone), refName: w.referrer_name || '' };
  });
  (l.data || []).forEach(function(x) {   // a lead carries the sharing consent, so it wins
    if (x.status === 'rejected') return;
    byPhone[x.phone] = { phone: x.phone, name: x.full_name || '', source: 'lead', share: !!x.consent_share,
      trades: [x.trade_fixed || x.main_trade_key, x.other_trade_key].filter(Boolean).map(tradeKey), state: x.state || '', lead: x,
      refPhone: normalizePhone(x.ref_phone) || (byPhone[x.phone] || {}).refPhone, refName: x.ref_name || (byPhone[x.phone] || {}).refName };
  });
  // rejected on the Workers tab
  n.data.forEach(function(x){ if (x.status === 'rejected') delete byPhone[x.phone]; });
  _people = Object.values(byPhone);
  renderRequests();
  showNewRequests(countRequests(_reqs.filter(function(r){ return r.status === 'new'; })));
}

function countRequests(rows) { return new Set(rows.map(function(r){ return r.group_id; })).size; }

function showNewRequests(n) {
  var link = $id('nav-placements');
  link.lastChild.textContent = ' Placements' + (n ? ' (' + n + ' new)' : '');
}

// count new website requests as soon as the admin page opens
async function checkNewRequests() {
  var res = await getSupabase().from('staff_requests').select('group_id').eq('status', 'new');
  if (!res.error) showNewRequests(countRequests(res.data));
}
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('load', function(){ setTimeout(checkNewRequests, 1500); });

// registered workers store the state name at the end of service_area; none means Georgia
function memberState(area) {
  return stateInArea(area) || 'Georgia';
}

// one company request (all its trades) per page, numbered in the order received
var _pageGroup = null;   // null = the newest request
function requestGroups() {
  var first = {};
  _reqs.forEach(function(r){ if (!first[r.group_id] || r.created_at < first[r.group_id]) first[r.group_id] = r.created_at; });
  return Object.keys(first).sort(function(a, b){ return String(first[a]).localeCompare(String(first[b])); });
}

function goToPage(n) {
  var groups = requestGroups();
  _pageGroup = groups[Math.max(0, Math.min(groups.length - 1, n))];
  _reqId = null;
  clearRequestForm();
  renderRequests();
}

function renderPager() {
  var groups = requestGroups();
  if (groups.indexOf(_pageGroup) === -1) _pageGroup = groups.length ? groups[groups.length - 1] : null;
  var at = groups.indexOf(_pageGroup);
  var button = function(label, n, off) { return '<button class="btn-save" onclick="goToPage(' + n + ')"' + (off ? ' disabled style="opacity:0.35;cursor:default"' : '') + '>' + label + '</button>'; };
  var options = groups.map(function(g, i) {
    var r = _reqs.find(function(x){ return x.group_id === g; });
    return '<option value="' + i + '"' + (i === at ? ' selected' : '') + '>' + (i + 1) + '. ' + escHtml(String(r.company_name)) +
      (_reqs.some(function(x){ return x.group_id === g && x.status === 'new'; }) ? ' 🔔' : '') + '</option>';
  }).join('');
  $id('pl-pager').innerHTML = groups.length ? button('◀ Prev', at - 1, at <= 0) +
    ' <select class="filter-select" onchange="goToPage(Number(this.value))">' + options + '</select> ' +
    button('Next ▶', at + 1, at >= groups.length - 1) + ' <span style="font-size:12px;color:var(--c-muted)">Request ' + (at + 1) + ' of ' + groups.length + '</span>' : '';
}

function renderRequests() {
  var e = function(v){ return escHtml(v == null ? '' : String(v)); };
  var td = '<td style="font-size:12px;vertical-align:top">';
  var all = summarize(_places);
  $id('pl-totals').textContent = _reqs.filter(function(r){ return r.status === 'open'; }).length + ' open trade requests · ' +
    all.started + ' started · fees due ' + money(all.due) + ' · collected ' + money(all.paid);
  renderPager();
  $id('req-table-body').innerHTML = _reqs.filter(function(r){ return r.group_id === _pageGroup; }).map(function(r) {
    var s = summarize(_places.filter(function(p){ return p.request_id === r.id; }));
    var same = _reqs.filter(function(x){ return x.group_id === r.group_id; });
    var part = same.length > 1 ? '<div style="color:var(--c-accent)">Trade ' + (same.indexOf(r) + 1) + ' of ' + same.length + '</div>' : '';
    return '<tr data-id="' + e(r.id) + '"' + (r.id === _reqId ? ' style="background:var(--c-green-light)"' : '') + '>' +
      td + '<strong>' + e(r.company_name) + '</strong><div style="color:var(--c-muted)">' + e(r.contact_name) + ' ' + e(r.contact_phone) + '</div>' + part + '</td>' +
      td + e(tradeName(r)) + ' × ' + e(r.headcount || '?') +
        '<div style="color:var(--c-muted)">' + e([r.city, r.state].filter(Boolean).join(', ')) + '</div></td>' +
      td + (r.service_type === 'staffing' ? '<b>STAFFING</b><br>' : '<b>Direct hire</b><br>') + (r.pay_rate == null ? '—' : money(r.pay_rate) + '/hr') + '<div style="color:var(--c-muted)">Housing: ' +
        (r.housing_provided == null ? '—' : r.housing_provided ? 'Y' : 'N') + ' · Allowance: ' + (r.daily_allowance == null ? '—' : money(r.daily_allowance) + '/day') + '</div></td>' +
      td + e(r.start_date || '—') + '<div style="color:var(--c-muted)">to ' + e(r.end_date || '—') + '</div></td>' +
      td + (isStaffing(r) ? '— (staffing)' : 'Helper ' + (r.fee_helper == null ? '—' : money(r.fee_helper)) + '<br>Expert ' + (r.fee_expert == null ? '—' : money(r.fee_expert))) + '</td>' +
      td + (r.agreement_signed ? '✅ Signed' : '⚠️ Not signed') + '</td>' +
      td + s.total + ' / ' + s.sent + ' / ' + s.started + '</td>' +
      td + money(s.due) + ' / ' + money(s.paid) + '</td>' + td + e(REQ_STATUSES[r.status]) + (r.notes ? '<div style="color:var(--c-muted);max-width:180px">' + e(r.notes) + '</div>' : '') + '</td>' +
      td + '<button class="btn-save" onclick="openRequest(this)">Candidates</button> ' +
        '<button class="btn-save" onclick="editRequest(this)">Edit</button> ' +
        '<button class="btn-save" onclick="addTrade(this)">+ Trade</button> ' +
        '<button class="btn-suspend" onclick="deleteRequest(this)">Delete</button></td></tr>';
  }).join('') || '<tr><td colspan="10" style="text-align:center;color:var(--c-muted);padding:20px">No requests yet.</td></tr>';
  renderCandidates();
}

function levelFee(r, level) {
  if (isStaffing(r)) return null;
  var fee = level === 'helper' ? r.fee_helper : level === 'expert' ? r.fee_expert : null;
  return fee == null ? null : fee;
}

function rowId(el) { return el.closest('tr').dataset.id; }

function clearRequestForm() {
  _editId = null;
  _groupFor = null;
  REQ_FIELDS.forEach(function(f){ $id('req-' + f).value = f === 'status' ? 'open' : f === 'service_type' ? 'direct' : ''; });
  $id('req-agreement').checked = false;
  $id('req-save').textContent = 'Add request';
  toggleOtherTrade();
  toggleFeeFields();
}

function editRequest(el) {
  var r = _reqs.find(function(x){ return x.id === rowId(el); });
  _editId = r.id;
  _groupFor = r.group_id;
  REQ_FIELDS.forEach(function(f){ $id('req-' + f).value = r[f] == null ? '' : r[f]; });
  $id('req-agreement').checked = !!r.agreement_signed;
  $id('req-save').textContent = 'Save changes';
  toggleOtherTrade();
  toggleFeeFields();
  $id('req-company_name').focus();
}

// same company, another trade: copy the shared fields, leave the trade terms blank
function addTrade(el) {
  var r = _reqs.find(function(x){ return x.id === rowId(el); });
  editRequest(el);
  _editId = null;
  ['trade','trade_other','headcount','pay_rate','housing_provided','daily_allowance','fee_helper','fee_expert'].forEach(function(f){ $id('req-' + f).value = ''; });
  $id('req-save').textContent = 'Add trade for ' + r.company_name;
  toggleOtherTrade();
  $id('req-trade').focus();
}

async function saveRequest() {
  var data = {};
  REQ_FIELDS.forEach(function(f){ data[f] = $id('req-' + f).value.trim() || null; });
  if (data.housing_provided) data.housing_provided = data.housing_provided === 'true';
  if (data.start_date && data.end_date && data.end_date < data.start_date) { plMessage('Finish date is before the start date.', true); return; }
  data.agreement_signed = $id('req-agreement').checked;
  if (data.trade !== 'other') data.trade_other = null;
  if (data.service_type === 'staffing') { data.fee_helper = null; data.fee_expert = null; }
  if (!data.company_name) { plMessage('Company name is required.', true); return; }
  var sb = getSupabase().from('staff_requests');
  if (!_editId && _groupFor) data.group_id = _groupFor;
  var res = _editId ? await sb.update(data).eq('id', _editId) : await sb.insert(data);
  if (!res.error && _groupFor) {   // company, contact and agreement apply to all its trades
    var shared = {};
    GROUP_FIELDS.forEach(function(f){ shared[f] = data[f]; });
    res = await getSupabase().from('staff_requests').update(shared).eq('group_id', _groupFor);
  }
  if (res.error) { plMessage('Not saved: ' + res.error.message, true); return; }
  if (!_editId && !_groupFor) { _pageGroup = null; _reqId = null; }
  clearRequestForm();
  plMessage('✓ Request saved');
  await loadPlacements();
}

async function deleteRequest(el) {
  var id = rowId(el);
  var mine = _places.filter(function(p){ return p.request_id === id; });
  if (summarize(mine).started) { plMessage('Someone already started on this request. Set it to Closed instead, so the fee record stays.', true); return; }
  if (!confirm('Permanently delete this request and its ' + mine.length + ' candidates?')) return;
  var res = await getSupabase().from('staff_requests').delete().eq('id', id);
  if (res.error) { plMessage('Not deleted: ' + res.error.message, true); return; }
  if (_reqId === id) _reqId = null;
  await loadPlacements();
}

function openRequest(el) {
  _reqId = rowId(el);
  var r = currentRequest();
  $id('pick-trade').checked = !!(r.trade && r.trade !== 'other' && TRADE_LABELS[r.trade]);
  $id('pick-state').checked = false;
  $id('pick-search').value = '';
  renderRequests();
}

// what Form Leads / Workers know about a candidate, looked up live by phone
function personInfo(p) {
  var x = _people.find(function(y){ return y.phone === p.phone; });
  if (!x) return { name: p.worker_name, line: '⚠️ Number not in Form Leads or Workers', missing: true };
  var l = x.lead || {};
  return { name: p.worker_name || x.name, line: [x.state, l.pay, x.source].filter(Boolean).join(' · ') };
}

// people this candidate invited
function teamOf(phone) { return _people.filter(function(x){ return x.refPhone === phone && x.phone !== phone; }); }
function referralInfo(p) {
  var x = _people.find(function(y){ return y.phone === p.phone; }) || {};
  var by = x.refPhone && _people.find(function(y){ return y.phone === x.refPhone; });
  var name = by ? by.name : x.refName;
  var team = teamOf(p.phone);
  return (name ? '<div>Referred by ' + escHtml(name) + '</div>' : '') + (team.length
    ? '<div title="' + escHtml(team.map(function(t){ return t.name; }).join(', ')) + '">Brought ' + team.length +
      ' <button class="btn-save" onclick="addTeam(this)">+ Add team</button></div>' : '');
}
// each team member goes to the company's row for their own trade, never to another one
function addTeam(el) {
  var id = el.closest('tr').dataset.id;
  var p = _places.find(function(x){ return String(x.id) === id; });
  var here = requestOf(p);
  var group = [here].concat(_reqs.filter(function(q){ return q.group_id === here.group_id && q.id !== here.id; }));
  var used = {};
  _places.forEach(function(x){ if (group.some(function(q){ return q.id === x.request_id; })) used[x.phone] = true; });
  var rows = [], unmatched = [];
  teamOf(p.phone).filter(function(t){ return !used[t.phone]; }).forEach(function(t) {
    // trades are listed main trade first, so that one wins over the screen the button was on
    var fit;
    t.trades.some(function(k){ return (fit = group.find(function(q){ return q.trade === k; })); });
    if (!fit) { unmatched.push(t.name); return; }
    var row = newPlacement(t.phone, 'candidate'); row.request_id = fit.id; rows.push(row);
  });
  if (unmatched.length) alert('Not added, no matching trade in this company request: ' + unmatched.join(', ') + '\nUse "Add from Form Leads" if you still want them.');
  if (!rows.length) { if (!unmatched.length) plMessage('Their team is already on the list'); return; }
  var where = rows.map(function(row) {
    var q = _reqs.find(function(x){ return x.id === row.request_id; });
    return row.worker_name + ' \u2192 ' + tradeName(q);
  }).join(', ');
  return insertPlacements(rows).then(function(){ plMessage('\u2713 Added: ' + where); });
}

// does the candidate's trade fit what this request needs?
function tradeMatch(r, p) {
  var x = _people.find(function(y){ return y.phone === p.phone; });
  var names = (x ? x.trades : []).map(function(k){ return TRADE_LABELS[k] ? TRADE_LABELS[k].en : k; }).join(', ');
  var badge = function(text, color) { return '<span style="font-weight:600;color:var(--c-' + color + ')">' + text + '</span>'; };
  var shown = names ? '<div>' + escHtml(names) + '</div>' : '';
  if (!names) return badge('❔ Trade unknown', 'muted');
  if (!r.trade || r.trade === 'other') return shown + badge('❔ Check by hand', 'muted');
  return shown + (x.trades.indexOf(r.trade) !== -1 ? badge('✅ Match', 'green') : badge('⚠️ Different', 'accent'));
}

var _fullList = false;   // show every trade of the company in one table
function toggleFullList() { _fullList = !_fullList; renderCandidates(); }
function requestOf(p) { return _reqs.find(function(x){ return x.id === p.request_id; }); }

function renderCandidates() {
  var r = currentRequest();
  $id('pl-detail').style.display = r ? 'block' : 'none';
  if (!r) return;
  var e = function(v){ return escHtml(v == null ? '' : String(v)); };
  var td = '<td style="font-size:12px;vertical-align:top">';
  var trades = _fullList ? companyTrades() : [r];
  var mine = [];
  trades.forEach(function(t){ mine = mine.concat(_places.filter(function(p){ return p.request_id === t.id; })); });
  $id('full-toggle').textContent = _fullList ? '↩ One trade only' : '👥 All trades list';
  var box = $id('cand-table-body').closest ? $id('cand-table-body').closest('.table-card') : null;
  if (box) box.style.maxHeight = _fullList ? 'none' : '420px';
  $id('pl-title').textContent = 'Candidates — ' + r.company_name + (_fullList
    ? ' · All trades · ' + mine.length + ' candidates'
    : (r.trade ? ' · Need: ' + tradeName(r) + ' × ' + (r.headcount || '?') : '') + (mine.length && r.trade && r.trade !== 'other'
      ? ' · ' + mine.filter(function(p){ var x = _people.find(function(y){ return y.phone === p.phone; }); return x && x.trades.indexOf(r.trade) !== -1; }).length + ' of ' + mine.length + ' match' : ''));
  var row = function(p) {
    var r = requestOf(p);
    var options = Object.keys(STAGES).map(function(k){ return '<option value="' + k + '"' + (p.stage === k ? ' selected' : '') + '>' + STAGES[k] + '</option>'; }).join('');
    return '<tr data-id="' + e(p.id) + '">' +
      td + '<strong>' + e(personInfo(p).name || '(no name)') + '</strong><div style="color:var(--c-' + (personInfo(p).missing ? 'accent' : 'muted') + ')">' + e(personInfo(p).line) + '</div>' + referralInfo(p) + '</td>' +
      td + tradeMatch(r, p) + '</td>' +
      td + '<a href="https://wa.me/' + p.phone.replace(/\D/g, '') + '" target="_blank" rel="noopener">' + e(p.phone) + '</a></td>' +
      td + '<label><input type="checkbox"' + (p.share_ok ? ' checked' : '') + ' onchange="savePlacement(this, \'share_ok\')"> OK to share</label></td>' +
      td + '<select class="filter-select" onchange="savePlacement(this, \'stage\')">' + options + '</select></td>' +
      td + '<select class="filter-select" onchange="savePlacement(this, \'level\')"><option value="">Level…</option>' +
        '<option value="helper"' + (p.level === 'helper' ? ' selected' : '') + '>Helper</option><option value="expert"' + (p.level === 'expert' ? ' selected' : '') + '>Expert</option></select></td>' +
      td + '<input type="date" class="search-input" style="min-width:130px" value="' + e(p.start_date) + '" onchange="savePlacement(this, \'start_date\')"></td>' +
      td + '<input type="number" min="0" class="search-input" style="min-width:90px;width:90px" value="' + e(p.fee) + '" onchange="savePlacement(this, \'fee\')"' + (isStaffing(r) ? ' disabled title="No hiring fee for staffing"' : '') + '></td>' +
      td + '<input class="search-input" style="min-width:150px" value="' + e(p.notes) + '" onchange="savePlacement(this, \'notes\')"></td>' +
      td + '<button class="btn-suspend" onclick="removePlacement(this)">Remove</button></td></tr>';
  };
  $id('cand-table-body').innerHTML = (_fullList ? trades.map(function(t) {
    var list = mine.filter(function(p){ return p.request_id === t.id; });
    return '<tr><td colspan="10" style="background:var(--c-green-light);font-weight:700;font-size:13px">' + e(tradeName(t)) + ' × ' + e(t.headcount || '?') + ' — ' + list.length + ' candidates</td></tr>' +
      list.map(row).join('');
  }).join('') : mine.map(row).join('')) || '<tr><td colspan="10" style="text-align:center;color:var(--c-muted);padding:20px">No candidates yet.</td></tr>';
  $id('share-all').checked = !!mine.length && mine.every(function(p){ return p.share_ok; });
  renderPicker();
}

function renderPicker() {
  var r = currentRequest();
  if (!r) return;
  var e = function(v){ return escHtml(v || ''); };
  var used = {};
  _places.forEach(function(p){ if (p.request_id === r.id) used[p.phone] = true; });
  var stateName = (Array.from($id('req-state').options).find(function(o){ return r.state && o.value === r.state; }) || {}).text;
  var q = $id('pick-search').value.trim().toLowerCase();
  var list = _people.filter(function(x) {
    if (used[x.phone]) return false;
    if ($id('pick-trade').checked && r.trade && x.trades.indexOf(r.trade) === -1) return false;
    if ($id('pick-state').checked && stateName && x.state !== stateName) return false;
    return !q || (x.name + ' ' + x.phone).toLowerCase().indexOf(q) !== -1;
  });
  $id('pick-list').innerHTML = list.slice(0, 50).map(function(x) {
    var trades = x.trades.map(function(k){ return TRADE_LABELS[k] ? TRADE_LABELS[k].en : k; }).join(', ');
    return '<div data-phone="' + e(x.phone) + '" style="display:flex;gap:10px;align-items:center;font-size:12px;padding:4px 0">' +
      '<button class="btn-save" onclick="addPerson(this)">+ Add</button><strong>' + e(x.name) + '</strong>' +
      '<span style="color:var(--c-muted)">' + e([trades, x.state, x.source + (x.share ? '' : ' · sharing not confirmed')].filter(Boolean).join(' · ')) + '</span></div>';
  }).join('') || '<div style="font-size:12px;color:var(--c-muted)">No one matches. Untick the filters or add by phone below.</div>';
}

function newPlacement(phone, stage) {
  var x = _people.find(function(y){ return y.phone === phone; });
  return { request_id: _reqId, phone: phone, worker_name: x ? x.name : '', source: x ? x.source : 'manual',
           share_ok: x ? x.share : false, stage: stage };
}

async function insertPlacements(rows) {
  // ignoreDuplicates keeps the stage and notes of people already on the list
  var res = await getSupabase().from('placements').upsert(rows, { onConflict: 'request_id,phone', ignoreDuplicates: true }).select();
  if (res.error) { plMessage('Not added: ' + res.error.message, true); return; }
  _places = _places.concat(res.data);
  plMessage('✓ ' + res.data.length + ' added' + (rows.length > res.data.length ? ', ' + (rows.length - res.data.length) + ' already on the list' : ''));
  renderRequests();
}

function addPerson(el) { return insertPlacements([newPlacement(el.closest('div').dataset.phone, 'candidate')]); }

// any text holding phone numbers, e.g. rows pasted from the job form's response sheet
function phonesIn(text) {
  text = text.replace(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}\/\d{1,2}\/\d{1,2}/g, '|');   // dates are not phones
  var found = (text.match(/\+?\(?\d[\d ().-]{8,}\d/g) || []).map(function(s){ return s.replace(/\D/g, ''); })
    .filter(function(d){ return d.length === 10 || (d.length === 11 && d[0] === '1'); }).map(normalizePhone);
  return Array.from(new Set(found));
}

async function addByPhone() {
  var phones = phonesIn($id('pl-paste').value);
  if (!phones.length) { plMessage('No phone numbers found.', true); return; }
  await insertPlacements(phones.map(function(p){ return newPlacement(p, 'applied'); }));
  $id('pl-paste').value = '';
}

async function savePlacement(el, field) {
  var p = _places.find(function(x){ return x.id === rowId(el); });
  var change = {};
  change[field] = field === 'share_ok' ? el.checked : (el.value === '' && field !== 'notes' ? null : el.value);
  // the fee follows the level, except once it has been billed
  if (field === 'level' && ['invoiced','paid'].indexOf(p.stage) === -1) change.fee = levelFee(requestOf(p), el.value);
  if (field === 'stage') {
    var r = requestOf(p);
    if (['started','invoiced','paid'].indexOf(el.value) !== -1 && p.fee == null && !isStaffing(r)) {
      plMessage('Choose Helper or Expert (or type the fee) first.', true);
      el.value = p.stage; return;
    }
    if (['sent','interview'].indexOf(el.value) !== -1 && !(p.share_ok && r.agreement_signed) &&
        !confirm((p.share_ok ? 'The agreement with this company is not signed yet.' : 'This person has not confirmed their details may be shared.') + ' Continue anyway?')) {
      el.value = p.stage; return;
    }
    if (el.value === 'started' && !p.start_date) {
      var d = new Date();   // local date, editable in the Start column
      change.start_date = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    }
  }
  var res = await getSupabase().from('placements').update(change).eq('id', p.id);
  if (res.error) { plMessage('Not saved: ' + res.error.message, true); return; }
  Object.assign(p, change);
  plMessage('✓ Saved');
  renderRequests();
}

async function removePlacement(el) {
  var p = _places.find(function(x){ return x.id === rowId(el); });
  if (!confirm('Remove ' + (p.worker_name || p.phone) + ' from this request?' + (['started','invoiced','paid'].indexOf(p.stage) !== -1 ? '\nThe fee record will be lost.' : ''))) return;
  var res = await getSupabase().from('placements').delete().eq('id', p.id);
  if (res.error) { plMessage('Not removed: ' + res.error.message, true); return; }
  _places = _places.filter(function(x){ return x.id !== p.id; });
  renderRequests();
}

// list for the company: only people who may be shared; no work authorization or notes
// tradeOf is given for the all-trades file and adds the requested trade as the first column
function shareCSV(places, tradeOf) {
  var cell = function(v) {
    v = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;   // keep spreadsheets from running typed formulas
    return '"' + v.replace(/"/g, '""') + '"';
  };
  var rows = [['Name','Phone','Trades','State','Years of experience','English','Own transportation','Certifications']];
  if (tradeOf) rows[0].unshift('Requested trade');
  places.forEach(function(p) {
    var x = _people.find(function(y){ return y.phone === p.phone; }) || {};
    var l = x.lead || {};
    rows.push([p.worker_name || x.name, p.phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'),
      (x.trades || []).map(function(k){ return TRADE_LABELS[k] ? TRADE_LABELS[k].en : k; }).join(', '),
      x.state, l.years, l.english, l.transport, l.certs]);
    if (tradeOf) rows[rows.length - 1].unshift(tradeOf(p));
  });
  return rows.map(function(r){ return r.map(cell).join(','); }).join('\r\n');
}

// every trade request of the company that is open on screen
function companyTrades() {
  var r = currentRequest();
  return _reqs.filter(function(x){ return x.group_id === r.group_id; });
}

function downloadShareList(places, tradeOf, fileLabel) {
  var r = currentRequest();
  var list = places.filter(function(p){ return p.share_ok && p.stage !== 'rejected'; });
  if (!list.length) { alert('Nothing to download: nobody on this list is marked "OK to share".\n\nAsk each worker first, then tick "OK to share" and press the button again.'); return; }
  if (!r.agreement_signed && !confirm('The agreement with ' + r.company_name + ' is not signed yet. Download their contact list anyway?')) return;
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + shareCSV(list, tradeOf)], { type: 'text/csv;charset=utf-8' }));
  a.download = 'candidates-' + fileLabel.replace(/[^\w가-힣-]+/g, '_') + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  plMessage('✓ ' + list.length + ' rows downloaded. Set their stage to "Sent to company" after you send it.');
}

function exportShareList() {
  var r = currentRequest();
  downloadShareList(_places.filter(function(p){ return p.request_id === r.id; }), null, r.company_name + '-' + (r.trade ? tradeName(r) : 'trade'));
}

function exportAllTrades() {
  var trades = companyTrades();
  var places = [];
  trades.forEach(function(t){ places = places.concat(_places.filter(function(p){ return p.request_id === t.id; })); });
  downloadShareList(places, function(p){ return tradeName(trades.find(function(t){ return t.id === p.request_id; })); }, currentRequest().company_name + '-all-trades');
}

// tick or untick "OK to share" for everyone on this trade, or on all the company's trades
async function setShareAll(value, allTrades) {
  var ids = (allTrades ? companyTrades() : [currentRequest()]).map(function(t){ return t.id; });
  var list = _places.filter(function(p){ return ids.indexOf(p.request_id) !== -1 && !!p.share_ok !== value; });
  if (!list.length) { plMessage('Nothing to change.'); renderRequests(); return; }
  if (value && !confirm('Mark ' + list.length + ' rows as "OK to share"?\n\nOnly do this if each of these workers agreed that the company may get their name and phone number.')) { renderRequests(); return; }
  var res = await getSupabase().from('placements').update({ share_ok: value }).in('id', list.map(function(p){ return p.id; }));
  if (res.error) { plMessage('Not saved: ' + res.error.message, true); return; }
  list.forEach(function(p){ p.share_ok = value; });
  plMessage('✓ "OK to share" ' + (value ? 'ticked' : 'cleared') + ' on ' + list.length + ' rows');
  renderRequests();
}
