// Job categories and work types — edit here to add/remove options.
// Changes apply to: admin.html, jobs.html, job-detail.html, index.html

// Trades come from worker-trades.js (load it first)
var JOB_CATEGORIES = [];
TRADE_GROUPS.forEach(function(g) {
  g.items.forEach(function(t) { JOB_CATEGORIES.push({ value: t[0], es: t[1], en: t[2], group: g }); });
});
JOB_CATEGORIES.push({ value: 'other', es: 'Otro', en: 'Other' });

// Categories on postings saved before the trade list
var LEGACY_JOB_CATEGORIES = {
  kitchen: { en: 'Kitchen', es: 'Cocina' }, kitchen_restaurant: { en: 'Kitchen', es: 'Cocina' },
  construction: { en: 'Construction', es: 'Construcción' }, moving: { en: 'Moving', es: 'Mudanzas' },
  other_general_labor: { en: 'General Labor', es: 'Mano de obra' },
  helper: { en: 'Helper', es: 'Ayudante' }
};

var JOB_WORK_TYPES = [
  { value: 'gig',       en: 'Gig / One-time',  es: 'Eventual' },
  { value: 'part_time', en: 'Part-time',        es: 'Medio tiempo' },
  { value: 'full_time', en: 'Full-time',        es: 'Tiempo completo' },
];

// Helper: value → label
function jobCatLabel(value, lang) {
  var c = LEGACY_JOB_CATEGORIES[value] || JOB_CATEGORIES.find(function(c){ return c.value === value; });
  return c ? c[lang] || c.en : value;
}
function jobWorkLabel(value, lang) {
  var w = JOB_WORK_TYPES.find(function(w){ return w.value === value; });
  return w ? w[lang] || w.en : value;
}

// "City, ST" for a job row
function jobPlace(j) {
  var city = j.city || '';
  if (city) city = city.charAt(0).toUpperCase() + city.slice(1);
  return [city, j.state].filter(Boolean).join(', ');
}

// Grouped <option>s; labelFn(category) returns the visible text
function fillCategorySelect(sel, firstLabel, labelFn) {
  sel.innerHTML = '<option value="">' + firstLabel + '</option>';
  var parent = sel, last = null;
  JOB_CATEGORIES.forEach(function(c) {
    if (c.group !== last) {
      last = c.group;
      parent = sel;
      if (c.group) { parent = document.createElement('optgroup'); parent.label = c.group.en + ' / ' + c.group.es; sel.appendChild(parent); }
    }
    var opt = document.createElement('option');
    opt.value = c.value; opt.textContent = labelFn(c);
    parent.appendChild(opt);
  });
}

// Keep an old category selectable when editing an old posting
function setCategoryValue(sel, value) {
  if (value && !Array.from(sel.options).some(function(o){ return o.value === value; })) {
    var opt = document.createElement('option');
    opt.value = value; opt.textContent = jobCatLabel(value, 'en') + ' (old)';
    sel.appendChild(opt);
  }
  sel.value = value || '';
}
