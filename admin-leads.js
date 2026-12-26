// CSV upload of Google Form / team survey applicants (worker_leads). The list is shown by admin-workers.js.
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

// the admin's choice wins over what the form said; uploads never touch trade_fixed
function mainTradeKey(l) { return l.trade_fixed || l.main_trade_key; }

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
    await loadWorkers();
  } catch (e) { leadMessage('Upload failed: ' + e.message, true); }
}
