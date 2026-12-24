// Company request form. Saves through submit_staff_request (no account), then emails a notice.
function isEn() { return document.body.classList.contains('en'); }
function setLang(lang) {
  document.body.classList.toggle('en', lang === 'en');
  try { localStorage.setItem('anm-lang', lang); } catch (e) {}
}
var FIELDS = ['company_name','contact_name','contact_phone','contact_email','trade','headcount','pay_rate',
  'housing_provided','daily_allowance','state','city','start_date','end_date','notes'];

document.addEventListener('DOMContentLoaded', function() {
  var saved = ''; try { saved = localStorage.getItem('anm-lang'); } catch (e) {}
  setLang(saved || ((navigator.language || 'es').toLowerCase().indexOf('en') === 0 ? 'en' : 'es'));
  fillCategorySelect(document.getElementById('f-trade'), '—', function(c){ return c.en + ' / ' + c.es; });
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
  btn.disabled = true;
  var res = await getSupabase().rpc('submit_staff_request', { r: data });
  if (res.error) {
    btn.disabled = false;
    return say('No se pudo enviar. Escríbanos a hola@amigosnearme.com.', 'Could not send. Please email hola@amigosnearme.com.');
  }
  fetch('https://formspree.io/f/mzeejqql', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(Object.assign({ _subject: 'Worker request: ' + data.company_name }, data))
  }).catch(function(){});   // the request is already saved
  document.getElementById('req-form').style.display = 'none';
  say('¡Solicitud recibida! Le contactaremos pronto.', 'Request received! We will contact you soon.', true);
}
