// 50 states + DC. The state name is stored as the last token of businesses.service_area.
var US_STATES = ['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware',
  'District of Columbia','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky',
  'Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana',
  'Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota',
  'Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas',
  'Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming'];

function areaTokens(serviceArea) {
  return (serviceArea || '').split(',').map(function(s){ return s.trim(); }).filter(Boolean);
}

// Returns '' when no state is stored (records created before the state field existed).
function stateInArea(serviceArea) {
  var t = areaTokens(serviceArea);
  for (var i = t.length - 1; i >= 0; i--) if (US_STATES.indexOf(t[i]) !== -1) return t[i];
  return '';
}

function fillStateOptions(select, firstLabel) {
  select.innerHTML = '';
  select.add(new Option(firstLabel, ''));
  US_STATES.forEach(function(s){ select.add(new Option(s, s)); });
}

// The city checkboxes are Georgia-only.
function toggleGeorgiaGrid(gridId, state) {
  var grid = document.getElementById(gridId);
  if (!grid) return;
  var show = state === 'Georgia';
  grid.style.display = show ? 'grid' : 'none';
  if (!show) grid.querySelectorAll('input[type="checkbox"]').forEach(function(cb){ cb.checked = false; });
}

function mountStateSelect(selectId, gridId, otherInputId, onPick) {
  var grid = document.getElementById(gridId);
  if (!grid || document.getElementById(selectId)) return;
  var select = document.createElement('select');
  select.id = selectId;
  select.style.cssText = 'width:100%;padding:9px 10px;margin-bottom:8px;border:0.5px solid var(--c-border);border-radius:var(--radius-sm);font-size:13px;background:var(--c-bg);color:var(--c-text)';
  fillStateOptions(select, 'Estado / State *');
  grid.parentNode.insertBefore(select, grid);
  var other = document.getElementById(otherInputId);
  if (other) other.placeholder = 'Ciudad (opcional) / City (optional)';
  toggleGeorgiaGrid(gridId, '');
  select.addEventListener('change', function() {
    toggleGeorgiaGrid(gridId, select.value);
    if (onPick && select.value) onPick();
  });
}

function setStateSelect(selectId, gridId, value) {
  var select = document.getElementById(selectId);
  if (!select) return;
  select.value = value;
  toggleGeorgiaGrid(gridId, value);
}

var STATE_CODES = ('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC').split(' ');

// <select> of two-letter codes, used by job postings
function fillStateCodeOptions(select, firstLabel) {
  var order = ['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming','District of Columbia'];
  select.innerHTML = '<option value="">' + firstLabel + '</option>' + order.map(function(n, i) {
    return '<option value="' + STATE_CODES[i] + '">' + n + '</option>';
  }).join('');
}
