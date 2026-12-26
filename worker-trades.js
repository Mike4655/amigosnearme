// Worker trades — same list as the AmigosNearMe Google Form. Used by signup, profile edit, search and home.
var TRADE_GROUPS = [
  { es: 'Construcción', en: 'Construction', items: [
    ['framing', 'Carpintería de estructura', 'Framing'],
    ['finish_carpentry', 'Carpintería de acabados', 'Finish carpentry'],
    ['concrete', 'Concreto', 'Concrete'],
    ['masonry', 'Albañilería, bloques, ladrillo', 'Masonry'],
    ['roofing', 'Techos', 'Roofing'],
    ['siding', 'Revestimiento exterior', 'Siding'],
    ['insulation', 'Aislamiento', 'Insulation'],
    ['drywall', 'Tablaroca', 'Drywall'],
    ['painting', 'Pintura', 'Painting'],
    ['flooring_tile', 'Pisos y azulejo', 'Flooring and tile'],
    ['acoustic_ceiling', 'Techo falso', 'Acoustic ceiling'],
    ['grading_excavation', 'Excavación y movimiento de tierra', 'Grading and excavation'],
    ['paving', 'Pavimento', 'Paving'],
    ['demolition', 'Demolición', 'Demolition'],
    ['electrical', 'Electricidad', 'Electrical'],
    ['plumbing', 'Plomería', 'Plumbing'],
    ['pipe_fitter', 'Tubero (Pipe Fitter)', 'Pipe Fitter'],
    ['hvac', 'Aire acondicionado y ductos', 'HVAC and duct'],
    ['welding', 'Soldadura', 'Welding'],
    ['ironwork_rebar', 'Hierro estructural y varilla', 'Ironwork and rebar'],
    ['scaffolding', 'Andamios', 'Scaffolding'],
    ['construction_laborer', 'Ayudante', 'Helper']
  ]},
  { es: 'Manufactura y almacén', en: 'Manufacturing & warehouse', items: [
    ['production_assembly', 'Línea de producción y ensamble', 'Production line and assembly'],
    ['packaging', 'Empaque', 'Packaging'],
    ['quality_inspector', 'Control de calidad', 'Quality inspector'],
    ['food_processing', 'Procesamiento de pollo y alimentos', 'Poultry and food processing'],
    ['warehouse_forklift', 'Almacén y montacargas', 'Warehouse and forklift'],
    ['machine_operator', 'Operador de maquinaria', 'Machine operator'],
    ['cnc_machinist', 'Maquinista CNC', 'CNC machinist'],
    ['industrial_maintenance', 'Mantenimiento industrial', 'Industrial maintenance']
  ]},
  { es: 'Otros', en: 'Other', items: [
    ['cleaning', 'Limpieza', 'Cleaning'],
    ['landscaping', 'Jardinería', 'Landscaping']
  ]}
];

var TRADE_LABELS = {};
var TRADE_KEYS = [];
TRADE_GROUPS.forEach(function(g) {
  g.items.forEach(function(t) { TRADE_KEYS.push(t[0]); TRADE_LABELS[t[0]] = { es: t[1], en: t[2] }; });
});

// Values saved before this list existed
var TRADE_ALIASES = {
  helper: 'construction_laborer',
  construction: 'construction_laborer', construction_day_labor: 'construction_laborer',
  commercial_cleaning: 'cleaning', commercial_cleaning_crews: 'cleaning'
};
var LEGACY_TRADE_LABELS = {
  kitchen: { es: 'Cocina / Restaurante', en: 'Kitchen / Restaurant' },
  kitchen_restaurant: { es: 'Cocina / Restaurante', en: 'Kitchen / Restaurant' },
  moving: { es: 'Mudanzas / Carga', en: 'Moving / Loading' },
  moving_loading: { es: 'Mudanzas / Carga', en: 'Moving / Loading' },
  warehouse: { es: 'Producción / Almacén', en: 'Production / Warehouse' },
  production_warehouse: { es: 'Producción / Almacén', en: 'Production / Warehouse' },
  agriculture: { es: 'Trabajo agrícola', en: 'Agricultural work' },
  agricultural_work: { es: 'Trabajo agrícola', en: 'Agricultural work' },
  events: { es: 'Eventos / Estacionamiento', en: 'Events / Valet' },
  events_parking: { es: 'Eventos / Estacionamiento', en: 'Events / Valet' },
  events_valet_parking: { es: 'Eventos / Estacionamiento', en: 'Events / Valet' },
  general: { es: 'Trabajo general', en: 'General labor' },
  other_general_labor: { es: 'Trabajo general', en: 'General labor' },
  other: { es: 'Trabajo general', en: 'General labor' }
};

function tradeKey(value) { return TRADE_ALIASES[value] || value; }

function tradeLabel(value, isEn) {
  var l = TRADE_LABELS[tradeKey(value)] || LEGACY_TRADE_LABELS[value];
  return l ? l[isEn ? 'en' : 'es'] : value;
}

// Names a trade can arrive under (the Google Form and older entries still use the former ones)
var TRADE_OLD_NAMES = { pipe_fitter: ['pipefitter', 'pipe fitters', 'tubero'], construction_laborer: ['construction laborer', 'ayudante de construcción', 'laborer'] };
function tradeNames(k) {
  return [TRADE_LABELS[k].en.toLowerCase(), TRADE_LABELS[k].es.toLowerCase()].concat(TRADE_OLD_NAMES[k] || []);
}

// A worker's trade keys, including free-text entries that exactly name a trade
function workerTradeKeys(w) {
  var keys = (w.staffing_types || []).map(tradeKey).filter(function(k, i, a) { return a.indexOf(k) === i; });
  (w.staffing_type_other || '').split(',').forEach(function(text) {
    var t = text.trim().toLowerCase();
    if (!t) return;
    TRADE_KEYS.forEach(function(k) {
      if ((k === t || tradeNames(k).indexOf(t) !== -1) && keys.indexOf(k) === -1) keys.push(k);
    });
  });
  return keys;
}

function tradeHeading(g) {
  return '<div style="grid-column:1/-1;width:100%;font-size:11px;font-weight:600;color:var(--c-muted);text-transform:uppercase;margin-top:6px">' +
    '<span data-es>' + g.es + '</span><span data-en>' + g.en + '</span></div>';
}

// Signup: clickable chips
function buildTradeChips(gridId, onClickName) {
  var grid = document.getElementById(gridId);
  if (!grid) return;
  grid.innerHTML = TRADE_GROUPS.map(function(g) {
    return tradeHeading(g) + g.items.map(function(t) {
      return '<div class="cat-chip" data-key="' + t[0] + '" onclick="' + onClickName + '(this)">' +
        '<span data-es>' + t[1] + '</span><span data-en>' + t[2] + '</span></div>';
    }).join('');
  }).join('');
}

// Profile edit: checkboxes with id wp-type-<key>
function buildTradeCheckboxes(gridId) {
  var grid = document.getElementById(gridId);
  if (!grid) return;
  grid.innerHTML = TRADE_GROUPS.map(function(g) {
    return tradeHeading(g) + g.items.map(function(t) {
      return '<label style="display:flex;align-items:center;gap:6px;font-size:13px;padding:6px 12px;border:0.5px solid var(--c-border);border-radius:20px;cursor:pointer">' +
        '<input type="checkbox" id="wp-type-' + t[0] + '" value="' + t[0] + '" style="accent-color:var(--c-green)"> ' +
        '<span data-es>' + t[1] + '</span><span data-en>' + t[2] + '</span></label>';
    }).join('');
  }).join('');
}

// Search sidebar
function buildTradeFilter(groupId) {
  var box = document.getElementById(groupId);
  if (!box) return;
  box.style.maxHeight = '320px';
  box.style.overflowY = 'auto';
  box.innerHTML = TRADE_GROUPS.map(function(g) {
    return tradeHeading(g) + g.items.map(function(t) {
      return '<label class="filter-option"><input type="checkbox" value="' + t[0] + '" onchange="filterChange()"> ' +
        '<span data-es-text="' + t[1] + '" data-en-text="' + t[2] + '">' + t[1] + '</span> <span class="filter-count"></span></label>';
    }).join('');
  }).join('');
}

// A worker can choose at most this many trades, typed ones included
var MAX_TRADES = 3;
function typedTrades(text) {
  return String(text || '').split(',').map(function(s) { return s.trim(); }).filter(Boolean);
}
function tradeLimitMessage(isEn) {
  return isEn ? 'You can choose up to ' + MAX_TRADES + ' trades, including typed ones.'
              : 'Puede elegir máximo ' + MAX_TRADES + ' oficios, incluidos los escritos.';
}

// Experience "Role / Job" list = the trades the worker chose (all trades if none yet)
function expRoleList(keys, typed) {
  var list = keys.map(function(k) { return { value: tradeLabel(k, true), key: k }; })
    .concat(typed.map(function(t) { return { value: t }; }));
  if (!list.length) list = TRADE_KEYS.map(function(k) { return { value: tradeLabel(k, true), key: k }; });
  return list;
}
function fillExpRole(select, otherInput, keys, typed, isEn, initial) {
  var current = initial !== undefined ? initial : select.value;
  if (current === '__other__') current = '';
  var wasOther = initial === undefined && select.value === '__other__';
  var list = expRoleList(keys, typed);
  select.innerHTML = '';
  select.add(new Option(isEn ? '-- Select --' : '-- Seleccionar --', ''));
  list.forEach(function(r) { select.add(new Option(r.key ? tradeLabel(r.key, isEn) : r.value, r.value)); });
  select.add(new Option(isEn ? 'Other (type below)' : 'Otro (escribe abajo)', '__other__'));
  var listed = list.some(function(r) { return r.value === current; });
  if (wasOther) select.value = '__other__';
  else if (current && !listed) { select.value = '__other__'; if (otherInput) otherInput.value = current; }
  else select.value = current;
  if (otherInput) {
    otherInput.style.display = select.value === '__other__' ? 'block' : 'none';
    otherInput.placeholder = isEn ? 'e.g. Forklift mechanic' : 'ej. Mecánico de montacargas';
  }
}

// Keep the typed-trade box within the limit: closed when 3 are already picked, extra entries cut off
function watchTradeLimit(inputId, pickedCount) {
  function apply() {
    var box = document.getElementById(inputId);
    if (!box) return;
    var isEn = document.body.classList.contains('en');
    var room = MAX_TRADES - pickedCount();
    var typed = typedTrades(box.value);
    if (typed.length > Math.max(room, 0)) box.value = typed.slice(0, Math.max(room, 0)).join(', ');
    box.disabled = room <= 0 && !box.value;
    if (!box.dataset.hint) box.dataset.hint = box.placeholder;
    box.placeholder = box.disabled
      ? (isEn ? 'You already chose 3 trades' : 'Ya eligió 3 oficios')
      : box.dataset.hint;
    box.style.opacity = box.disabled ? '0.55' : '1';
  }
  ['input', 'change', 'click', 'focusin'].forEach(function(type) { document.addEventListener(type, apply); });
  new MutationObserver(apply).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  setTimeout(apply, 1500);
}

// Optional worker questions shared by signup, profile edit and admin: [value, Spanish, English]
var WORKER_OPTIONS = {
  english_level: [['none', 'No hablo inglés', 'No English'], ['basic', 'Básico', 'Basic'], ['intermediate', 'Intermedio', 'Intermediate'], ['fluent', 'Avanzado / fluido', 'Fluent']],
  own_tools: [['yes', 'Sí, tengo las herramientas de mi oficio', 'Yes, for my trade'], ['some', 'Tengo algunas', 'Some'], ['no', 'No tengo', 'No']],
  available_from: [['now', 'De inmediato', 'Immediately'], ['1week', 'En 1 semana', 'Within 1 week'], ['2weeks', 'En 2 semanas', 'Within 2 weeks'], ['month', 'En 1 mes o más', 'In 1 month or more']],
};

function workerOptionLabel(field, value, isEn) {
  var found = (WORKER_OPTIONS[field] || []).filter(function(o) { return o[0] === value; })[0];
  return found ? found[isEn ? 2 : 1] : (value || '');
}
