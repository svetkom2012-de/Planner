'use strict';

/* =========================================================
   Планировщик: задачи и события, данные в localStorage
   ========================================================= */

const LS_KEY = 'planner-data-v1';
const LS_NOTIFIED = 'planner-notified-v1';

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
const PRI = {
  high: { label: 'высокая', cls: 'p-high' },
  mid: { label: 'средняя', cls: 'p-mid' },
  low: { label: 'низкая', cls: 'p-low' }
};
const REPEAT_LABEL = { none: 'не повторять', daily: 'каждый день', weekdays: 'по будням', weekly: 'каждую неделю', monthly: 'каждый месяц' };
const REMIND_MIN = { none: null, at: 0, m10: 10, m30: 30, h1: 60 };
const PALETTE = ['#3B82F6', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981', '#0EA5E9', '#FACC15', '#64748B'];

/* ---------- Утилиты ---------- */
const $ = (s, r = document) => r.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const keyOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
function dateOf(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
const todayKey = () => keyOf(new Date());
function addDays(k, n) { const d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); }
function humanDate(k, withWeekday) {
  const d = dateOf(k);
  let s = d.getDate() + ' ' + MONTHS_GEN[d.getMonth()];
  if (d.getFullYear() !== new Date().getFullYear()) s += ' ' + d.getFullYear();
  if (withWeekday) s = WEEKDAYS[d.getDay()].toLowerCase() + ', ' + s;
  return s;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- Данные ---------- */
let data;
let storageOk = true;

function defaultData() {
  return {
    version: 1,
    items: [],
    categories: [
      { id: 'c-work', name: 'Работа', color: '#4f7cac' },
      { id: 'c-home', name: 'Дом', color: '#5e9e6e' },
      { id: 'c-family', name: 'Семья', color: '#c9822b' },
      { id: 'c-me', name: 'Личное', color: '#9a6bb5' }
    ],
    lastBackup: null,
    backupSnoozeUntil: null
  };
}

function normalizeItem(it) {
  const n = Object.assign({
    id: uid(), type: 'task', title: '', date: todayKey(), time: '', endTime: '',
    priority: 'mid', categoryId: null, notes: '', checklist: [], repeat: 'none',
    until: null, skipDates: [], doneDates: [], done: false, remind: 'none', order: Date.now()
  }, it);
  if (!PRI[n.priority]) n.priority = 'mid';
  if (!REPEAT_LABEL[n.repeat]) n.repeat = 'none';
  if (!(n.remind in REMIND_MIN)) n.remind = 'none';
  if (!Array.isArray(n.checklist)) n.checklist = [];
  if (!Array.isArray(n.skipDates)) n.skipDates = [];
  if (!Array.isArray(n.doneDates)) n.doneDates = [];
  if (n.type === 'event') { n.done = false; n.doneDates = []; }
  return n;
}

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    data = raw ? JSON.parse(raw) : defaultData();
  } catch (e) {
    storageOk = false;
    data = defaultData();
  }
  if (!data || typeof data !== 'object') data = defaultData();
  if (!Array.isArray(data.categories)) data.categories = defaultData().categories;
  data.items = Array.isArray(data.items) ? data.items.map(normalizeItem) : [];
}

function save() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(data));
  } catch (e) {
    storageOk = false;
    $('#storageBanner').hidden = false;
  }
}

const findItem = id => data.items.find(x => x.id === id);
const catById = id => data.categories.find(c => c.id === id);
function catColor(it) { const c = catById(it.categoryId); return c ? c.color : '#b8bbbf'; }

/* ---------- Повторы и выполнение ---------- */
function occursOn(it, k) {
  if (it.repeat === 'none') return it.date === k;
  if (k < it.date) return false;
  if (it.until && k > it.until) return false;
  if (it.skipDates.includes(k)) return false;
  const d = dateOf(k);
  const s = dateOf(it.date);
  switch (it.repeat) {
    case 'daily': return true;
    case 'weekdays': { const w = d.getDay(); return w >= 1 && w <= 5; }
    case 'weekly': return d.getDay() === s.getDay();
    case 'monthly': {
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(s.getDate(), last);
    }
  }
  return false;
}

const isDone = (it, k) => it.repeat !== 'none' ? it.doneDates.includes(k) : !!it.done;

function setDone(it, k, v) {
  if (it.repeat !== 'none') {
    const s = new Set(it.doneDates);
    v ? s.add(k) : s.delete(k);
    it.doneDates = [...s];
  } else {
    it.done = v;
  }
}

/* ---------- Состояние экрана и фильтры ---------- */
const now0 = new Date();
const ui = {
  y: now0.getFullYear(), m: now0.getMonth(), selected: todayKey(),
  q: '', cat: '', pri: '', status: '', overdueOpen: true
};
let lastToday = todayKey();

const anyFilter = () => !!(ui.cat || ui.pri || ui.status);

function passes(it, k) {
  if (ui.cat) {
    if (ui.cat === '__none') { if (catById(it.categoryId)) return false; }
    else if (it.categoryId !== ui.cat) return false;
  }
  if (ui.pri && it.priority !== ui.pri) return false;
  if (ui.status) {
    const d = isDone(it, k);
    if (ui.status === 'open' && (d || it.type === 'event')) return false;
    if (ui.status === 'done' && !d) return false;
  }
  return true;
}

/* Порядок записей в дне (ТЗ, п. 9):
   0 — события на весь день, 1 — записи со временем (по времени),
   2 — записи без времени (ручной порядок), 3 — выполненные задачи (в конце). */
const isAllDay = it => it.type === 'event' && !it.time;
function dayGroup(it, k) {
  if (isAllDay(it)) return 0;
  if (it.type === 'task' && isDone(it, k)) return 3;
  return it.time ? 1 : 2;
}
// Менять порядок перетаскиванием можно только у невыполненных задач без времени
const isReorderable = (it, k) => dayGroup(it, k) === 2;

function compareInDay(a, b, k) {
  const ga = dayGroup(a, k);
  const gb = dayGroup(b, k);
  if (ga !== gb) return ga - gb;
  if (ga === 1 || ga === 3) {
    // со временем — по времени; среди выполненных сначала те, что со временем
    const ta = a.time || '99:99';
    const tb = b.time || '99:99';
    if (ta !== tb) return ta < tb ? -1 : 1;
    if (a.type !== b.type) return a.type === 'event' ? -1 : 1;
  }
  return a.order - b.order;
}

function itemsOn(k, filtered = true) {
  return data.items
    .filter(it => occursOn(it, k) && (!filtered || passes(it, k)))
    .sort((a, b) => compareInDay(a, b, k));
}

function overdueItems() {
  const t = todayKey();
  return data.items
    .filter(it => it.type === 'task' && it.repeat === 'none' && !it.done && it.date < t && passes(it, it.date))
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order);
}

/* ---------- Отрисовка ---------- */
function render() {
  renderFilters();
  renderGrid();
  renderSide();
  renderBanner();
}

function renderFilters() {
  const sel = $('#filterCat');
  if (ui.cat && ui.cat !== '__none' && !catById(ui.cat)) ui.cat = '';
  sel.innerHTML = '<option value="">Все категории</option>' +
    data.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('') +
    '<option value="__none">Без категории</option>';
  sel.value = ui.cat;
  sel.classList.toggle('active', !!ui.cat);
  $('#filterPri').classList.toggle('active', !!ui.pri);
  $('#filterStatus').classList.toggle('active', !!ui.status);
  $('#filterReset').hidden = !anyFilter();
}

function chipHtml(it, k) {
  return `<div class="chip${isDone(it, k) ? ' done' : ''}" data-id="${it.id}" data-date="${k}" data-drag="chip" style="--c:${catColor(it)}">` +
    (it.time ? `<span class="t">${it.time}</span> ` : '') + esc(it.title) + '</div>';
}

function renderGrid() {
  $('#monthTitle').textContent = MONTHS[ui.m] + ' ' + ui.y;
  const first = new Date(ui.y, ui.m, 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(ui.y, ui.m + 1, 0).getDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const t = todayKey();
  let html = '';
  for (let i = 0; i < cells; i++) {
    const d = new Date(ui.y, ui.m, 1 - offset + i);
    const k = keyOf(d);
    const list = itemsOn(k);
    const cls = ['cell'];
    if (d.getMonth() !== ui.m) cls.push('out');
    if (k === t) cls.push('today');
    if (k === ui.selected) cls.push('selected');
    if (d.getDay() === 0 || d.getDay() === 6) cls.push('weekend');
    const chips = list.slice(0, 3).map(it => chipHtml(it, k)).join('');
    const more = list.length > 3 ? `<div class="more">ещё ${list.length - 3}</div>` : '';
    const dots = list.slice(0, 4).map(it => `<i class="dot${isDone(it, k) ? ' done' : ''}" style="background:${catColor(it)}"></i>`).join('') +
      (list.length > 4 ? '<i class="dot-more">+</i>' : '');
    const label = humanDate(k, true) + (list.length ? ', записей: ' + list.length : '');
    html += `<div class="${cls.join(' ')}" data-date="${k}" role="button" tabindex="0" aria-label="${esc(label)}">` +
      `<div class="num">${d.getDate()}</div><div class="chips">${chips}${more}</div><div class="dots">${dots}</div></div>`;
  }
  $('#grid').innerHTML = html;
}

function itemHtml(it, k, showDate) {
  const done = isDone(it, k);
  const cat = catById(it.categoryId);
  const meta = [];
  if (showDate) meta.push(humanDate(k));
  if (it.time) meta.push(it.time + (it.endTime ? '–' + it.endTime : ''));
  else if (isAllDay(it)) meta.push('весь день');
  if (cat) meta.push(`<span class="cat" style="--c:${cat.color}">${esc(cat.name)}</span>`);
  if (it.repeat !== 'none') meta.push('↻ ' + REPEAT_LABEL[it.repeat]);
  if (it.checklist.length) meta.push(`☑ ${it.checklist.filter(c => c.done).length}/${it.checklist.length}`);
  if (it.notes) meta.push('<span title="Есть заметка">заметка</span>');
  if (it.remind !== 'none' && it.time) meta.push('<span title="Напоминание включено">🔔</span>');
  const lead = it.type === 'task'
    ? `<input type="checkbox" class="check" data-action="toggle" ${done ? 'checked' : ''} aria-label="Выполнено">`
    : '<span class="ev-mark" title="Событие"></span>';
  const open = it.type === 'task' && !done;   // невыполненная задача — светло-голубой фон
  return `<li class="item${done ? ' done' : ''}${open ? ' open-task' : ''}" data-id="${it.id}" data-date="${k}" data-group="${dayGroup(it, k)}" style="--c:${catColor(it)}">` +
    `<span class="grip" data-drag="grip" title="Перетащить" aria-hidden="true">⋮⋮</span>${lead}` +
    `<div class="body" data-action="edit"><div class="title"><span class="pri ${PRI[it.priority].cls}" title="Важность: ${PRI[it.priority].label}"></span>${esc(it.title)}</div>` +
    (meta.length ? `<div class="meta">${meta.join('<span class="sep">·</span>')}</div>` : '') +
    '</div></li>';
}

function renderSide() {
  renderOverdue();
  if (ui.q.trim()) renderResults(); else renderDay();
}

function renderOverdue() {
  const el = $('#overdue');
  const list = overdueItems();
  if (!list.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `<details class="overdue-box"${ui.overdueOpen ? ' open' : ''}><summary>Просрочено<span class="count">${list.length}</span></summary>` +
    '<ul class="list">' + list.map(it => {
      const meta = [humanDate(it.date)];
      const cat = catById(it.categoryId);
      if (it.time) meta.push(it.time);
      if (cat) meta.push(`<span class="cat" style="--c:${cat.color}">${esc(cat.name)}</span>`);
      return `<li class="item" data-id="${it.id}" data-date="${it.date}" style="--c:${catColor(it)}">` +
        '<span class="grip" data-drag="grip" title="Перетащить" aria-hidden="true">⋮⋮</span>' +
        `<div class="body" data-action="edit"><div class="title"><span class="pri ${PRI[it.priority].cls}"></span>${esc(it.title)}</div>` +
        `<div class="meta">${meta.join('<span class="sep">·</span>')}</div></div>` +
        '<div class="row-actions"><button type="button" data-action="to-today" title="Перенести на сегодня">На сегодня</button>' +
        '<button type="button" data-action="mark-done" title="Отметить выполненной">✓</button>' +
        '<button type="button" data-action="delete" title="Удалить">✕</button></div></li>';
    }).join('') + '</ul></details>';
  el.querySelector('details').addEventListener('toggle', e => { ui.overdueOpen = e.target.open; });
}

function renderDay() {
  const k = ui.selected;
  const list = itemsOn(k);
  const isToday = k === todayKey();
  const eyebrow = isToday ? 'Сегодня, ' + WEEKDAYS[dateOf(k).getDay()].toLowerCase() : WEEKDAYS[dateOf(k).getDay()];
  let html = `<div class="panel-head"><div><div class="eyebrow">${eyebrow}</div><h3>${humanDate(k)}</h3></div>` +
    '<button type="button" class="btn-icon add" data-action="add" title="Добавить" aria-label="Добавить запись">+</button></div>';
  if (!list.length) {
    html += `<p class="empty">${anyFilter() ? 'Нет записей, подходящих под фильтры.' : 'Записей нет. Нажмите «+», чтобы добавить.'}</p>`;
  }
  html += `<ul class="list" id="dayList" data-date="${k}">${list.map(it => itemHtml(it, k, false)).join('')}</ul>`;
  html += '<form class="quick-add" id="quickAdd" autocomplete="off">' +
    '<input id="quickInput" type="text" maxlength="200" placeholder="Добавить задачу…" aria-label="Быстро добавить задачу на этот день"></form>';
  $('#dayPanel').innerHTML = html;
}

// Строка быстрого добавления (ТЗ, п. 6): задача на выбранный день, остальные поля по умолчанию
function quickAdd(title) {
  title = title.trim();
  if (!title) return false;
  data.items.push(normalizeItem({ id: uid(), type: 'task', title, date: ui.selected, order: Date.now() }));
  save();
  render();
  const inp = $('#quickInput');
  if (inp) inp.focus();
  return true;
}

function renderResults() {
  const q = ui.q.trim().toLowerCase();
  const res = data.items.filter(it => {
    const hay = [it.title, it.notes, ...it.checklist.map(c => c.text)].join(' ').toLowerCase();
    return hay.includes(q) && passes(it, it.date);
  }).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time || '').localeCompare(b.time || ''));
  let html = `<div class="panel-head"><div><div class="eyebrow">Поиск</div><h3>Найдено: ${res.length}</h3></div>` +
    '<button type="button" class="btn ghost sm" data-action="clear-search">Закрыть поиск</button></div>';
  if (!res.length) html += '<p class="empty">Ничего не нашлось. Попробуйте другое слово или сбросьте фильтры.</p>';
  html += `<ul class="list">${res.map(it => itemHtml(it, it.date, true)).join('')}</ul>`;
  $('#dayPanel').innerHTML = html;
}

function renderBanner() {
  $('#storageBanner').hidden = storageOk;
  const b = $('#backupBanner');
  const now = Date.now();
  const last = data.lastBackup ? Date.parse(data.lastBackup) : 0;
  const snooze = data.backupSnoozeUntil ? Date.parse(data.backupSnoozeUntil) : 0;
  const need = data.items.length > 0 && now - last > 7 * 864e5 && now > snooze;
  b.hidden = !need;
  if (need) {
    $('#backupText').textContent = last
      ? `Последняя резервная копия — ${humanDate(keyOf(new Date(last)))}. Пора сделать новую.`
      : 'Резервной копии ещё нет. Сохраните данные в файл, чтобы не потерять их.';
  }
}

function selectDate(k, scroll) {
  ui.selected = k;
  const d = dateOf(k);
  ui.y = d.getFullYear();
  ui.m = d.getMonth();
  if (ui.q) { ui.q = ''; $('#search').value = ''; }
  renderGrid();
  renderSide();
  if (scroll && window.innerWidth <= 960) {
    const side = $('#side');
    if (side.getBoundingClientRect().top > window.innerHeight - 80) side.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ---------- Действия с записями ---------- */
function moveOccurrence(id, from, to) {
  const it = findItem(id);
  if (!it || from === to) return it;
  if (it.repeat === 'none') { it.date = to; return it; }
  // Переносим один день серии: исключаем его из повторов и создаём отдельную запись
  if (!it.skipDates.includes(from)) it.skipDates.push(from);
  const copy = normalizeItem(Object.assign(clone(it), {
    id: uid(), repeat: 'none', date: to, done: it.doneDates.includes(from),
    doneDates: [], skipDates: [], until: null
  }));
  data.items.push(copy);
  return copy;
}

function reorder(it, date, beforeId) {
  const list = itemsOn(date, false).filter(x => x.id !== it.id && isReorderable(x, date));
  let idx = beforeId ? list.findIndex(x => x.id === beforeId) : list.length;
  if (idx < 0) idx = list.length;
  const prev = list[idx - 1];
  const next = list[idx];
  if (!prev && !next) return;
  if (!prev) it.order = next.order - 1;
  else if (!next) it.order = prev.order + 1;
  else it.order = (prev.order + next.order) / 2;
}

function removeItem(id) { data.items = data.items.filter(x => x.id !== id); }

async function deleteFlow(id, date) {
  const it = findItem(id);
  if (!it) return false;
  let r;
  if (it.repeat !== 'none') {
    r = await askChoice(`Удалить повторяющуюся запись «${it.title}»?`, [
      { v: null, label: 'Отмена', cls: 'ghost' },
      { v: 'one', label: 'Только ' + humanDate(date), cls: 'ghost' },
      { v: 'future', label: 'Этот и следующие', cls: 'ghost' },
      { v: 'all', label: 'Всю серию', cls: 'danger' }
    ]);
    if (!r) return false;
    if (r === 'one') it.skipDates.push(date);
    else if (r === 'future') { if (date <= it.date) removeItem(id); else it.until = addDays(date, -1); }
    else removeItem(id);
  } else {
    r = await askChoice(`Удалить «${it.title}»?`, [
      { v: null, label: 'Отмена', cls: 'ghost' },
      { v: 'yes', label: 'Удалить', cls: 'danger' }
    ]);
    if (!r) return false;
    removeItem(id);
  }
  save();
  render();
  return true;
}

/* ---------- Диалог «выбор из вариантов» ---------- */
function askChoice(text, buttons) {
  return new Promise(resolve => {
    const dlg = $('#choiceDialog');
    $('#choiceText').textContent = text;
    const box = $('#choiceButtons');
    box.innerHTML = '';
    let result = null;
    buttons.forEach(b => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (b.cls || '');
      btn.textContent = b.label;
      btn.addEventListener('click', () => { result = b.v; dlg.close(); });
      box.appendChild(btn);
    });
    dlg.onclose = () => resolve(result);
    dlg.showModal();
  });
}

/* ---------- Редактор ---------- */
let edit = null;

function fillCategorySelect(sel, value) {
  sel.innerHTML = '<option value="">Без категории</option>' +
    data.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  sel.value = value && catById(value) ? value : '';
}

function openEditor(id, date) {
  const it = id ? findItem(id) : null;
  if (id && !it) return;
  const f = $('#editForm');
  edit = { id, date, checklist: it ? clone(it.checklist) : [] };
  $('#editTitle').textContent = it ? 'Редактирование' : 'Новая запись';
  f.elements.etype.value = it ? it.type : 'task';
  $('#fTitle').value = it ? it.title : '';
  $('#fDate').value = it ? it.date : date;
  $('#fTime').value = it ? it.time : '';
  $('#fEnd').value = it ? it.endTime : '';
  $('#fPri').value = it ? it.priority : 'mid';
  fillCategorySelect($('#fCat'), it ? it.categoryId : (ui.cat && ui.cat !== '__none' ? ui.cat : ''));
  $('#fRepeat').value = it ? it.repeat : 'none';
  $('#fRemind').value = it ? it.remind : 'none';
  $('#fNotes').value = it ? it.notes : '';
  $('#clInput').value = '';
  $('#formError').textContent = '';
  $('#deleteBtn').hidden = !it;
  renderChecklist();
  updateEditorUI();
  $('#editor').showModal();
  if (!it) setTimeout(() => $('#fTitle').focus(), 30);
}

function updateEditorUI() {
  const f = $('#editForm');
  const isEvent = f.elements.etype.value === 'event';
  const repeating = $('#fRepeat').value !== 'none';
  $('#endRow').hidden = !isEvent;
  $('#dateLabel').textContent = repeating ? 'Начало повторов' : 'Дата';
  $('#repeatHint').hidden = !(repeating && edit && edit.id);
}

function renderChecklist() {
  $('#clList').innerHTML = edit.checklist.map((c, i) =>
    `<li><label><input type="checkbox" data-cl="${i}" ${c.done ? 'checked' : ''}><span>${esc(c.text)}</span></label>` +
    `<button type="button" class="btn-icon sm" data-cl-del="${i}" aria-label="Убрать подпункт">✕</button></li>`
  ).join('');
}

function addChecklistItem() {
  const inp = $('#clInput');
  const text = inp.value.trim();
  if (!text) return;
  edit.checklist.push({ id: uid(), text, done: false });
  inp.value = '';
  renderChecklist();
  inp.focus();
}

async function saveEditor(e) {
  e.preventDefault();
  const f = $('#editForm');
  const err = $('#formError');
  if ($('#clInput').value.trim()) addChecklistItem();
  const v = {
    type: f.elements.etype.value,
    title: $('#fTitle').value.trim(),
    date: $('#fDate').value,
    time: $('#fTime').value,
    endTime: f.elements.etype.value === 'event' ? $('#fEnd').value : '',
    priority: $('#fPri').value,
    categoryId: $('#fCat').value || null,
    repeat: $('#fRepeat').value,
    remind: $('#fRemind').value,
    notes: $('#fNotes').value.trim(),
    checklist: edit.checklist
  };
  if (!v.title) { err.textContent = 'Напишите название.'; $('#fTitle').focus(); return; }
  if (!v.date) { err.textContent = 'Укажите дату.'; $('#fDate').focus(); return; }
  if (v.remind !== 'none' && !v.time) { err.textContent = 'Чтобы напомнить, укажите время.'; $('#fTime').focus(); return; }
  if (v.endTime && !v.time) { err.textContent = 'Укажите время начала.'; $('#fTime').focus(); return; }
  if (v.endTime && v.time && v.endTime < v.time) { err.textContent = 'Время окончания раньше начала.'; $('#fEnd').focus(); return; }

  // Мягкое предупреждение о пересечении событий (ТЗ, п. 13)
  const conflicts = findConflicts(v, edit.id);
  if (conflicts.length) {
    const c = conflicts[0];
    const range = c.time + (c.endTime ? '–' + c.endTime : '');
    const more = conflicts.length > 1 ? ` и ещё ${conflicts.length - 1}` : '';
    const r = await askChoice(`Пересекается с «${c.title}» (${range})${more}. Всё равно сохранить?`, [
      { v: null, label: 'Изменить', cls: 'ghost' },
      { v: 'yes', label: 'Сохранить', cls: 'primary' }
    ]);
    if (!r) { $('#fTime').focus(); return; }
  }

  if (edit.id) {
    const it = findItem(edit.id);
    if (!it) { $('#editor').close(); return; }
    if (it.repeat === 'none' && v.repeat !== 'none') { it.doneDates = it.done ? [v.date] : []; it.skipDates = []; it.until = null; }
    if (it.repeat !== 'none' && v.repeat === 'none') { it.done = it.doneDates.includes(edit.date); }
    Object.assign(it, v);
    if (it.type === 'event') { it.done = false; it.doneDates = []; }   // у событий нет отметки «выполнено»
    if (v.repeat === 'none') selectDateQuiet(v.date);
  } else {
    data.items.push(normalizeItem(Object.assign({ id: uid(), order: Date.now() }, v)));
    selectDateQuiet(v.date);
  }
  save();
  $('#editor').close();
  render();
}

/* Пересечение по времени: проверяется только событие со временем и только в день,
   указанный в редакторе (для серии — день начала повторов). */
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
function overlaps(a, b) {
  const as = toMin(a.time), bs = toMin(b.time);
  if (as === bs) return true;
  const ae = a.endTime ? Math.max(toMin(a.endTime), as) : as;
  const be = b.endTime ? Math.max(toMin(b.endTime), bs) : bs;
  return as < be && bs < ae;
}
function findConflicts(v, selfId) {
  if (v.type !== 'event' || !v.time) return [];
  return itemsOn(v.date, false).filter(o => o.id !== selfId && o.type === 'event' && o.time && overlaps(v, o));
}

function selectDateQuiet(k) {
  if (ui.q) return;
  ui.selected = k;
  const d = dateOf(k);
  ui.y = d.getFullYear();
  ui.m = d.getMonth();
}

/* ---------- Категории ---------- */
function renderCats() {
  $('#catList').innerHTML = data.categories.map(c => {
    const n = data.items.filter(it => it.categoryId === c.id).length;
    return `<li data-cat="${c.id}"><input type="color" value="${c.color}" data-cat-color aria-label="Цвет категории">` +
      `<input type="text" value="${esc(c.name)}" data-cat-name maxlength="40" aria-label="Название категории">` +
      `<span class="cat-count">${n ? 'записей: ' + n : ''}</span>` +
      '<button type="button" class="btn-icon sm" data-cat-del aria-label="Удалить категорию">✕</button></li>';
  }).join('');
}

/* ---------- Резервная копия ---------- */
function exportBackup() {
  data.lastBackup = new Date().toISOString();
  data.backupSnoozeUntil = null;
  const payload = { app: 'planner', version: 1, exportedAt: data.lastBackup, data };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `planner-backup-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  save();
  renderBanner();
  toast('Копия сохранена в папку загрузок');
}

async function importBackup(file) {
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch (e) { parsed = null; }
  const d = parsed && parsed.data ? parsed.data : parsed;
  if (!d || !Array.isArray(d.items) || !Array.isArray(d.categories)) {
    toast('Это не резервная копия планировщика', { warn: true });
    return;
  }
  const r = await askChoice(
    `В копии записей: ${d.items.length}. Сейчас в планировщике: ${data.items.length}. Текущие данные будут заменены данными из файла.`,
    [{ v: null, label: 'Отмена', cls: 'ghost' }, { v: 'yes', label: 'Заменить', cls: 'danger' }]
  );
  if (!r) return;
  data = d;
  data.items = data.items.map(normalizeItem);
  if (!data.lastBackup) data.lastBackup = new Date().toISOString();
  save();
  render();
  toast('Данные загружены из копии');
}

/* ---------- Напоминания ---------- */
let notified = {};
try { notified = JSON.parse(localStorage.getItem(LS_NOTIFIED)) || {}; } catch (e) { notified = {}; }

function checkReminders() {
  const now = Date.now();
  const t = todayKey();
  for (const k of [t, addDays(t, 1)]) {
    for (const it of itemsOn(k, false)) {
      const before = REMIND_MIN[it.remind];
      if (!it.time || before == null || isDone(it, k)) continue;
      const [hh, mm] = it.time.split(':').map(Number);
      const d = dateOf(k);
      d.setHours(hh, mm, 0, 0);
      const target = d.getTime() - before * 60000;
      const nk = [it.id, k, it.time, it.remind].join('|');
      if (now >= target && now - target < 15 * 60000 && !notified[nk]) {
        notified[nk] = now;
        fireReminder(it, before);
      }
    }
  }
  const cutoff = now - 3 * 864e5;
  for (const key in notified) if (notified[key] < cutoff) delete notified[key];
  try { localStorage.setItem(LS_NOTIFIED, JSON.stringify(notified)); } catch (e) { /* не критично */ }

  if (todayKey() !== lastToday) { lastToday = todayKey(); render(); }
}

/* Звук напоминания (ТЗ, п. 28): браузер разрешает звук только после действия
   пользователя, поэтому звук включается при первом клике, касании или нажатии клавиши. */
let audioCtx = null;
function unlockAudio() {
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch (e) { audioCtx = null; }
}
document.addEventListener('pointerdown', unlockAudio, true);
document.addEventListener('keydown', unlockAudio, true);

function playChime() {
  const ctx = audioCtx;
  if (!ctx || ctx.state !== 'running') return false;
  try {
    const t0 = ctx.currentTime;
    // два коротких мягких тона
    [[880, 0], [1175, 0.18]].forEach(([freq, delay]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0 + delay);
      gain.gain.setValueAtTime(0.0001, t0 + delay);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0 + delay);
      osc.stop(t0 + delay + 0.4);
    });
    return true;
  } catch (e) { return false; }
}

function fireReminder(it, before) {
  const when = before === 0 ? 'Сейчас' : before === 60 ? 'Через час' : `Через ${before} минут`;
  const text = `${when}, в ${it.time}: ${it.title}`;
  toast('🔔 ' + text, { sticky: true });
  playChime();
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification('Планировщик', { body: text, tag: it.id }); } catch (e) { /* уведомление на странице уже показано */ }
  }
}

function updateNotifyItem() {
  const el = $('#notifyItem');
  if (!('Notification' in window)) { el.textContent = 'Уведомления не поддерживаются'; return; }
  el.textContent = Notification.permission === 'granted' ? 'Уведомления включены ✓' : 'Включить уведомления';
}

function enableNotifications() {
  if (!('Notification' in window)) {
    toast('Этот браузер не умеет показывать уведомления. Напоминания будут появляться на самой странице.');
    return;
  }
  if (Notification.permission === 'granted') {
    toast('Уведомления уже включены. Отключить их можно в настройках браузера.');
    return;
  }
  Notification.requestPermission().then(p => {
    updateNotifyItem();
    toast(p === 'granted'
      ? 'Уведомления включены'
      : 'Браузер не разрешил уведомления. Напоминания будут появляться на самой странице.');
  });
}

/* ---------- Всплывающие сообщения ---------- */
function toast(text, opts = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (opts.warn ? ' warn' : '');
  const span = document.createElement('span');
  span.textContent = text;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Закрыть');
  btn.textContent = '✕';
  btn.addEventListener('click', () => el.remove());
  el.append(span, btn);
  $('#toasts').appendChild(el);
  if (!opts.sticky) setTimeout(() => el.remove(), 3800);
}

/* ---------- Перетаскивание (мышь и палец) ---------- */
let drag = null;
let justDragged = false;

document.addEventListener('pointerdown', e => {
  const h = e.target.closest('[data-drag]');
  if (!h || e.button !== 0) return;
  // Плашки в календаре тянем только мышкой; на телефоне — за значок ⋮⋮
  if (h.dataset.drag === 'chip' && e.pointerType !== 'mouse') return;
  const src = h.closest('[data-id]');
  if (!src) return;
  const titleEl = src.querySelector('.title');
  drag = {
    id: src.dataset.id, from: src.dataset.date, x: e.clientX, y: e.clientY,
    started: false, src, label: (titleEl || src).textContent.trim(), target: null
  };
  if (h.dataset.drag === 'grip') e.preventDefault();
});

document.addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.started) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    startDrag();
  }
  e.preventDefault();
  drag.ghost.style.left = (e.clientX + 14) + 'px';
  drag.ghost.style.top = (e.clientY + 10) + 'px';
  updateDropTarget(e.clientX, e.clientY);
  if (e.clientY < 50) window.scrollBy(0, -14);
  else if (e.clientY > window.innerHeight - 50) window.scrollBy(0, 14);
}, { passive: false });

document.addEventListener('pointerup', () => {
  if (!drag) return;
  if (drag.started) {
    finishDrag();
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 80);
  }
  cleanupDrag();
});
document.addEventListener('pointercancel', () => { if (drag) cleanupDrag(); });

function startDrag() {
  drag.started = true;
  const g = document.createElement('div');
  g.className = 'drag-ghost';
  g.textContent = drag.label;
  document.body.appendChild(g);
  drag.ghost = g;
  document.body.classList.add('is-dragging');
  drag.src.classList.add('drag-src');
}

function clearDropMarks() {
  document.querySelectorAll('.drop-cell').forEach(c => c.classList.remove('drop-cell'));
  document.querySelectorAll('.drop-line').forEach(l => l.remove());
}

function updateDropTarget(x, y) {
  clearDropMarks();
  drag.target = null;
  const el = document.elementFromPoint(x, y);
  if (!el) return;
  const cell = el.closest('.cell');
  if (cell) {
    cell.classList.add('drop-cell');
    drag.target = { type: 'cell', date: cell.dataset.date };
    return;
  }
  const list = el.closest('#dayList');
  if (!list) return;
  const date = list.dataset.date;
  const it = findItem(drag.id);
  if (!it) return;
  if (!isReorderable(it, drag.from)) {
    // Запись со временем, на весь день или выполненную — только перенос на другой день
    if (date !== drag.from) {
      list.classList.add('drop-cell');
      drag.target = { type: 'cell', date };
    }
    return;
  }
  // Линия вставки — только среди невыполненных записей без времени
  const all = [...list.querySelectorAll('li.item')].filter(li => li !== drag.src);
  const zone = all.filter(li => li.dataset.group === '2');
  const before = zone.find(li => { const r = li.getBoundingClientRect(); return y < r.top + r.height / 2; });
  const line = document.createElement('li');
  line.className = 'drop-line';
  let anchor = before;
  if (!anchor) {
    // после последней записи без времени: перед первой выполненной или в конец
    anchor = all.find(li => li.dataset.group === '3') || null;
  }
  if (anchor) list.insertBefore(line, anchor); else list.appendChild(line);
  drag.target = { type: 'list', date, beforeId: before ? before.dataset.id : null };
}

function finishDrag() {
  const t = drag.target;
  if (!t) return;
  if (t.type === 'cell') {
    if (t.date === drag.from) return;
    moveOccurrence(drag.id, drag.from, t.date);
    toast('Перенесено на ' + humanDate(t.date));
  } else {
    let it = findItem(drag.id);
    if (!it) return;
    if (drag.from !== t.date) {
      it = moveOccurrence(drag.id, drag.from, t.date);
      toast('Перенесено на ' + humanDate(t.date));
    }
    reorder(it, t.date, t.beforeId);
  }
  save();
  render();
}

function cleanupDrag() {
  clearDropMarks();
  if (drag.ghost) drag.ghost.remove();
  if (drag.src) drag.src.classList.remove('drag-src');
  document.body.classList.remove('is-dragging');
  drag = null;
}

/* ---------- Обработчики событий ---------- */
document.addEventListener('click', e => {
  if (justDragged) { e.preventDefault(); e.stopPropagation(); }
}, true);

$('#grid').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  const cell = e.target.closest('.cell');
  if (!cell) return;
  selectDate(cell.dataset.date, !chip);
  if (chip) openEditor(chip.dataset.id, chip.dataset.date);
});
$('#grid').addEventListener('keydown', e => {
  const cell = e.target.closest('.cell');
  if (cell && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectDate(cell.dataset.date, true); }
});

$('#side').addEventListener('click', e => {
  const a = e.target.closest('[data-action]');
  if (!a) return;
  const li = a.closest('[data-id]');
  const id = li && li.dataset.id;
  const date = li && li.dataset.date;
  switch (a.dataset.action) {
    case 'add': openEditor(null, ui.selected); break;
    case 'edit': openEditor(id, date); break;
    case 'to-today': moveOccurrence(id, date, todayKey()); save(); render(); toast('Перенесено на сегодня'); break;
    case 'mark-done': { const it = findItem(id); if (it) { setDone(it, date, true); save(); render(); } break; }
    case 'delete': deleteFlow(id, date); break;
    case 'clear-search': ui.q = ''; $('#search').value = ''; renderSide(); break;
  }
});
$('#side').addEventListener('submit', e => {
  if (e.target.id !== 'quickAdd') return;
  e.preventDefault();
  quickAdd($('#quickInput').value);
});
$('#side').addEventListener('change', e => {
  if (!e.target.matches('[data-action="toggle"]')) return;
  const li = e.target.closest('[data-id]');
  const it = findItem(li.dataset.id);
  if (!it) return;
  setDone(it, li.dataset.date, e.target.checked);
  save();
  render();
});

$('#prevMonth').addEventListener('click', () => { ui.m--; if (ui.m < 0) { ui.m = 11; ui.y--; } renderGrid(); });
$('#nextMonth').addEventListener('click', () => { ui.m++; if (ui.m > 11) { ui.m = 0; ui.y++; } renderGrid(); });
$('#todayBtn').addEventListener('click', () => selectDate(todayKey(), false));

$('#search').addEventListener('input', e => { ui.q = e.target.value; renderSide(); });
$('#filterCat').addEventListener('change', e => { ui.cat = e.target.value; render(); });
$('#filterPri').addEventListener('change', e => { ui.pri = e.target.value; render(); });
$('#filterStatus').addEventListener('change', e => { ui.status = e.target.value; render(); });
$('#filterReset').addEventListener('click', () => {
  ui.cat = ui.pri = ui.status = '';
  $('#filterPri').value = '';
  $('#filterStatus').value = '';
  render();
});

// Меню
const menu = $('#menu');
$('#menuBtn').addEventListener('click', e => {
  e.stopPropagation();
  menu.hidden = !menu.hidden;
  $('#menuBtn').setAttribute('aria-expanded', String(!menu.hidden));
  if (!menu.hidden) updateNotifyItem();
});
document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('.menu-wrap')) menu.hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.hidden = true; });
menu.addEventListener('click', e => {
  const b = e.target.closest('[data-menu]');
  if (!b) return;
  menu.hidden = true;
  switch (b.dataset.menu) {
    case 'cats': renderCats(); $('#catDialog').showModal(); break;
    case 'notify': enableNotifications(); break;
    case 'export': exportBackup(); break;
    case 'import': $('#importFile').click(); break;
    case 'help': $('#helpDialog').showModal(); break;
  }
});
$('#importFile').addEventListener('change', e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) importBackup(file);
});

// Баннер резервной копии
$('#backupNow').addEventListener('click', exportBackup);
$('#backupLater').addEventListener('click', () => {
  data.backupSnoozeUntil = new Date(Date.now() + 864e5).toISOString();
  save();
  renderBanner();
});

// Закрытие диалогов
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

// Редактор
$('#editForm').addEventListener('submit', saveEditor);
$('#editForm').addEventListener('change', e => {
  if (e.target.name === 'etype' || e.target.id === 'fRepeat') updateEditorUI();
});
$('#clAdd').addEventListener('click', addChecklistItem);
$('#clInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addChecklistItem(); } });
$('#clList').addEventListener('change', e => {
  const i = e.target.dataset.cl;
  if (i != null) edit.checklist[i].done = e.target.checked;
});
$('#clList').addEventListener('click', e => {
  const b = e.target.closest('[data-cl-del]');
  if (!b) return;
  edit.checklist.splice(Number(b.dataset.clDel), 1);
  renderChecklist();
});
$('#deleteBtn').addEventListener('click', async () => {
  if (await deleteFlow(edit.id, edit.date)) $('#editor').close();
});

// Категории
$('#catList').addEventListener('input', e => {
  const li = e.target.closest('[data-cat]');
  const c = li && catById(li.dataset.cat);
  if (!c) return;
  if (e.target.matches('[data-cat-color]')) c.color = e.target.value;
  if (e.target.matches('[data-cat-name]')) c.name = e.target.value;
  save();
  render();
});
$('#catList').addEventListener('change', e => {
  if (!e.target.matches('[data-cat-name]')) return;
  const c = catById(e.target.closest('[data-cat]').dataset.cat);
  if (c && !c.name.trim()) { c.name = 'Без названия'; e.target.value = c.name; save(); render(); }
});
$('#catList').addEventListener('click', async e => {
  if (!e.target.closest('[data-cat-del]')) return;
  const c = catById(e.target.closest('[data-cat]').dataset.cat);
  if (!c) return;
  const n = data.items.filter(it => it.categoryId === c.id).length;
  const r = await askChoice(
    `Удалить категорию «${c.name}»?` + (n ? ` Записи (${n}) останутся, но без категории.` : ''),
    [{ v: null, label: 'Отмена', cls: 'ghost' }, { v: 'yes', label: 'Удалить', cls: 'danger' }]
  );
  if (!r) return;
  data.items.forEach(it => { if (it.categoryId === c.id) it.categoryId = null; });
  data.categories = data.categories.filter(x => x.id !== c.id);
  save();
  renderCats();
  render();
});
$('#catAdd').addEventListener('click', () => {
  const color = PALETTE[data.categories.length % PALETTE.length];
  data.categories.push({ id: 'c-' + uid(), name: 'Новая категория', color });
  save();
  renderCats();
  render();
  const inputs = document.querySelectorAll('#catList [data-cat-name]');
  const last = inputs[inputs.length - 1];
  if (last) { last.focus(); last.select(); }
});

/* ---------- Запуск ---------- */
load();
render();
checkReminders();
setInterval(checkReminders, 30000);
