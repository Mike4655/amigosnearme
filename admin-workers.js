// Admin "Workers" tab: one row per person. Google Form applicants (worker_leads) and registered
// members (businesses) are matched by phone; hires come from Placements.
// Needs worker-trades.js, us-states.js, admin-leads.js and escHtml() from admin.html.
// Every value shown here was typed by someone else and is untrusted.

var _workers = [];
var _workerOpen = {};   // rows whose details are open, kept across redraws

var SENT_STAGES = ['sent', 'interview', 'started', 'invoiced', 'paid'];
var HIRED_STAGES = ['started', 'invoiced', 'paid'];
var TRANSPORT_LABELS = { own_vehicle: 'Own vehicle', motorcycle: 'Motorcycle', public_transit: 'Public transit', need_ride: 'Needs a ride' };
var AVAIL_LABELS = { by_the_day: 'By the day', by_the_week: 'By the week', by_the_month: 'By the month', permanent_placement: 'Permanent' };

function formatWorkerPay(value) {
  if (!value) return '';
  if (value === 'negotiable') return 'Negotiable';
  return /^[\d.+\-]+$/.test(value) ? '$' + value.replace('-', ' – $') + '/hr' : value;
}

// years is stored as 11 when the worker picked "10+"
function experienceYears(list) {
  var more = false;
  var months = (list || []).reduce(function(sum, x) {
    if (x.type === 'projects') return sum;
    if (x.years > 10) { more = true; return sum + 120; }
    return sum + (Number(x.years) || 0) * 12 + (Number(x.months) || 0);
  }, 0);
  return months ? (Math.round(months / 12 * 10) / 10) + (more ? '+' : '') + ' yr' : '';
}

function experienceText(x) {
  var length = x.type === 'projects' ? (x.projects || 0) + ' projects'
    : x.years > 10 ? '10+ yr' : (x.years || 0) + 'y ' + (x.months || 0) + 'm';
  return x.role + ' (' + length + ')' + (x.note ? ' – ' + x.note : '');
}

function tradeEn(key) { return tradeLabel(key, true); }

function jobAlertsState(member, lead, note) {
  var stopped = note.alerts_stopped_at || '';
  // a member who ticks the box again after an admin stop is on again
  if (member && member.job_alerts_consent && (!stopped || Date.parse(member.job_alerts_consent_at) > Date.parse(stopped))) {
    return { state: 'Yes', date: member.job_alerts_consent_at || '' };
  }
  var withdrawn = (member && member.job_alerts_withdrawn_at) || '';
  if (lead && lead.consent_msg && !stopped && !withdrawn) return { state: 'Yes', date: lead.submitted_at || '' };
  if (stopped || withdrawn) return { state: 'Stopped', date: stopped || withdrawn };
  return { state: 'No', date: '' };
}

function buildPerson(p, ctx) {
  var m = p.member || {}, l = p.lead || {};
  var note = (p.phone && ctx.notes[p.phone]) || {};
  p.name = m.business_name || m.trade_name || l.full_name || '(no name)';
  p.source = p.member && p.lead ? 'Both' : p.member ? 'Member' : 'Form';
  p.email = (p.member && ctx.emails[m.owner_id]) || l.email || '';
  // members with no saved state registered before state selection existed (Georgia only)
  p.state = p.member ? (stateInArea(m.service_area) || l.state || 'Georgia') : (l.state || '');

  var typed = (m.staffing_type_other || '').trim();
  var trades = (m.staffing_types || []).map(function(t) { return tradeEn(tradeKey(t)); }).concat(typed ? [typed] : []);
  p.tradeKeys = p.member ? workerTradeKeys(m) : [];
  if (!trades.length && p.lead) {
    var main = mainTradeKey(l);
    trades = [main ? tradeEn(main) : l.main_trade, /ninguno|none/i.test(l.other_trade || '') ? '' : l.other_trade].filter(Boolean);
    p.tradeKeys = [main, tradeKey(l.other_trade_key)].filter(Boolean);
  }
  p.trades = trades.join(', ');

  p.years = experienceYears(m.experience) || l.years || '';
  p.pay = formatWorkerPay(m.desired_pay) || l.pay || '';
  var avail = (m.staffing_availability || []).map(function(a) { return AVAIL_LABELS[a] || a; }).join(', ');
  p.start = workerOptionLabel('available_from', m.available_from, true) || l.start_when || '';
  p.availability = avail;
  p.english = workerOptionLabel('english_level', m.english_level, true) || l.english || '';
  p.tools = workerOptionLabel('own_tools', m.own_tools, true) || l.tools || '';
  p.certs = m.certifications || l.certs || '';
  p.transport = (m.transportation || []).map(function(t) { return TRANSPORT_LABELS[t] || t; }).join(', ') || l.transport || '';
  p.license = m.driver_license && m.driver_license.has_license
    ? [m.driver_license.state, m.driver_license.class].filter(Boolean).join(' ') || 'Yes' : '';
  p.workAuth = m.work_auth || l.work_auth || '';
  p.payType = (m.tax_preference || '').toUpperCase();
  p.language = m.preferred_lang || l.pref_lang || '';
  p.experience = (m.experience || []).map(experienceText).join('; ');
  p.referrerPhone = normalizePhone(m.referrer_phone || l.ref_phone);
  p.referrerName = m.referrer_name || l.ref_name || '';
  p.referrer = [p.referrerName, p.referrerPhone || l.ref_phone].filter(Boolean).join(' ');
  p.brought = [];

  p.alerts = jobAlertsState(p.member, p.lead, note);
  if (p.member && m.account_status === 'deleted') p.alerts = { state: 'Stopped', date: '' };
  p.share = !!l.consent_share;

  // status and notes live on the form record; members without one use worker_admin
  var leadUntouched = !p.lead || ((l.status || 'new') === 'new' && !l.notes);
  var source = leadUntouched && ((note.status && note.status !== 'new') || note.notes) ? note : (p.lead ? l : note);
  p.status = source.status || 'new';
  p.notes = source.notes || '';
  p.account = p.member ? (m.account_status || 'active') : '';

  p.history = (ctx.placements[p.phone] || []).map(function(x) {
    var r = ctx.requests[x.request_id] || {};
    return { company: r.company_name || '(deleted request)', trade: r.trade === 'other' ? r.trade_other : (r.trade ? tradeEn(r.trade) : ''),
      start: x.start_date || '', stage: x.stage, fee: x.fee, at: x.start_date || x.created_at || '' };
  }).sort(function(a, b) { return String(b.at).localeCompare(String(a.at)); });
  p.sent = p.history.filter(function(h) { return SENT_STAGES.indexOf(h.stage) !== -1; }).length;
  p.hired = p.history.filter(function(h) { return HIRED_STAGES.indexOf(h.stage) !== -1; }).length;
  var last = p.history.filter(function(h) { return HIRED_STAGES.indexOf(h.stage) !== -1; })[0];
  p.lastJob = last ? last.company + (last.start ? ' · ' + last.start : '') : '';
  return p;
}

// data: { members, leads, notes, requests, placements, emails }
function mergeWorkers(data) {
  var byKey = {}, list = [];
  var ctx = { notes: {}, requests: {}, placements: {}, emails: data.emails || {} };
  (data.notes || []).forEach(function(n) { ctx.notes[n.phone] = n; });
  (data.requests || []).forEach(function(r) { ctx.requests[r.id] = r; });
  (data.placements || []).forEach(function(x) { (ctx.placements[x.phone] = ctx.placements[x.phone] || []).push(x); });

  (data.leads || []).forEach(function(l) {
    var p = { key: l.phone, phone: l.phone, lead: l, member: null };
    byKey[p.key] = p;
    list.push(p);
  });
  (data.members || []).forEach(function(m) {
    var phone = normalizePhone(m.whatsapp_phone);
    var p = phone && byKey[phone];
    if (p && !p.member) { p.member = m; return; }
    // a second account with the same phone, or no phone, gets its own row
    p = { key: phone && !byKey[phone] ? phone : 'id:' + m.id, phone: phone, lead: null, member: m };
    byKey[p.key] = p;
    list.push(p);
  });
  var people = list.map(function(p) { return buildPerson(p, ctx); });
  people.forEach(function(p) {
    var by = p.referrerPhone && byKey[p.referrerPhone];
    if (by && by !== p) { by.brought.push(p.name); p.referrerName = by.name; }
  });
  return people;
}

async function loadWorkers() {
  var tradeSel = document.getElementById('wkr-trade-filter');
  if (!tradeSel.options.length) {
    fillCategorySelect(tradeSel, 'All Trades', function(c) { return c.en; });
    tradeSel.querySelector('option[value="other"]').remove();
    fillStateOptions(document.getElementById('wkr-state-filter'), 'All States');
  }
  var sb = getSupabase();
  try {
    var res = await Promise.all([
      sb.from('businesses').select('id, owner_id, business_name, trade_name, whatsapp_phone, service_area, staffing_types, staffing_type_other, staffing_availability, account_status, preferred_lang, created_at, desired_pay, tax_preference, experience, work_auth, transportation, driver_license, english_level, own_tools, certifications, available_from, job_alerts_consent, job_alerts_consent_at, job_alerts_withdrawn_at, referrer_name, referrer_phone').eq('is_worker', true).order('created_at', { ascending: false }),
      sb.from('worker_leads').select('*').order('created_at', { ascending: false }),
      sb.from('worker_admin').select('*'),
      sb.from('staff_requests').select('id, company_name, trade, trade_other'),
      sb.from('placements').select('*')
    ]);
    var failed = res.find(function(r) { return r.error; });
    if (failed) throw failed.error;
    var emails = await getAdminEmailMap(res[0].data.map(function(m) { return m.owner_id; }));
    _workers = mergeWorkers({ members: res[0].data, leads: res[1].data, notes: res[2].data,
      requests: res[3].data, placements: res[4].data, emails: emails });
    renderWorkers();
  } catch (e) {
    console.error('[Admin] loadWorkers error:', e);
    document.getElementById('wkr-table-body').innerHTML = '<tr><td colspan="12" style="text-align:center;color:var(--c-accent);padding:20px">Error loading workers.</td></tr>';
  }
}

function filteredWorkers() {
  var val = function(id) { return document.getElementById(id).value; };
  var q = val('wkr-search-box').trim().toLowerCase();
  var source = val('wkr-source-filter'), trade = val('wkr-trade-filter'), state = val('wkr-state-filter');
  var status = val('wkr-status-filter'), hired = val('wkr-hired-filter');
  return _workers.filter(function(p) {
    if (source && p.source !== source) return false;
    if (trade && p.tradeKeys.indexOf(trade) === -1) return false;
    if (state && p.state !== state) return false;
    if (status === 'suspended' ? p.account !== 'suspended' : status && p.status !== status) return false;
    if (hired && (hired === 'yes') !== (p.hired > 0)) return false;
    return !q || [p.name, p.phone, p.email, p.trades, p.certs, p.notes, p.lastJob].join(' ').toLowerCase().indexOf(q) !== -1;
  });
}

function workerDetails(p) {
  var e = function(v) { return escHtml(v || ''); };
  var rows = [['Email', p.email], ['Language', p.language], ['Availability', p.availability], ['English', p.english],
    ['Tools', p.tools], ['Certifications', p.certs], ['Work authorized', p.workAuth], ['Transport', p.transport],
    ['Driver license', p.license], ['Pay type', p.payType], ['Experience', p.experience],
    ['Crew leader', p.lead && p.lead.crew_leader], ['Crew size', p.lead && p.lead.crew_size],
    ['Form history', p.lead && p.lead.history], ['Referred by', p.referrer], ['Brought', p.brought.join(', ')],
    ['Form submitted', p.lead && p.lead.submitted_at], ['Registered', p.member && String(p.member.created_at || '').slice(0, 10)]]
    .filter(function(x) { return x[1]; }).map(function(x) { return '<div><strong>' + x[0] + ':</strong> ' + e(x[1]) + '</div>'; }).join('');
  var jobs = p.history.map(function(h) {
    return '<div>• ' + e(h.company) + (h.trade ? ' – ' + e(h.trade) : '') + ' – ' + e(STAGES_LABEL(h.stage)) +
      (h.start ? ' – ' + e(h.start) : '') + (h.fee != null ? ' – fee $' + e(String(h.fee)) : '') + '</div>';
  }).join('');
  return rows + (jobs ? '<div style="margin-top:6px"><strong>Placement history:</strong></div>' + jobs : '');
}

function STAGES_LABEL(stage) { return typeof STAGES === 'object' && STAGES[stage] || stage; }

function workerRow(p) {
  var e = function(v) { return escHtml(v || ''); };
  var td = '<td style="font-size:12px;vertical-align:top">';
  var small = function(v) { return v ? '<div style="color:var(--c-muted)">' + v + '</div>' : ''; };

  var phone = p.phone ? '<a href="https://wa.me/' + p.phone.replace(/\D/g, '') + '" target="_blank" rel="noopener">' + e(p.phone) + '</a>' : '—';
  // only applicants who agreed to messages and have not registered get an invite button
  var invite = p.lead && !p.member && p.alerts.state === 'Yes'
    ? '<div style="margin-top:4px"><a class="btn-save" style="display:inline-block;text-decoration:none;background:var(--c-green-light);color:var(--c-green)" href="' + escHtml(inviteLink(p.lead)) + '" target="_blank" rel="noopener">✉️ Invite</a></div>' : '';

  var trades = e(p.trades) || '—';
  if (p.lead && !p.member) {
    var current = mainTradeKey(p.lead) || '';
    trades = '<select class="filter-select" style="max-width:180px" onchange="saveWorker(this, \'trade_fixed\')"><option value="">Choose trade…</option>' +
      TRADE_KEYS.map(function(k) { return '<option value="' + k + '"' + (k === current ? ' selected' : '') + '>' + escHtml(tradeEn(k)) + '</option>'; }).join('') +
      '</select>' + small(p.trades ? 'Form: ' + e(p.trades) : '');
  }

  var alerts = p.alerts.state === 'Yes'
    ? '<span class="verified-badge">🔔 Alerts</span> <button class="btn-suspend" style="background:var(--c-accent-light);color:var(--c-accent)" onclick="stopJobAlerts(this)">Stop</button>'
    : p.alerts.state === 'Stopped' ? '<span class="basic-badge">Alerts stopped</span>' : '<span style="color:var(--c-muted)">No alerts</span>';
  var consent = alerts + (p.share ? '<div>🤝 Share OK</div>' : '');

  var disabled = p.phone ? '' : ' disabled';
  var status = '<select class="filter-select"' + disabled + ' onchange="saveWorker(this, \'status\')">' +
    Object.keys(LEAD_STATUSES).map(function(k) { return '<option value="' + k + '"' + (p.status === k ? ' selected' : '') + '>' + LEAD_STATUSES[k] + '</option>'; }).join('') + '</select>' +
    (p.account && p.account !== 'active' ? '<div><span class="basic-badge">Account ' + e(p.account) + '</span></div>' : '');

  var actions = '';
  if (p.member && p.account !== 'deleted') {
    actions += '<button class="btn-suspend" style="background:var(--c-accent-light);color:var(--c-accent)" onclick="toggleWorkerStatus(this)">' + (p.account === 'active' ? 'Suspend' : 'Restore') + '</button>';
    if (p.email) actions += '<button class="btn-save" style="background:var(--c-blue-light);color:var(--c-blue)" onclick="resetWorkerPassword(this)">Reset PW</button>';
  }
  if (p.lead) actions += '<button class="btn-suspend" style="background:var(--c-accent-light);color:var(--c-accent)" onclick="deleteLead(this)">Delete form</button>';

  return '<tr data-key="' + e(p.key) + '">' +
    td + '<strong>' + e(p.name) + '</strong> <span class="basic-badge">' + p.source + '</span>' +
      small(p.referrerName ? 'Referred by ' + e(p.referrerName) : '') + small(p.brought.length ? 'Brought ' + p.brought.length : '') +
      '<details' + (_workerOpen[p.key] ? ' open' : '') + ' ontoggle="rememberWorkerOpen(this)"><summary style="cursor:pointer;color:var(--c-muted)">Details</summary>' + workerDetails(p) + '</details></td>' +
    td + phone + invite + '</td>' +
    td + e(p.state) + '</td>' +
    td + trades + '</td>' +
    td + e(p.years) + '</td>' +
    td + e(p.pay) + '</td>' +
    td + e(p.start || p.availability) + '</td>' +
    td + consent + '</td>' +
    td + '<strong>' + p.sent + ' / ' + p.hired + '</strong>' + small(e(p.lastJob)) + '</td>' +
    td + status + '</td>' +
    td + '<input class="search-input" style="min-width:150px"' + disabled + ' value="' + e(p.notes) + '" onchange="saveWorker(this, \'notes\')"></td>' +
    td + '<div class="action-cell" style="flex-direction:column;align-items:flex-start">' + actions + '</div></td>' +
    '</tr>';
}

function renderWorkers() {
  var count = function(test) { return _workers.filter(test).length; };
  document.getElementById('stat-wkr-total').textContent = _workers.length;
  document.getElementById('stat-wkr-members').textContent = count(function(p) { return p.member; });
  document.getElementById('stat-wkr-form').textContent = count(function(p) { return !p.member; });
  document.getElementById('stat-wkr-alerts').textContent = count(function(p) { return p.alerts.state === 'Yes'; });
  document.getElementById('stat-wkr-hired').textContent = count(function(p) { return p.hired > 0; });
  var shown = filteredWorkers();
  document.getElementById('wkr-count').textContent = shown.length + ' of ' + _workers.length;
  document.getElementById('wkr-table-body').innerHTML = shown.map(workerRow).join('') ||
    '<tr><td colspan="12" style="text-align:center;color:var(--c-muted);padding:20px">No workers to show.</td></tr>';
}

function rememberWorkerOpen(el) { _workerOpen[el.closest('tr').dataset.key] = el.open; }

function workerFrom(el) {
  var key = el.closest('tr').dataset.key;
  return _workers.find(function(p) { return p.key === key; });
}

async function saveWorker(el, field) {
  var p = workerFrom(el), sb = getSupabase(), res;
  if (field === 'trade_fixed') {
    res = await sb.from('worker_leads').update({ trade_fixed: el.value || null }).eq('phone', p.phone).select('phone');
  } else {
    var change = { status: p.status, notes: p.notes };
    change[field] = el.value;
    res = await sb.from('worker_admin').upsert({ phone: p.phone, status: change.status, notes: change.notes }, { onConflict: 'phone' }).select('phone');
    if (!res.error && p.lead) res = await sb.from('worker_leads').update(change).eq('phone', p.phone).select('phone');
  }
  if (res.error || !res.data.length) { leadMessage('Not saved: ' + (res.error ? res.error.message : 'no matching record'), true); return; }
  if (field === 'trade_fixed') { await loadWorkers(); }
  else {
    p[field] = el.value;
    if (p.lead) { p.lead.status = p.status; p.lead.notes = p.notes; }
  }
  leadMessage('✓ Saved');
}

// The admin can only stop alerts (e.g. after a STOP reply), never turn them on.
async function stopJobAlerts(btn) {
  var p = workerFrom(btn), sb = getSupabase();
  if (!confirm('Stop job alerts for ' + p.name + '?')) return;
  btn.disabled = true;
  var res = { error: null, data: [1] };
  if (p.member && p.member.job_alerts_consent) {
    res = await sb.from('businesses').update({ job_alerts_consent: false }).eq('id', p.member.id).select('id');
  }
  // recorded by phone as well, so a later CSV upload does not switch alerts back on
  if (!res.error && res.data.length && p.phone) {
    res = await sb.from('worker_admin').upsert({ phone: p.phone, alerts_stopped_at: new Date().toISOString() }, { onConflict: 'phone' }).select('phone');
  }
  if (res.error || !res.data.length) { btn.disabled = false; leadMessage('Could not stop job alerts', true); return; }
  await loadWorkers();
  leadMessage('✓ Job alerts stopped');
}

async function deleteLead(el) {
  var p = workerFrom(el);
  if (!confirm('Permanently delete the form record of ' + p.name + ' (' + p.phone + ')?\nThis cannot be undone. A registered account is not deleted.\n\nAlso delete the response in Google Forms, or the next CSV upload adds this person again.')) return;
  // select() returns the removed rows, so a delete blocked by permissions is not reported as success
  var res = await getSupabase().from('worker_leads').delete().eq('phone', p.phone).select('phone');
  if (res.error || !res.data.length) { leadMessage('Not deleted: ' + (res.error ? res.error.message : 'no matching record'), true); return; }
  await loadWorkers();
  leadMessage('✓ Form record deleted');
}

async function toggleWorkerStatus(btn) {
  var p = workerFrom(btn);
  var newStatus = p.account === 'active' ? 'suspended' : 'active';
  btn.disabled = true;
  var res = await getSupabase().from('businesses').update({ account_status: newStatus }).eq('id', p.member.id).select('id');
  if (res.error || !res.data.length) { btn.disabled = false; showAdminToast('⚠ Error updating worker status'); return; }
  if (newStatus === 'suspended' && p.email) sendEmail('W3', p.email, { worker_name: p.name }, p.member.id + '_susp_' + Date.now(), p.member.preferred_lang || 'es');
  p.account = p.member.account_status = newStatus;
  renderWorkers();
  showAdminToast((newStatus === 'active' ? '✅ Worker restored' : '🚫 Worker suspended') + ' — ' + p.name);
}

function resetWorkerPassword(btn) { adminResetPassword(workerFrom(btn).email); }

// the list as filtered on screen, opened correctly by Excel
function workersCSV(list) {
  var cell = function(v) {
    v = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;   // keep spreadsheets from running typed formulas
    return '"' + v.replace(/"/g, '""') + '"';
  };
  var phone = function(v) { return String(v || '').replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'); };
  var columns = [['Name', 'name'], ['Source', 'source'], ['Phone', function(p) { return phone(p.phone); }], ['Email', 'email'], ['State', 'state'],
    ['Trades', 'trades'], ['Experience', 'years'], ['Pay', 'pay'], ['Can start', 'start'], ['Availability', 'availability'], ['English', 'english'],
    ['Tools', 'tools'], ['Certifications', 'certs'], ['Transport', 'transport'], ['Driver license', 'license'], ['Work authorized', 'workAuth'],
    ['Pay type', 'payType'], ['Language', 'language'], ['Work history', 'experience'], ['Referred by', 'referrer'], ['Brought', function(p) { return p.brought.join('; '); }],
    ['Job alerts', function(p) { return p.alerts.state; }], ['Job alerts date', function(p) { return String(p.alerts.date).slice(0, 10); }],
    ['Share consent', function(p) { return p.share ? 'Y' : 'N'; }], ['Sent', 'sent'], ['Hired', 'hired'], ['Last job', 'lastJob'],
    ['Status', function(p) { return LEAD_STATUSES[p.status] || p.status; }], ['Account', 'account'], ['Notes', 'notes']];
  var rows = [columns.map(function(c) { return c[0]; })].concat(list.map(function(p) {
    return columns.map(function(c) { return typeof c[1] === 'function' ? c[1](p) : p[c[1]]; });
  }));
  return rows.map(function(r) { return r.map(cell).join(','); }).join('\r\n');
}

function exportWorkersCSV() {
  var list = filteredWorkers();
  if (!list.length) { leadMessage('No workers to export.', true); return; }
  var d = new Date();
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + workersCSV(list)], { type: 'text/csv;charset=utf-8' }));
  a.download = 'workers-' + new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  leadMessage('✓ ' + list.length + ' workers exported');
}
