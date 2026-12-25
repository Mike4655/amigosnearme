// Admin "Leads" tab: applicants from the Google Form, uploaded as CSV.
// Needs worker-trades.js, us-states.js and escHtml() from admin.html. Every CSV value is untrusted.

// Form question -> column, matched on a fragment of the question title
var LEAD_COLUMNS = {
  submitted_at: ['timestamp', 'marca temporal'],
  full_name: ['full name'], phone: ['whatsapp number'], email: ['email (optional)'],
  state: ['which state'], pref_lang: ['preferred language'],
  main_trade: ['main trade'], other_trade: ['another trade'], years: ['years of experience'],
  history: ['recent work history'], certs: ['certifications'], english: ['english level'],
  transport: ['own transportation'], tools: ['own tools'], crew_leader: ['crew leader'],
  crew_size: ['on your crew'], pay: ['desired hourly pay'], start_when: ['when can you start'],
  work_auth: ['legally authorized'], ref_name: ['name of the person who referred'],
  ref_phone: ['phone of the person who referred'],
  consent_msg: ['authorization: messages'], consent_share: ['authorization: sharing']
};
var LEAD_STATUSES = { new: 'New', contacted: 'Contacted', qualified: 'Qualified', rejected: 'Rejected' };
var _leads = [];

// the admin's choice wins over what the form said; uploads never touch trade_fixed
function mainTradeKey(l) { return l.trade_fixed || l.main_trade_key; }

function tradeSelect(l) {
  var current = mainTradeKey(l) || '';
  return '<select class="filter-select" style="max-width:190px" onchange="saveLead(this, \'trade_fixed\')"><option value="">Choose trade…</option>' +
    TRADE_KEYS.map(function(k){ return '<option value="' + k + '"' + (k === current ? ' selected' : '') + '>' + TRADE_LABELS[k].en + '</option>'; }).join('') + '</select>';
}

function parseCSV(text) {
  var rows = [], row = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function normalizePhone(value) {
  var d = String(value || '').replace(/\D/g, '');
  if (d.length === 10) return '+1' + d;
  return d.length >= 8 ? '+' + d : '';
}

// "Framing / Carpintería de estructura" or "Ayudante / Helper" -> trade key (null if not on the list)
function leadTradeKey(value) {
  var parts = String(value || '').split(' / ').map(function(s){ return s.trim().toLowerCase(); });
  return TRADE_KEYS.find(function(k) {
    return parts.indexOf(TRADE_LABELS[k].en.toLowerCase()) !== -1 || parts.indexOf(TRADE_LABELS[k].es.toLowerCase()) !== -1;
  }) || null;
}

// Team surveys (e.g. SECA) ask other questions than the sign-up form.
var SURVEY_ROLES = { welder: 'welding', 'pipe fitter': 'plumbing', helper: 'construction_laborer', laborer: 'construction_laborer' };
var MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
function surveyRoleKey(role) {
  var en = String(role || '').split(' / ').pop().trim().toLowerCase();
  return SURVEY_ROLES[en] || leadTradeKey(role);
}
function isSurvey(head) {
  return head.some(function(h){ return h.indexOf('your own role') !== -1 || h.indexOf('/ position') !== -1; });
}
function surveyToLeads(head, rows) {
  var col = function() {
    var f = Array.prototype.slice.call(arguments);
    return head.findIndex(function(h){ return f.some(function(x){ return h.indexOf(x) !== -1; }); });
  };
  var at = { time: col('timestamp'), name: col('/ name'), phone: col('/ phone'), role: col('your own role', '/ position'),
    accept: col('/ confirmation'), comment: col('/ comments'), pay: col('desired hourly'), bring: col('how many workers can you bring'),
    auth: col('legally authorized'), state: col('state of residence'), alerts: col('job alerts') };
  var crew = [], months = [];
  head.forEach(function(h, i) {
    var bracket = (h.match(/\[([^\]]*)\]/) || [])[1];
    if (!bracket) return;
    var parts = bracket.split('/').map(function(x){ return x.trim(); });
    if (h.indexOf('how many people') !== -1) crew.push({ i: i, label: parts[parts.length - 1] });
    var month = parts.find(function(x){ return MONTHS.indexOf(x) !== -1; });
    if (month && h.indexOf('availab') !== -1) months.push({ i: i, month: month });
  });
  var byPhone = {}, skipped = 0, duplicates = 0;
  rows.forEach(function(r) {
    if (!r.some(function(v){ return v.trim(); })) return;
    var get = function(i) { return i < 0 ? '' : (r[i] || '').trim(); };
    var phone = normalizePhone(get(at.phone));
    if (!phone) { skipped++; return; }
    if (byPhone[phone]) duplicates++;
    var role = get(at.role), comment = get(at.comment);
    var bring = get(at.bring);
    // the form can hold the month grid twice, with only one of them filled in
    var full = [], part = [];
    months.forEach(function(m) {
      var v = get(m.i);
      if (!v) return;
      var label = m.month.slice(0, 1).toUpperCase() + m.month.slice(1, 3);
      if (/full month/i.test(v)) full.push(label); else part.push(label + ': ' + v.split(' / ').pop());
    });
    var history = [at.accept >= 0 && (get(at.accept) ? 'Accepts skill, pay and housing conditions' : 'Conditions not confirmed'), comment && 'Comment: ' + comment].filter(Boolean).join(' · ');
    byPhone[phone] = { phone: phone, full_name: get(at.name), submitted_at: get(at.time),
      main_trade: role, main_trade_key: surveyRoleKey(role),
      state: get(at.state), pay: get(at.pay), work_auth: get(at.auth),
      start_when: [full.length && 'Full month: ' + full.join(', '), part.join(', ')].filter(Boolean).join(' · '),
      crew_leader: /team leader/i.test(role) ? 'Yes' : '',
      crew_size: bring ? 'Can bring: ' + bring : crew.map(function(c){ return c.label + ': ' + (get(c.i) || '0'); }).join(', '),
      history: history,
      // job alerts is a yes to messages; no survey asks to share details with a company
      consent_msg: /^s[ií]/i.test(get(at.alerts)), consent_share: false };
  });
  return { leads: Object.values(byPhone), skipped: skipped, duplicates: duplicates, survey: true };
}

// a survey fills only the blanks of someone already on the list
var SURVEY_COLUMNS = ['phone','full_name','submitted_at','main_trade','main_trade_key','state','pay','work_auth','start_when','crew_leader','crew_size','history','consent_msg','consent_share'];
function mergeSurvey(leads, existing) {
  var old = {};
  existing.forEach(function(x){ old[x.phone] = x; });
  return leads.map(function(l) {
    var o = old[l.phone] || {}, row = {};
    SURVEY_COLUMNS.forEach(function(c) {
      row[c] = c.indexOf('consent_') === 0 ? !!(o[c] || l[c]) : (o[c] || l[c] || null);
    });
    return row;
  });
}

function csvToLeads(text) {
  var rows = parseCSV(text);
  if (rows.length < 2) throw new Error('The file has no responses.');
  var head = rows[0].map(function(h){ return h.toLowerCase(); });
  if (isSurvey(head)) return surveyToLeads(head, rows.slice(1));
  var index = {};
  Object.keys(LEAD_COLUMNS).forEach(function(col) {
    index[col] = head.findIndex(function(h) { return LEAD_COLUMNS[col].some(function(f){ return h.indexOf(f) !== -1; }); });
  });
  var missing = ['full_name', 'phone', 'state', 'main_trade', 'consent_msg', 'consent_share'].filter(function(c){ return index[c] === -1; });
  if (missing.length) throw new Error('This does not look like the sign-up form or the team survey. Missing columns: ' + missing.join(', '));

  var byPhone = {}, skipped = 0, duplicates = 0;
  rows.slice(1).forEach(function(r) {
    if (!r.some(function(v){ return v.trim(); })) return;
    var lead = {};
    Object.keys(index).forEach(function(col) { lead[col] = index[col] === -1 ? '' : (r[index[col]] || '').trim(); });
    lead.phone = normalizePhone(lead.phone);
    if (!lead.phone) { skipped++; return; }
    lead.consent_msg = !!lead.consent_msg;
    lead.consent_share = !!lead.consent_share;
    lead.main_trade_key = leadTradeKey(lead.main_trade);
    lead.other_trade_key = leadTradeKey(lead.other_trade);
    if (byPhone[lead.phone]) duplicates++;
    byPhone[lead.phone] = lead;   // later response wins
  });
  return { leads: Object.values(byPhone), skipped: skipped, duplicates: duplicates };
}

// wa.me link with the sign-up invitation in the applicant's language (the admin still presses Send)
function inviteLink(lead) {
  var url = 'https://amigosnearme.com/register.html?type=staffing';
  var first = (lead.full_name || '').trim().split(/\s+/)[0] || '';
  var es = 'Hola ' + first + ', somos AmigosNearMe. Gracias por llenar nuestro formulario. Si quieres que las empresas vean tu perfil, regístrate gratis aquí: ' + url;
  var en = 'Hi ' + first + ', this is AmigosNearMe. Thank you for filling out our form. If you want employers to see your profile, register free here: ' + url;
  var lang = (lead.pref_lang || '').toLowerCase();
  var text = lang.indexOf('english') === 0 ? en : lang.indexOf('espa') === 0 ? es : es + '\n\n' + en;
  return 'https://wa.me/' + lead.phone.replace(/\D/g, '') + '?text=' + encodeURIComponent(text);
}

function leadMessage(text, isError) {
  var el = document.getElementById('lead-msg');
  el.textContent = text;
  el.style.color = isError ? 'var(--c-accent)' : 'var(--c-green)';
}

async function uploadLeads(input) {
  var file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    var parsed = csvToLeads(await file.text());
    if (!parsed.leads.length) throw new Error('No rows with a valid phone number.');
    // status and notes are not in the payload, so re-uploading keeps them
    var rows = parsed.leads, already = 0;
    if (parsed.survey) {
      var old = await getSupabase().from('worker_leads').select('*').in('phone', rows.map(function(l){ return l.phone; }));
      if (old.error) throw old.error;
      already = old.data.length;
      rows = mergeSurvey(rows, old.data);
    }
    // status and notes are not in the payload, so re-uploading keeps them
    var res = await getSupabase().from('worker_leads').upsert(rows, { onConflict: 'phone' });
    if (res.error) throw res.error;
    leadMessage('✓ ' + rows.length + ' applicants saved' +
      (already ? ' (' + already + ' were already on the list: only blank fields filled)' : '') +
      (parsed.duplicates ? ', ' + parsed.duplicates + ' duplicate responses merged' : '') +
      (parsed.skipped ? ', ' + parsed.skipped + ' skipped (no phone number)' : ''));
    await loadLeads();
  } catch (e) { leadMessage('Upload failed: ' + e.message, true); }
}

async function loadLeads() {
  var tradeSel = document.getElementById('lead-trade-filter');
  if (!tradeSel.options.length) {
    fillCategorySelect(tradeSel, 'All Trades', function(c){ return c.en; });
    tradeSel.querySelector('option[value="other"]').remove();
    fillStateOptions(document.getElementById('lead-state-filter'), 'All States');
  }
  var res = await getSupabase().from('worker_leads').select('*').order('created_at', { ascending: false });
  if (res.error) { leadMessage('Could not load: ' + res.error.message, true); return; }
  _leads = res.data || [];
  renderLeads();
}

function filteredLeads() {
  var q = document.getElementById('lead-search').value.trim().toLowerCase();
  var trade = document.getElementById('lead-trade-filter').value;
  var state = document.getElementById('lead-state-filter').value;
  var status = document.getElementById('lead-status-filter').value;
  return _leads.filter(function(l) {
    if (trade && mainTradeKey(l) !== trade && l.other_trade_key !== trade) return false;
    if (state && l.state !== state) return false;
    if (status && l.status !== status) return false;
    return !q || [l.full_name, l.phone, l.email, l.main_trade, TRADE_LABELS[l.trade_fixed] && TRADE_LABELS[l.trade_fixed].en, l.other_trade, l.certs, l.notes].join(' ').toLowerCase().indexOf(q) !== -1;
  });
}

function renderLeads() {
  var shown = filteredLeads();
  document.getElementById('lead-count').textContent = shown.length + ' of ' + _leads.length;
  var e = function(v){ return escHtml(v || ''); };
  var td = '<td style="font-size:12px;vertical-align:top">';
  document.getElementById('lead-table-body').innerHTML = shown.map(function(l) {
    var details = [['Email', l.email], ['History', l.history], ['Certifications', l.certs], ['Transport', l.transport],
      ['Tools', l.tools], ['Crew leader', l.crew_leader], ['Crew size', l.crew_size], ['Work authorized', l.work_auth],
      ['Language', l.pref_lang], ['Referred by', [l.ref_name, l.ref_phone].filter(Boolean).join(' ')], ['Submitted', l.submitted_at]]
      .filter(function(x){ return x[1]; }).map(function(x){ return '<div><strong>' + x[0] + ':</strong> ' + e(x[1]) + '</div>'; }).join('');
    var options = Object.keys(LEAD_STATUSES).map(function(k){ return '<option value="' + k + '"' + (l.status === k ? ' selected' : '') + '>' + LEAD_STATUSES[k] + '</option>'; }).join('');
    return '<tr data-phone="' + e(l.phone) + '">' +
      td + '<strong>' + e(l.full_name) + '</strong><details><summary style="cursor:pointer;color:var(--c-muted)">Details</summary>' + details + '</details></td>' +
      td + '<a href="https://wa.me/' + l.phone.replace(/\D/g, '') + '" target="_blank" rel="noopener">' + e(l.phone) + '</a>' +
      // only people who agreed to WhatsApp messages get an invite button
      (l.consent_msg ? '<div style="margin-top:4px"><a class="btn-save" style="display:inline-block;text-decoration:none;background:var(--c-green-light);color:var(--c-green)" href="' + inviteLink(l) + '" target="_blank" rel="noopener">✉️ Invite to register</a></div>' : '') + '</td>' +
      td + e(l.state) + '</td>' +
      td + tradeSelect(l) + (l.main_trade ? '<div style="color:var(--c-muted);margin-top:4px">Form: ' + e(l.main_trade) + '</div>' : '') + (l.other_trade && !/ninguno|none/i.test(l.other_trade) ? '<div style="color:var(--c-muted)">+ ' + e(l.other_trade) + '</div>' : '') + '</td>' +
      td + e(l.years) + '</td>' + td + e(l.english) + '</td>' + td + e(l.pay) + '</td>' + td + e(l.start_when) + '</td>' +
      td + (l.consent_msg ? '✅' : '❌') + ' Msg<br>' + (l.consent_share ? '✅' : '❌') + ' Share</td>' +
      td + '<select class="filter-select" onchange="saveLead(this, \'status\')">' + options + '</select></td>' +
      td + '<input class="search-input" style="min-width:160px" value="' + e(l.notes) + '" onchange="saveLead(this, \'notes\')"></td>' +
      td + '<button class="btn-suspend" style="background:var(--c-accent-light);color:var(--c-accent)" onclick="deleteLead(this)">Delete</button></td></tr>';
  }).join('') || '<tr><td colspan="12" style="text-align:center;color:var(--c-muted);padding:20px">No applicants to show.</td></tr>';
}

async function saveLead(el, field) {
  var phone = el.closest('tr').dataset.phone;
  var change = {}; change[field] = field === 'trade_fixed' && !el.value ? null : el.value;
  var res = await getSupabase().from('worker_leads').update(change).eq('phone', phone);
  if (res.error) { leadMessage('Not saved: ' + res.error.message, true); return; }
  _leads.find(function(l){ return l.phone === phone; })[field] = change[field];
  if (field === 'trade_fixed') renderLeads();
  leadMessage('✓ Saved');
}

async function deleteLead(el) {
  var phone = el.closest('tr').dataset.phone;
  var lead = _leads.find(function(l){ return l.phone === phone; });
  if (!confirm('Permanently delete ' + (lead.full_name || phone) + ' (' + phone + ')?\nThis cannot be undone. Status and notes are lost.\n\nAlso delete the response in Google Forms, or the next CSV upload adds this person again.')) return;
  // select() returns the removed rows, so a delete blocked by permissions is not reported as success
  var res = await getSupabase().from('worker_leads').delete().eq('phone', phone).select('phone');
  if (res.error || !res.data.length) { leadMessage('Not deleted: ' + (res.error ? res.error.message : 'no matching record'), true); return; }
  _leads = _leads.filter(function(l){ return l.phone !== phone; });
  renderLeads();
  leadMessage('✓ Deleted');
}

// the list as filtered on screen, opened correctly by Excel
function leadsCSV(list) {
  var cell = function(v) {
    v = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;   // keep spreadsheets from running typed formulas
    return '"' + v.replace(/"/g, '""') + '"';
  };
  var yn = function(v){ return v ? 'Y' : 'N'; };
  var phone = function(p){ return String(p || '').replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'); };
  var trade = function(k){ return TRADE_LABELS[k] ? TRADE_LABELS[k].en : ''; };
  var columns = [['Name','full_name'], ['Phone', function(l){ return phone(l.phone); }], ['Email','email'], ['State','state'],
    ['Trade', function(l){ return trade(mainTradeKey(l)); }], ['Trade (form answer)','main_trade'], ['Other trade','other_trade'],
    ['Years','years'], ['English','english'], ['Pay','pay'], ['Start / Availability','start_when'], ['Crew leader','crew_leader'],
    ['Crew size','crew_size'], ['History','history'], ['Certifications','certs'], ['Transport','transport'], ['Tools','tools'],
    ['Work authorized','work_auth'], ['Language','pref_lang'], ['Referred by','ref_name'], ['Referrer phone','ref_phone'],
    ['Msg consent', function(l){ return yn(l.consent_msg); }], ['Share consent', function(l){ return yn(l.consent_share); }],
    ['Status', function(l){ return LEAD_STATUSES[l.status] || l.status; }], ['Notes','notes'], ['Submitted','submitted_at']];
  var rows = [columns.map(function(c){ return c[0]; })].concat(list.map(function(l) {
    return columns.map(function(c){ return typeof c[1] === 'function' ? c[1](l) : l[c[1]]; });
  }));
  return rows.map(function(r){ return r.map(cell).join(','); }).join('\r\n');
}

function exportLeads() {
  var list = filteredLeads();
  if (!list.length) { leadMessage('No applicants to export.', true); return; }
  var d = new Date();
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + leadsCSV(list)], { type: 'text/csv;charset=utf-8' }));
  a.download = 'form-leads-' + new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  leadMessage('✓ ' + list.length + ' applicants exported');
}
