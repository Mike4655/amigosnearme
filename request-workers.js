// Company request form. Saves through submit_staff_request (no account), then emails a notice.
function isEn() { return document.body.classList.contains('en'); }
function setLang(lang) {
  document.body.classList.toggle('en', lang === 'en');
  try { localStorage.setItem('anm-lang', lang); } catch (e) {}
}
var FIELDS = ['company_name','contact_name','contact_phone','contact_email','state','city','start_date','end_date','notes'];
var LINE_FIELDS = ['trade','trade_other','headcount','pay_rate','housing_provided','daily_allowance'];
var MAX_LINES = 10;

// one block per trade: its own headcount, pay, housing and allowance
function addLine() {
  var box = document.getElementById('lines');
  if (box.children.length >= MAX_LINES) return;
  var t = function(es, en) { return '<span data-es>' + es + '</span><span data-en>' + en + '</span>'; };
  var num = 'type="number" min="0" step="0.01"';
  var line = document.createElement('div');
  line.className = 'line';
  line.innerHTML =
    '<label>' + t('Oficio *', 'Trade *') + '<select data-f="trade" required></select></label>' +
    '<label style="display:none">' + t('Escriba el oficio *', 'Type the trade *') + '<input data-f="trade_other" type="text" maxlength="80" disabled></label>' +
    '<label>' + t('Cuántos trabajadores *', 'Number of workers *') + '<input data-f="headcount" type="number" min="1" max="999" required></label>' +
    '<label>PAY ($ / HR) *<input data-f="pay_rate" ' + num + ' required></label>' +
    '<label>HOUSING (Y/N) *<select data-f="housing_provided" required><option value="">—</option><option value="true">Y</option><option value="false">N</option></select></label>' +
    '<label>DAILY ALLOWANCE ($ / DAY)<input data-f="daily_allowance" ' + num + '></label>' +
    '<button type="button" class="remove">' + t('Quitar', 'Remove') + '</button>';
  fillCategorySelect(line.querySelector('select'), '—', function(c){ return c.en + ' / ' + c.es; });
  // "Other": the company types the trade name
  var sel = line.querySelector('select'), other = line.querySelector('[data-f="trade_other"]');
  sel.addEventListener('change', function() {
    var on = sel.value === 'other';
    other.parentNode.style.display = on ? '' : 'none';
    other.disabled = !on; other.required = on;
  });
  line.querySelector('.remove').onclick = function() { line.remove(); showRemove(); };
  box.appendChild(line);
  showRemove();
  applyService();
}
function serviceType() {
  var picked = document.querySelector('input[name="service"]:checked');
  return picked ? picked.value : '';
}
// pay, housing and allowance (and the one-time fee) apply to direct hire only
function applyService() {
  var direct = serviceType() === 'direct';
  ['pay_rate','housing_provided','daily_allowance'].forEach(function(f) {
    document.querySelectorAll('#lines [data-f="' + f + '"]').forEach(function(el) {
      el.disabled = !direct;
      el.closest('label').style.display = direct ? '' : 'none';
    });
  });
  document.getElementById('fee-row').style.display = direct ? '' : 'none';
  document.getElementById('f-fee').required = direct;
}
function showRemove() {
  var all = document.querySelectorAll('#lines .line');
  all.forEach(function(l) { l.querySelector('.remove').style.display = all.length > 1 ? '' : 'none'; });
  document.getElementById('add-line').style.display = all.length < MAX_LINES ? '' : 'none';
}
function readLines() {
  return Array.from(document.querySelectorAll('#lines .line')).map(function(line) {
    var o = {};
    LINE_FIELDS.forEach(function(f) { var el = line.querySelector('[data-f="' + f + '"]'), v = el.value.trim(); if (v && !el.disabled) o[f] = v; });
    return o;
  });
}

document.addEventListener('DOMContentLoaded', function() {
  var saved = ''; try { saved = localStorage.getItem('anm-lang'); } catch (e) {}
  setLang(saved || ((navigator.language || 'es').toLowerCase().indexOf('en') === 0 ? 'en' : 'es'));
  addLine();
  document.querySelectorAll('input[name="service"]').forEach(function(r) { r.addEventListener('change', applyService); });
  applyService();
  document.getElementById('add-line').addEventListener('click', addLine);
  fillStateCodeOptions(document.getElementById('f-state'), '—');
  document.getElementById('req-form').addEventListener('submit', sendRequest);
});

async function sendRequest(ev) {
  ev.preventDefault();
  var msg = document.getElementById('msg'), btn = document.getElementById('send');
  function say(es, en, ok) { msg.textContent = isEn() ? en : es; msg.style.color = ok ? '#1D9E75' : '#C94F2B'; }
  if (document.getElementById('f-website').value) return;   // only bots fill the hidden field
  var data = {};
  FIELDS.forEach(function(f) { var v = document.getElementById('f-' + f).value.trim(); if (v) data[f] = v; });
  if (data.end_date && data.end_date < data.start_date)
    return say('La fecha final es anterior a la fecha de inicio.', 'The finish date is before the start date.');
  data.service_type = serviceType();
  data.lines = readLines();
  var trades = data.lines.map(function(l){ return l.trade === 'other' ? 'other:' + String(l.trade_other || '').toLowerCase() : l.trade; });
  if (new Set(trades).size !== trades.length)
    return say('Cada oficio debe aparecer una sola vez.', 'Each trade can be listed only once.');
  btn.disabled = true;
  var res = await getSupabase().rpc('submit_staff_request', { r: data });
  if (res.error) {
    btn.disabled = false;
    return say('No se pudo enviar. Escríbanos a hola@amigosnearme.com.', 'Could not send. Please email hola@amigosnearme.com.');
  }
  fetch('https://formspree.io/f/mzeejqql', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(Object.assign({ _subject: 'Worker request: ' + data.company_name }, data, {
      lines: data.lines.map(function(l) {
        if (data.service_type === 'staffing') return (l.trade_other || l.trade) + ' x' + l.headcount;
        return (l.trade_other || l.trade) + ' x' + l.headcount + ', $' + l.pay_rate + '/hr, housing ' + (l.housing_provided === 'true' ? 'Y' : 'N') + ', allowance ' + (l.daily_allowance ? '$' + l.daily_allowance + '/day' : '-');
      }).join(' | ')
    }))
  }).catch(function(){});   // the request is already saved
  document.getElementById('req-form').style.display = 'none';
  say('¡Solicitud recibida! Le contactaremos pronto.', 'Request received! We will contact you soon.', true);
}
