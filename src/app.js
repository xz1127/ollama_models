// ============ Config ============
const DB_NAME = 'ollamaModelsDB';
const DB_VER = 2;
let sizeMode = localStorage.getItem('ollamaSizeMode') || 'dynamic';
let contextMode = localStorage.getItem('ollamaContextMode') || 'KB';
let capFilterLogic = localStorage.getItem('ollamaCapFilterLogic') || 'and';
let refreshExtendMode = localStorage.getItem('ollamaRefreshExtendMode') === 'true' || false;
let sortState = {};
let vendorSortState = {};
let extendRunning = false;
let extendPaused = false;
let extendCancelled = false;
let extendModels = [];
let chartInstances = {};

const MODEL_TABLE_COLUMNS = [
  { key: 'vendorName', label: '供应商' },
  { key: 'source', label: '来源' },
  { key: 'model', label: '标识' },
  { key: 'series', label: '系列' },
  { key: 'family', label: '家族' },
  { key: 'name', label: '简称' },
  { key: 'tag', label: '标签' },
  { key: 'parameterSize', label: '参数' },
  { key: 'size', label: '大小' },
  { key: 'quantizationLevel', label: '量化' },
  { key: 'digest', label: '签名' },
  { key: 'modifiedAt', label: '修改时间' },
  { key: 'contextLength', label: '上下文' },
  { key: 'capabilities', label: '能力' }
];

function getHiddenColumns() {
  const stored = localStorage.getItem('ollamaHiddenColumns');
  return stored ? JSON.parse(stored) : [];
}

function setHiddenColumns(hidden) {
  localStorage.setItem('ollamaHiddenColumns', JSON.stringify(hidden));
}

// ============ IndexedDB ============
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('vendors')) {
        const vs = db.createObjectStore('vendors', { keyPath: 'id', autoIncrement: true });
        vs.createIndex('name', 'name', { unique: false });
      }
      if (!db.objectStoreNames.contains('models')) {
        const ms = db.createObjectStore('models', { keyPath: 'id', autoIncrement: true });
        ms.createIndex('vendorId', 'vendorId', { unique: false });
        ms.createIndex('digest', 'digest', { unique: false });
        ms.createIndex('vendorId_digest', ['vendorId', 'digest'], { unique: false });
      }
      if (!db.objectStoreNames.contains('modelExtras')) {
        const es = db.createObjectStore('modelExtras', { keyPath: 'digest' });
        es.createIndex('model', 'model', { unique: false });
      }
    };
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = e => reject(e.target.error);
  });
}

let dbPromise = openDB();

function dbTx(store, mode = 'readonly') {
  return dbPromise.then(db => {
    const tx = db.transaction(store, mode);
    return { store: tx.objectStore(store), tx };
  });
}

// ============ Utils ============
function normalizeUrl(input) {
  let s = input.trim();
  if (!s) return '';
  const endsWithSlash = s.endsWith('/');
  const hasProtocol = /^https?:\/\//i.test(s);
  if (!hasProtocol) {
    s = 'http://' + s;
  }
  try {
    const u = new URL(s);
    const strippedInput = input.trim().replace(/\/$/, '');
    const hasExplicitPort = /:\d+$/.test(strippedInput);
    if (!hasProtocol && !hasExplicitPort && !endsWithSlash) {
      u.port = '11434';
    }
    let path = u.pathname;
    if (path === '/' || path === '') path = '';
    let result = u.protocol + '//' + u.host;
    if (path) result += path;
    return result;
  } catch { return s; }
}

function joinUrl(base, path) {
  return base.replace(/\/$/, '') + '/' + path.replace(/^\//, '');
}

function fmtDate(d) {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return dt.getFullYear() + '-' + pad(dt.getMonth()+1) + '-' + pad(dt.getDate()) + ' ' + pad(dt.getHours()) + ':' + pad(dt.getMinutes()) + ':' + pad(dt.getSeconds());
}

function fmtDateShort(d) {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return dt.getFullYear() + '-' + pad(dt.getMonth()+1) + '-' + pad(dt.getDate());
}

function fmtSize(bytes) {
  if (bytes == null) return '';
  const b = Number(bytes);
  if (sizeMode === 'B') return Math.round(b) + ' B';
  if (sizeMode === 'MB') return Math.round(b / 1000000) + ' MB';
  const gb = b / 1000000000;
  if (gb >= 1) {
    return Number.isInteger(gb) ? gb + ' GB' : gb.toFixed(1) + ' GB';
  }
  return Math.round(b / 1000000) + ' MB';
}

function fmtContext(val) {
  if (!val) return '-';
  const n = Number(val);
  if (contextMode === 'B') return n + ' B';
  return Math.round(n / 1024) + ' KB';
}

function getSeries(name) {
  if (!name) return '';
  const model = name.split(':')[0];
  const cleanName = model.includes('/') ? model.split('/').slice(1).join('/') : model;
  return cleanName.split(/[-_]/)[0];
}

function getTag(name) {
  if (!name) return '';
  return name.includes(':') ? name.split(':').slice(1).join(':') : '';
}

function getSource(name) {
  if (!name) return 'library';
  return name.includes('/') ? name.split('/')[0] : 'library';
}

function parseParamSize(s) {
  if (!s) return 0;
  return parseFloat(String(s).replace(/[^0-9.]/g, '')) || 0;
}

function digestShort(d) {
  return d ? d.slice(0, 12) : '';
}

function familyDisplay(f) {
  return f || '-';
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function showToast(msg, type, duration) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'show' + (type ? ' ' + type : '');
  let timer = setTimeout(() => { el.className = ''; }, duration || 3000);
  el.onmouseenter = () => { clearTimeout(timer); };
  el.onmouseleave = () => { timer = setTimeout(() => { el.className = ''; }, duration || 3000); };
  el.oncontextmenu = (e) => { e.preventDefault(); clearTimeout(timer); el.className = ''; };
}

let paramMode = 'single';
let paramSingleVal = 0;
let paramDualMin = 0;
let paramDualMax = 30;
function toggleParamMode() {
  const minEl = document.getElementById('filter-param-min');
  const maxEl = document.getElementById('filter-param-max');
  const fillEl = document.getElementById('param-fill');
  if (paramMode === 'dual') {
    paramDualMin = parseInt(minEl.value);
    paramDualMax = parseInt(maxEl.value);
    paramMode = 'single';
    minEl.style.display = 'none';
    fillEl.style.display = 'none';
    minEl.value = paramSingleVal;
    maxEl.value = paramSingleVal;
    updateDualRange();
    renderModels();
  } else {
    paramSingleVal = parseInt(maxEl.value);
    paramMode = 'dual';
    minEl.style.display = '';
    fillEl.style.display = '';
    minEl.value = paramDualMin;
    maxEl.value = paramDualMax;
    updateDualRange();
    renderModels();
  }
}

// ============ Date Range Picker (Element UI Style) ============
let datePickerCurrentDate = new Date();
let dateRangeStart = null;

function toggleDatePicker() {
  const popup = document.getElementById('date-picker-popup');
  if (!popup.classList.contains('show')) {
    renderDaysGrid();
    popup.classList.add('show');
    dateRangeStart = null;
  } else {
    popup.classList.remove('show');
  }
}

function datePickerPrevYear() {
  datePickerCurrentDate.setFullYear(datePickerCurrentDate.getFullYear() - 1);
  renderDaysGrid();
}

function datePickerPrevMonth() {
  datePickerCurrentDate.setMonth(datePickerCurrentDate.getMonth() - 1);
  renderDaysGrid();
}

function datePickerNextMonth() {
  datePickerCurrentDate.setMonth(datePickerCurrentDate.getMonth() + 1);
  renderDaysGrid();
}

function datePickerNextYear() {
  datePickerCurrentDate.setFullYear(datePickerCurrentDate.getFullYear() + 1);
  renderDaysGrid();
}

function renderDaysGrid() {
  const year = datePickerCurrentDate.getFullYear();
  const month = datePickerCurrentDate.getMonth();
  
  document.getElementById('picker-title').textContent = `${year}年${month + 1}月`;
  
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDay = firstDay.getDay();
  const totalDays = lastDay.getDate();
  
  const prevMonthLastDay = new Date(year, month, 0).getDate();
  const nextMonthFirstDay = new Date(year, month + 1, 1);
  
  const from = document.getElementById('filter-date-from').value;
  const to = document.getElementById('filter-date-to').value;
  
  let html = '';
  
  for (let i = startDay - 1; i >= 0; i--) {
    const d = prevMonthLastDay - i;
    const prevMonth = month === 0 ? 11 : month - 1;
    const prevYear = month === 0 ? year - 1 : year;
    const dateStr = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    html += `<span class="day other-month" onclick="selectDatePickerDay('${dateStr}')">${d}</span>`;
  }
  
  for (let i = 1; i <= totalDays; i++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
    
    let className = 'day';
    if (from && to) {
      if (dateStr === from && dateStr === to) {
        className += ' selected start-date end-date';
      } else if (dateStr === from) {
        className += ' selected start-date';
      } else if (dateStr === to) {
        className += ' selected end-date';
      } else if (dateStr > from && dateStr < to) {
        className += ' range';
      }
    } else if (from && !to) {
      if (dateStr === from) {
        className += ' selected start-date';
      }
    }
    
    html += `<span class="${className}" onclick="selectDatePickerDay('${dateStr}')">${i}</span>`;
  }
  
  const remainingCells = 7 - ((startDay + totalDays) % 7);
  if (remainingCells < 7) {
    for (let i = 1; i <= remainingCells; i++) {
      const nextMonth = month === 11 ? 0 : month + 1;
      const nextYear = month === 11 ? year + 1 : year;
      const dateStr = `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      html += `<span class="day other-month" onclick="selectDatePickerDay('${dateStr}')">${i}</span>`;
    }
  }
  
  document.getElementById('days-grid').innerHTML = html;
}

function selectDatePickerDay(dateStr) {
  if (!dateRangeStart) {
    dateRangeStart = dateStr;
    document.getElementById('filter-date-from').value = dateStr;
  } else {
    const from = dateRangeStart;
    const to = dateStr;
    
    if (from > to) {
      document.getElementById('filter-date-from').value = to;
      document.getElementById('filter-date-to').value = from;
    } else {
      document.getElementById('filter-date-from').value = from;
      document.getElementById('filter-date-to').value = to;
    }
    
    updateDateRangeInput();
    renderModels();
    dateRangeStart = null;
  }
  
  renderDaysGrid();
}

function closeDatePicker() {
  document.getElementById('date-picker-popup').classList.remove('show');
}

function clearDateRange() {
  document.getElementById('filter-date-from').value = '';
  document.getElementById('filter-date-to').value = '';
  document.getElementById('date-range-input').value = '';
  dateRangeStart = null;
  renderDaysGrid();
  renderModels();
}

function quickSelectDate(type) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const date = now.getDate();
  let from, to;
  
  switch(type) {
    case 'thisMonth':
      from = new Date(year, month, 1);
      to = new Date(year, month + 1, 0);
      break;
    case 'lastMonth':
      from = new Date(year, month - 1, 1);
      to = new Date(year, month, 0);
      break;
    case 'thisYear':
      from = new Date(year, 0, 1);
      to = new Date(year, 11, 31);
      break;
    case 'lastYear':
      from = new Date(year - 1, 0, 1);
      to = new Date(year - 1, 11, 31);
      break;
  }
  
  const pad = n => String(n).padStart(2, '0');
  document.getElementById('filter-date-from').value = `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`;
  document.getElementById('filter-date-to').value = `${to.getFullYear()}-${pad(to.getMonth() + 1)}-${pad(to.getDate())}`;
  updateDateRangeInput();
  closeDatePicker();
  renderModels();
}

function updateDateRangeInput() {
  const from = document.getElementById('filter-date-from').value;
  const to = document.getElementById('filter-date-to').value;
  const input = document.getElementById('date-range-input');
  
  if (from && to) {
    input.value = `${from} 至 ${to}`;
  } else if (from) {
    input.value = `${from} 至`;
  } else {
    input.value = '';
  }
}

document.getElementById('date-range-input').addEventListener('click', toggleDatePicker);

document.addEventListener('click', (e) => {
  const picker = document.getElementById('el-date-range-picker');
  if (picker && !picker.contains(e.target) && !dateRangeStart) {
    closeDatePicker();
  }
});

// ============ Dual Range Slider ============
function initDualRange() {
  const minEl = document.getElementById('filter-param-min');
  const maxEl = document.getElementById('filter-param-max');
  const fillEl = document.getElementById('param-fill');
  const labelEl = document.getElementById('param-range-label');
  if (!minEl || !maxEl) return;
  const MAX = parseInt(minEl.max) || 50;

  window.updateDualRange = function() {
    const v1 = parseInt(minEl.value), v2 = parseInt(maxEl.value);
    const w = minEl.offsetWidth || 200;
    if (paramMode === 'single') {
      fillEl.style.left = '0'; fillEl.style.width = '0';
      labelEl.value = v2 + 'B';
      return;
    }
    const pct1 = (v1 / MAX) * (w - 16) / w * 100 + (8 / w) * 100;
    const pct2 = (v2 / MAX) * (w - 16) / w * 100 + (8 / w) * 100;
    fillEl.style.left = pct1 + '%';
    fillEl.style.width = (pct2 - pct1) + '%';
    labelEl.value = v1 + '~' + v2 + 'B';
  };

  minEl.addEventListener('input', () => {
    if (parseInt(minEl.value) > parseInt(maxEl.value)) minEl.value = maxEl.value;
    paramDualMin = parseInt(minEl.value);
    updateDualRange();
    renderModels();
  });
  maxEl.addEventListener('input', () => {
    if (parseInt(maxEl.value) < parseInt(minEl.value)) { if (paramMode !== 'single') minEl.value = maxEl.value; }
    if (paramMode === 'single') {
      minEl.value = maxEl.value;
      paramSingleVal = parseInt(maxEl.value);
    } else {
      paramDualMax = parseInt(maxEl.value);
    }
    updateDualRange();
    renderModels();
  });

  labelEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); labelEl.blur(); return; }
    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab') return;
    if (!/[\d~B]/.test(e.key)) e.preventDefault();
  });
  labelEl.addEventListener('blur', () => {
    const m = labelEl.value.match(/^(\d+)~(\d+)/);
    if (m) {
      let v1 = Math.min(MAX, Math.max(0, parseInt(m[1])));
      let v2 = Math.min(MAX, Math.max(0, parseInt(m[2])));
      if (v1 > v2) { [v1, v2] = [v2, v1]; }
      minEl.value = v1;
      maxEl.value = v2;
    } else if (paramMode === 'single') {
      const sv = parseInt(labelEl.value) || 0;
      maxEl.value = Math.min(MAX, Math.max(0, sv));
      minEl.value = maxEl.value;
    }
    updateDualRange();
    renderModels();
  });

  updateDualRange();
  if (paramMode === 'single') {
    minEl.style.display = 'none';
    fillEl.style.display = 'none';
    maxEl.value = 0;
    minEl.value = 0;
    updateDualRange();
  }
}

let sizeSliderMode = 'dual';
let sizeSingleVal = 0;
let sizeDualMin = 0;
let sizeDualMax = 30;
function toggleSizeMode() {
  const minEl = document.getElementById('filter-size-min');
  const maxEl = document.getElementById('filter-size-max');
  const fillEl = document.getElementById('size-fill');
  if (sizeSliderMode === 'dual') {
    sizeDualMin = parseInt(minEl.value);
    sizeDualMax = parseInt(maxEl.value);
    sizeSliderMode = 'single';
    minEl.style.display = 'none';
    fillEl.style.display = 'none';
    minEl.value = sizeSingleVal;
    maxEl.value = sizeSingleVal;
    updateSizeRange();
    renderModels();
  } else {
    sizeSingleVal = parseInt(maxEl.value);
    sizeSliderMode = 'dual';
    minEl.style.display = '';
    fillEl.style.display = '';
    minEl.value = sizeDualMin;
    maxEl.value = sizeDualMax;
    updateSizeRange();
    renderModels();
  }
}

function initSizeRange() {
  const minEl = document.getElementById('filter-size-min');
  const maxEl = document.getElementById('filter-size-max');
  const fillEl = document.getElementById('size-fill');
  const labelEl = document.getElementById('size-range-label');
  if (!minEl || !maxEl) return;
  const MAX = parseInt(minEl.max) || 50;

  window.updateSizeRange = function() {
    const v1 = parseInt(minEl.value), v2 = parseInt(maxEl.value);
    const w = minEl.offsetWidth || 200;
    if (sizeSliderMode === 'single') {
      fillEl.style.left = '0'; fillEl.style.width = '0';
      labelEl.value = v2 + 'GB';
      return;
    }
    const pct1 = (v1 / MAX) * (w - 16) / w * 100 + (8 / w) * 100;
    const pct2 = (v2 / MAX) * (w - 16) / w * 100 + (8 / w) * 100;
    fillEl.style.left = pct1 + '%';
    fillEl.style.width = (pct2 - pct1) + '%';
    labelEl.value = v1 + '~' + v2 + 'GB';
  };

  minEl.addEventListener('input', () => {
    if (parseInt(minEl.value) > parseInt(maxEl.value)) minEl.value = maxEl.value;
    sizeDualMin = parseInt(minEl.value);
    updateSizeRange();
    renderModels();
  });
  maxEl.addEventListener('input', () => {
    if (parseInt(maxEl.value) < parseInt(minEl.value)) { if (sizeSliderMode !== 'single') minEl.value = maxEl.value; }
    if (sizeSliderMode === 'single') {
      minEl.value = maxEl.value;
      sizeSingleVal = parseInt(maxEl.value);
    } else {
      sizeDualMax = parseInt(maxEl.value);
    }
    updateSizeRange();
    renderModels();
  });

  labelEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); labelEl.blur(); return; }
    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab') return;
    if (!/[\d~G]/.test(e.key)) e.preventDefault();
  });
  labelEl.addEventListener('blur', () => {
    const m = labelEl.value.match(/^(\d+)~(\d+)/);
    if (m) {
      let v1 = Math.min(MAX, Math.max(0, parseInt(m[1])));
      let v2 = Math.min(MAX, Math.max(0, parseInt(m[2])));
      if (v1 > v2) { [v1, v2] = [v2, v1]; }
      minEl.value = v1;
      maxEl.value = v2;
    } else if (sizeSliderMode === 'single') {
      const sv = parseInt(labelEl.value) || 0;
      maxEl.value = Math.min(MAX, Math.max(0, sv));
      minEl.value = maxEl.value;
    }
    updateSizeRange();
    renderModels();
  });

  updateSizeRange();
  if (sizeSliderMode === 'single') {
    minEl.style.display = 'none';
    fillEl.style.display = 'none';
    maxEl.value = 0;
    minEl.value = 0;
    updateSizeRange();
  } else {
    minEl.style.display = '';
    fillEl.style.display = '';
    minEl.value = sizeDualMin;
    maxEl.value = sizeDualMax;
    updateSizeRange();
  }
}

function setSizeMode(mode) {
  sizeMode = mode;
  localStorage.setItem('ollamaSizeMode', mode);
  document.querySelectorAll('.size-toggle input[name="sizeMode"]').forEach(r => r.checked = r.value === mode);
  document.querySelectorAll('#settings-size-mode input[name="settingsSize"]').forEach(r => r.checked = r.value === mode);
  updateSizePreview();
}

function saveRefreshExtendMode(enabled) {
  refreshExtendMode = enabled;
  localStorage.setItem('ollamaRefreshExtendMode', enabled.toString());
}

function updateSizePreview() {
  const el = document.getElementById('settings-size-preview');
  if (!el) return;
  const bytes = 5225376047;
  let preview;
  if (sizeMode === 'B') preview = Math.round(bytes) + ' B';
  else if (sizeMode === 'MB') preview = Math.round(bytes / 1000000) + ' MB';
  else {
    const gb = bytes / 1000000000;
    preview = gb >= 1
      ? (Number.isInteger(gb) ? gb + ' GB' : gb.toFixed(1) + ' GB')
      : Math.round(bytes / 1000000) + ' MB';
  }
  el.textContent = '示例：' + preview;
}

function esc(s) {
  if (s == null) return '';
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

// ============ Vendor CRUD ============
async function loadVendors() {
  const { store } = await dbTx('vendors');
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function getVendor(id) {
  const { store } = await dbTx('vendors');
  return new Promise((resolve, reject) => {
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveVendor(v) {
  const { store, tx } = await dbTx('vendors', 'readwrite');
  return new Promise((resolve, reject) => {
    const req = v.id ? store.put(v) : store.add(v);
    req.onsuccess = () => { tx.commit(); resolve(req.result); };
    req.onerror = () => reject(req.error);
  });
}

async function deleteVendor(id) {
  const { store: vs, tx: vtx } = await dbTx('vendors', 'readwrite');
  vs.delete(id);
  const { store: ms, tx: mtx } = await dbTx('models', 'readwrite');
  const idx = ms.index('vendorId');
  const req = idx.getAllKeys(id);
  req.onsuccess = () => { (req.result || []).forEach(k => ms.delete(k)); };
  await Promise.all([new Promise(r => { vtx.commit(); r(); }), new Promise(r => { mtx.commit(); r(); })]);
}

async function countVendorModels(vendorId) {
  const { store } = await dbTx('models');
  return new Promise((resolve, reject) => {
    const idx = store.index('vendorId');
    const req = idx.count(vendorId);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function countVendorUniqueModels(vendorId) {
  const { store } = await dbTx('models');
  return new Promise((resolve, reject) => {
    const idx = store.index('vendorId');
    const req = idx.getAll(vendorId);
    req.onsuccess = () => {
      const models = req.result || [];
      const unique = new Set(models.map(m => m.digest));
      resolve(unique.size);
    };
    req.onerror = () => reject(req.error);
  });
}

async function countVendorSoleModels(vendorId) {
  const { store } = await dbTx('models');
  return new Promise((resolve, reject) => {
    const idx = store.index('vendorId');
    const req = idx.getAll(vendorId);
    req.onsuccess = () => {
      const models = req.result || [];
      const digestCounts = new Map();
      models.forEach(m => digestCounts.set(m.digest, (digestCounts.get(m.digest) || 0) + 1));
      let sole = 0;
      digestCounts.forEach(c => { if (c === 1) sole++; });
      resolve(sole);
    };
    req.onerror = () => reject(req.error);
  });
}

async function countVendorLatestModels(vendorId) {
  const { store } = await dbTx('models');
  return new Promise((resolve, reject) => {
    const idx = store.index('vendorId');
    const req = idx.getAll(vendorId);
    req.onsuccess = () => {
      const models = req.result || [];
      resolve(models.filter(m => m.tag === 'latest').length);
    };
    req.onerror = () => reject(req.error);
  });
}

// ============ Vendor UI ============
async function renderVendors() {
  const vendors = await loadVendors();
  const counts = await Promise.all(vendors.map(v => countVendorModels(v.id)));
  const uniqueCounts = await Promise.all(vendors.map(v => countVendorUniqueModels(v.id)));
  const soleCounts = await Promise.all(vendors.map(v => countVendorSoleModels(v.id)));
  const latestCounts = await Promise.all(vendors.map(v => countVendorLatestModels(v.id)));

  const vendorWithCounts = vendors.map((v, i) => ({
    ...v,
    modelCount: counts[i],
    uniqueCount: uniqueCounts[i],
    uniqueModelCount: soleCounts[i],
    latestCount: latestCounts[i]
  }));

  const sorted = sortVendors(vendorWithCounts);

  const tbody = document.getElementById('vendor-tbody');
  tbody.innerHTML = sorted.map((v, i) => {
    return `<tr>
      <td style="text-align:center">${i + 1}</td>
      <td><strong>${esc(v.name)}</strong></td>
      <td title="${esc(v.baseUrl)}">${esc(v.baseUrl)}</td>
      <td>${esc(v.notes||'')}</td>
      <td>${v.modelCount}</td>
      <td>${v.uniqueCount}</td>
      <td>${v.uniqueModelCount}</td>
      <td>${v.latestCount}</td>
      <td>${fmtDate(v.createdAt)}</td>
      <td>${fmtDate(v.updatedAt)}</td>
      <td>
        <button class="btn-sm" onclick="refreshVendor(${v.id})">刷新</button>
        <button class="btn-sm" onclick="testVendor(${v.id})">测试</button>
        <button class="btn-sm" onclick="showVendorEdit(${v.id})">修改</button>
        <button class="btn-sm" onclick="showVendorDetail(${v.id})">详情</button>
        <button class="btn-sm btn-danger" onclick="deleteVendorConfirm(${v.id})">删除</button>
      </td>
    </tr>`;
  }).join('');
}

function sortVendors(vendors) {
  const sorted = [...vendors];
  const [key, dir] = Object.entries(vendorSortState)[0] || ['name', 'asc'];
  
  sorted.sort((a, b) => {
    let va = a[key];
    let vb = b[key];
    
    if (typeof va === 'string') va = va.toLowerCase();
    if (typeof vb === 'string') vb = vb.toLowerCase();
    
    if (va < vb) return dir === 'asc' ? -1 : 1;
    if (va > vb) return dir === 'asc' ? 1 : -1;
    return 0;
  });
  
  return sorted;
}

function showVendorForm(id) {
  document.getElementById('vendor-form-title').textContent = id ? '编辑供应商' : '新增供应商';
  document.getElementById('vendor-id').value = id || '';
  document.getElementById('vendor-name').value = '';
  document.getElementById('vendor-url').value = '';
  document.getElementById('vendor-notes').value = '';
  document.getElementById('vendor-url').disabled = false;
  if (id) {
    getVendor(id).then(v => {
      document.getElementById('vendor-name').value = v.name || '';
      document.getElementById('vendor-url').value = v.baseUrl || '';
      document.getElementById('vendor-notes').value = v.notes || '';
    });
  }
  openModal('modal-vendor');
}

function showVendorEdit(id) {
  document.getElementById('vendor-form-title').textContent = '修改供应商';
  document.getElementById('vendor-id').value = id || '';
  document.getElementById('vendor-name').value = '';
  document.getElementById('vendor-url').value = '';
  document.getElementById('vendor-notes').value = '';
  getVendor(id).then(v => {
    document.getElementById('vendor-name').value = v.name || '';
    document.getElementById('vendor-url').value = v.baseUrl || '';
    document.getElementById('vendor-notes').value = v.notes || '';
  });
  document.getElementById('vendor-url').disabled = true;
  openModal('modal-vendor');
}

async function saveVendorOnly() {
  const id = document.getElementById('vendor-id').value;
  const name = document.getElementById('vendor-name').value.trim();
  const urlInput = document.getElementById('vendor-url');
  const baseUrl = normalizeUrl(urlInput.value.trim());
  const notes = document.getElementById('vendor-notes').value.trim();
  if (!name) { alert('请输入供应商名称'); return; }
  if (!urlInput.disabled && !baseUrl) { alert('请输入地址'); return; }
  const now = new Date().toISOString();
  if (id) {
    const v = await getVendor(parseInt(id));
    v.name = name; 
    if (!urlInput.disabled) v.baseUrl = baseUrl; 
    v.notes = notes; 
    v.updatedAt = now;
    await saveVendor(v);
  } else {
    await saveVendor({ name, baseUrl, notes, createdAt: now, updatedAt: now });
  }
  closeModal('modal-vendor');
  renderVendors();
  updateVendorFilter();
}

function urlFetch(url, ms) {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    fetch(url, { signal: controller.signal }).then(r => { clearTimeout(timer); resolve(r); }, e => { clearTimeout(timer); reject(e); });
  });
}

async function testUrl(url, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const resp = await fetch(url, { signal: controller.signal, mode: 'cors' });
    clearTimeout(timer);
    return { ok: true, label: String(resp.status) };
  } catch (_) {
    try {
      await fetch(url, { signal: controller.signal, mode: 'no-cors' });
      clearTimeout(timer);
      return { ok: true, label: '可达(CORS受限)' };
    } catch (e) {
      clearTimeout(timer);
      throw e;
    }
  }
}

async function testUrlList(urls, logEl) {
  logEl.innerHTML = '';
  let success = false;
  for (const url of urls) {
    try {
      const resp = await testUrl(url, 5000);
      success = true;
      logEl.innerHTML += `<div>✓ ${esc(url)} - <span style="color:#22c55e">${resp.label}</span></div>`;
      break;
    } catch (e) {
      logEl.innerHTML += `<div>✗ ${esc(url)} - <span style="color:#ef4444;font-weight:700">${e.message}</span></div>`;
    }
  }
  if (!success) logEl.innerHTML += `<div><span style="color:#ef4444;font-weight:700">全部测试失败</span></div>`;
}

async function testVendorForm() {
  let baseUrl = document.getElementById('vendor-url').value.trim();
  if (!baseUrl) { alert('请输入地址'); return; }
  baseUrl = normalizeUrl(baseUrl);
  await testUrlList([baseUrl, joinUrl(baseUrl, '/v1/models'), joinUrl(baseUrl, '/api/tags')], document.getElementById('test-result-log'));
  openModal('modal-test-result');
}

async function testVendor(id) {
  const v = await getVendor(id);
  await testUrlList([v.baseUrl, joinUrl(v.baseUrl, '/v1/models'), joinUrl(v.baseUrl, '/api/tags')], document.getElementById('test-result-log'));
  openModal('modal-test-result');
}

async function refreshVendor(id) {
  const v = await getVendor(id);
  const url = joinUrl(v.baseUrl, '/api/tags');
  try {
    const resp = await urlFetch(url, 10000);
    if (!resp.ok) { showToast('刷新失败: ' + resp.status, 'error'); return; }
    const data = await resp.json();
    const models = data.models || [];
    const now = new Date().toISOString();

    const { store: ms, tx: mtx } = await dbTx('models', 'readwrite');
    const idx = ms.index('vendorId');
    const oldModels = await new Promise(r => { const q = idx.getAll(id); q.onsuccess = () => r(q.result || []); });
    const oldDigests = oldModels.map(m => m.digest).filter(Boolean);
    oldModels.forEach(m => ms.delete(m.id));
    mtx.commit();
    if (oldDigests.length) {
      const { store: es, tx: etx } = await dbTx('modelExtras', 'readwrite');
      oldDigests.forEach(d => es.delete(d));
      etx.commit();
    }

    const { store: msNew, tx: mtxNew } = await dbTx('models', 'readwrite');
    for (const m of models) {
      msNew.add({
        vendorId: id,
        vendorName: v.name,
        name: m.name || '',
        model: m.model || '',
        modifiedAt: m.modified_at || '',
        size: m.size || 0,
        digest: m.digest || '',
        parentModel: m.details?.parent_model || '',
        format: m.details?.format || '',
        family: m.details?.family || '',
        families: m.details?.families || [],
        parameterSize: m.details?.parameter_size || '',
        quantizationLevel: m.details?.quantization_level || '',
        capabilities: m.details?.capabilities ? (Array.isArray(m.details.capabilities) ? m.details.capabilities.join(',') : String(m.details.capabilities)) : '',
        series: getSeries(m.name || ''),
        tag: getTag(m.name || ''),
        source: getSource(m.name || ''),
        createdAt: now,
        updatedAt: now
      });
    }
    mtxNew.commit();
    renderVendors();
    renderModels();
    
    if (refreshExtendMode) {
      await refreshVendorExtend(id);
    }
    
    showToast('刷新成功，共 ' + models.length + ' 个模型', 'success');
  } catch (e) {
    showToast('刷新失败: ' + e.message, 'error');
  }
}

async function refreshVendorExtend(vendorId) {
  try {
    const models = await loadModelsByVendor(vendorId);
    const total = models.length;
    let completed = 0;
    
    for (const m of models) {
      try {
        await queryExtendInfo(m);
      } catch (e) {
        console.log('扩展更新失败:', m.model, e.message);
      }
      completed++;
    }
    
    showToast(`扩展信息更新完成，共 ${completed}/${total} 个模型`, 'success');
  } catch (e) {
    showToast('扩展信息更新失败: ' + e.message, 'error');
  }
}

async function showVendorDetail(id) {
  const v = await getVendor(id);
  const pairs = [
    { k: '名称', v: esc(v.name) },
    { k: '地址', v: esc(v.baseUrl) },
    { k: '备注', v: esc(v.notes||'-') },
    { k: '新增时间', v: fmtDate(v.createdAt) },
    { k: '修改时间', v: fmtDate(v.updatedAt) },
  ];
  document.getElementById('vendor-detail-content').innerHTML = `
    <div style="display:grid;grid-template-columns:max-content 1fr;gap:.2em .5em;align-items:center">
      ${pairs.map(p => `<div style="color:var(--text-muted);font-size:1.2em;font-weight:700">${p.k}:</div><div style="font-size:1.2em">${p.v}</div>`).join('')}
    </div>
  `;
  openModal('modal-vendor-detail');
}

async function deleteVendorConfirm(id) {
  if (!confirm('确定删除此供应商及其所有模型？')) return;
  await deleteVendor(id);
  renderVendors();
  updateVendorFilter();
  renderModels();
}

// ============ Model Management ============
async function loadAllModels() {
  const { store } = await dbTx('models');
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function loadModelsByVendor(vendorId) {
  const { store } = await dbTx('models');
  const idx = store.index('vendorId');
  return new Promise((resolve, reject) => {
    const req = idx.getAll(vendorId);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function getFilteredModels(models) {
  const fv = [...document.querySelectorAll('#vendor-combo-drop input:checked')].map(cb => cb.dataset.vendor);
  const fs = document.getElementById('filter-series').value.trim().toLowerCase();
  const fn = document.getElementById('filter-name').value.trim().toLowerCase();
  const ft = document.getElementById('filter-tag').value.trim().toLowerCase();
  const fm = document.getElementById('filter-model').value.trim().toLowerCase();
  const fd = document.getElementById('filter-digest').value.trim().toLowerCase();
  const ff = document.getElementById('filter-family').value.trim();
  const fcap = document.getElementById('filter-capability').value.trim().toLowerCase();
  const fq = document.getElementById('filter-quant').value.trim();
  const fsrc = document.getElementById('filter-source').value.trim().toLowerCase();
  const fdf = document.getElementById('filter-date-from').value;
  const fdt = document.getElementById('filter-date-to').value;
  const fmin = parseInt(document.getElementById('filter-param-min').value) || 0;
  const fmax = parseInt(document.getElementById('filter-param-max').value) || 30;
  const paramActive = paramMode === 'single' ? fmin !== 0 : (fmin !== 0 || fmax !== 30);
  const smin = parseInt(document.getElementById('filter-size-min').value) || 0;
  const smax = parseInt(document.getElementById('filter-size-max').value) || 30;
  const sizeActive = sizeSliderMode === 'single' ? smin !== 0 : (smin !== 0 || smax !== 30);
  let fctx = parseInt(document.getElementById('filter-context').value.trim().replace(/K$/i, '')) || 0;

  return models.filter(m => {
    if (fv.length && !fv.includes(String(m.vendorId))) return false;
    if (fs && !m.series.toLowerCase().includes(fs)) return false;
    if (fn && !m.name.toLowerCase().includes(fn)) return false;
    const selTag = [...document.querySelectorAll('#tag-combo-drop input:checked')].map(cb => cb.dataset.tag);
    if (selTag.length) {
      if (!selTag.includes(m.tag)) return false;
    } else if (ft && !m.tag.toLowerCase().includes(ft)) return false;
    if (fm && !m.model.toLowerCase().includes(fm)) return false;
    if (fd && digestShort(m.digest).toLowerCase() !== fd) return false;
    const selFamily = [...document.querySelectorAll('#family-combo-drop input:checked')].map(cb => cb.dataset.family);
    if (selFamily.length) {
      if (!selFamily.includes(m.family || '-')) return false;
    } else if (ff !== '') {
      if (ff === '-') { if (m.family !== '' && m.family !== '-') return false; }
      else if (m.family !== ff) return false;
    }
    const selQuant = [...document.querySelectorAll('#quant-combo-drop input:checked')].map(cb => cb.dataset.quant);
    if (selQuant.length) {
      if (!selQuant.includes(m.quantizationLevel)) return false;
    } else if (fq && m.quantizationLevel !== fq) return false;
    const activeCaps = [...document.querySelectorAll('#cap-combo-drop input:checked')].map(cb => cb.dataset.cap);
    const capTerms = activeCaps.length ? activeCaps : fcap.split(/[,，\s]+/).filter(Boolean);
    if (capTerms.length) {
      const caps = (m.capabilities || '').toLowerCase().split(',').map(c => c.trim()).filter(Boolean);
      const matched = capFilterLogic === 'or'
        ? capTerms.some(c => caps.includes(c))
        : capTerms.every(c => caps.includes(c));
      if (!matched) return false;
    }
    if (fsrc && m.source.toLowerCase() !== fsrc) return false;
    if (fdf && m.modifiedAt) {
      const md = fmtDateShort(m.modifiedAt);
      if (md < fdf) return false;
    }
    if (fdt && m.modifiedAt) {
      const md = fmtDateShort(m.modifiedAt);
      if (md > fdt) return false;
    }
    if (paramActive) {
      const p = parseParamSize(m.parameterSize);
      if (paramMode === 'single') {
        if (p < fmin || p >= fmin + 1) return false;
      } else {
        if (p < fmin || p > fmax) return false;
      }
    }
    if (sizeActive) {
      const gb = (m.size || 0) / 1e9;
      if (sizeSliderMode === 'single') {
        if (gb < smin || gb >= smin + 1) return false;
      } else {
        if (gb < smin || gb >= smax) return false;
      }
    }
    if (fctx) {
      const ctx = m.contextLength || 0;
      const lower = fctx * 1024;
      const upper = (fctx + 1) * 1024;
      if (ctx < lower || ctx >= upper) return false;
    }
    return true;
  });
}

function sortModels(models) {
  const keys = Object.keys(sortState);
  if (!keys.length) return models;
  return [...models].sort((a, b) => {
    for (const key of keys) {
      const dir = sortState[key];
      if (dir === 'none') continue;
      let va = a[key], vb = b[key];
      if (key === 'size' || key === 'parameterSize' || key === 'contextLength') {
        va = key === 'size' ? Number(va) : parseParamSize(va);
        vb = key === 'size' ? Number(vb) : parseParamSize(vb);
      } else if (key === 'modifiedAt') {
        va = va ? new Date(va).getTime() : 0;
        vb = vb ? new Date(vb).getTime() : 0;
      } else if (key === 'capabilities') {
        va = va ? va.split(',').filter(c => c.trim()).length : 0;
        vb = vb ? vb.split(',').filter(c => c.trim()).length : 0;
      } else {
        va = String(va || '').toLowerCase();
        vb = String(vb || '').toLowerCase();
      }
      if (va < vb) return dir === 'asc' ? -1 : 1;
      if (va > vb) return dir === 'asc' ? 1 : -1;
    }
    return 0;
  });
}

async function renderModels() {
  const all = await loadAllModels();
  const filtered = getFilteredModels(all);
  const sorted = sortModels(filtered);
  document.getElementById('model-count').textContent = sorted.length;

  const vdCount = {};
  for (const m of all) {
    const key = m.vendorId + '|' + m.digest;
    vdCount[key] = (vdCount[key] || 0) + 1;
  }

  const hidden = getHiddenColumns();

  const tbody = document.getElementById('model-tbody');
  tbody.innerHTML = sorted.map((m, i) => {
    const ctxLen = fmtContext(m.contextLength);
    const caps = m.capabilities ? m.capabilities.split(',').map(c => c.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)).map(c => `<span class="cap-tag cap-${c}">${esc(c)}</span>`).join('') : '-';
    const unique = vdCount[m.vendorId + '|' + m.digest] === 1;

    const colHide = (key) => hidden.includes(key) ? ' style="display:none"' : '';
    const colAlignRight = (key) => hidden.includes(key) ? ' style="display:none;text-align:right"' : ' style="text-align:right"';

    return `<tr>
      <td style="text-align:center">${i + 1}</td>
      <td${colHide('vendorName')}>${esc(m.vendorName)}</td>
      <td${colHide('source')}>${esc(m.source)}</td>
      <td${colHide('model')}${m.tag === 'latest' ? ' style="font-weight:bold"' : ''}>${esc(m.model)}</td>
      <td${colHide('series')}>${esc(m.series || '-')}</td>
      <td${colHide('family')}>${esc(familyDisplay(m.family))}</td>
      <td${colHide('name')}>${esc(m.name.split(':')[0].includes('/') ? m.name.split(':')[0].split('/').slice(1).join('/') : m.name.split(':')[0])}</td>
      <td${colHide('tag')}>${esc(m.tag)}</td>
      <td${colAlignRight('parameterSize')}>${esc(m.parameterSize || '-')}</td>
      <td${colAlignRight('size')}>${fmtSize(m.size)}</td>
      <td${colHide('quantizationLevel')}>${esc(m.quantizationLevel || '-')}</td>
      <td${colHide('digest')}>${unique ? '<strong>' : ''}${esc(digestShort(m.digest))}${unique ? '</strong>' : ''}</td>
      <td${colHide('modifiedAt')}>${fmtDateShort(m.modifiedAt)}</td>
      <td${colAlignRight('contextLength')}>${ctxLen}</td>
      <td${colHide('capabilities')}>${caps}</td>
      <td>
        <button class="btn btn-sm" onclick="showModelDetail(${m.id})">详情</button>
      </td>
    </tr>`;
  }).join('');
}

async function showModelDetail(id) {
  window.currentModelDetailId = id;
  const { store } = await dbTx('models');
  const m = await new Promise(r => { const q = store.get(id); q.onsuccess = () => r(q.result); });
  const pairs = [
    { k: '标识', v: esc(m.model), full: true },
    { k: '供应商', v: esc(m.vendorName) },
    { k: '来源', v: esc(m.source) },
  ];
  const nameDisplay = m.name.split(':')[0].includes('/') ? m.name.split(':')[0].split('/').slice(1).join('/') : m.name.split(':')[0];
  pairs.push({ k: '简称', v: esc(nameDisplay) });
  // collect all tags from models with same digest
  const tags = await new Promise(r => {
    const idx = store.index('digest');
    const q = idx.getAll(m.digest);
    q.onsuccess = () => r(q.result.map(x => x.tag));
  });
  const tagSet = [...new Set(tags)];
  const tagHtml = tagSet.sort((a, b) => {
    if (a === 'latest') return -1;
    if (b === 'latest') return 1;
    return 0;
  }).map(t => t === m.tag && tagSet.length > 1 ? `<strong>${esc(t)}</strong>` : esc(t)).join(', ');
  pairs.push(
    { k: '标签', v: tagHtml },
    { k: '系列', v: esc(m.series || '-') },
    { k: '家族', v: esc(familyDisplay(m.family)) },
    { k: '参数', v: esc(m.parameterSize || '-') },
    { k: '量化', v: esc(m.quantizationLevel || '-') },
    { k: '大小', v: `${fmtSize(m.size)} (${m.size} B)` },
    { k: '格式', v: esc(m.format || '-') },
  );
  if (m.contextLength) pairs.push({ k: '上下文', v: `${fmtContext(m.contextLength)} (${m.contextLength} B)` });
  if (m.modifiedAt) pairs.push({ k: '修改时间', v: `<span title="${esc(m.modifiedAt)}">${fmtDateShort(m.modifiedAt)}</span>` });
  if (m.capabilities) {
    const caps = m.capabilities.split(',').map(c => c.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)).map(c => `<span class="cap-tag cap-${c}">${esc(c)}</span>`).join('');
    pairs.push({ k: '能力', v: caps, full: true });
  }
  pairs.push({ k: '签名', v: `${esc(digestShort(m.digest))} (${esc(m.digest)})`, full: true });
  document.getElementById('model-detail-content').innerHTML = (() => {
    const cells = [];
    for (const p of pairs) {
      if (p.full) {
        cells.push(`<div style="grid-column:1;color:var(--text-muted);font-size:1.2em;font-weight:700">${p.k}:</div><div style="grid-column:2/-1;font-size:1.2em">${p.v}</div>`);
      } else {
        cells.push(`<div style="color:var(--text-muted);font-size:1.2em;font-weight:700">${p.k}:</div><div style="font-size:1.2em">${p.v}</div>`);
      }
    }
    return '<div style="display:grid;grid-template-columns:max-content 1fr max-content 1fr;gap:.2em .5em;align-items:center">' + cells.join('') + '</div>';
  })();
  openModal('modal-model-detail');
}

async function refreshModelDetail() {
  const id = window.currentModelDetailId;
  if (!id) return;
  
  const { store: ms } = await dbTx('models');
  const m = await new Promise(r => { const q = ms.get(id); q.onsuccess = () => r(q.result); });
  
  if (!m) {
    showToast('模型不存在', 'error');
    return;
  }
  
  const vendor = await getVendor(m.vendorId);
  const url = joinUrl(vendor.baseUrl, '/api/tags');
  
  try {
    const resp = await urlFetch(url, 10000);
    if (!resp.ok) {
      showToast('查询失败: ' + resp.status, 'error');
      return;
    }
    
    const data = await resp.json();
    const modelData = data.models?.find(x => x.name === m.name);
    
    if (!modelData) {
      showToast('未找到模型信息', 'error');
      return;
    }
    
    const now = new Date().toISOString();
    const { store: msNew, tx } = await dbTx('models', 'readwrite');
    
    m.model = modelData.model || '';
    m.modifiedAt = modelData.modified_at || '';
    m.size = modelData.size || 0;
    m.digest = modelData.digest || '';
    m.parentModel = modelData.details?.parent_model || '';
    m.format = modelData.details?.format || '';
    m.family = modelData.details?.family || '';
    m.families = modelData.details?.families || [];
    m.parameterSize = modelData.details?.parameter_size || '';
    m.quantizationLevel = modelData.details?.quantization_level || '';
    m.capabilities = modelData.details?.capabilities ? (Array.isArray(modelData.details.capabilities) ? modelData.details.capabilities.join(',') : String(modelData.details.capabilities)) : '';
    m.updatedAt = now;
    
    await msNew.put(m);
    tx.commit();
    
    showToast('模型更新成功', 'success');
    showModelDetail(id);
  } catch (e) {
    showToast('更新失败: ' + e.message, 'error');
  }
}

async function refreshModelExtend() {
  const id = window.currentModelDetailId;
  if (!id) return;
  
  const { store: ms } = await dbTx('models');
  const m = await new Promise(r => { const q = ms.get(id); q.onsuccess = () => r(q.result); });
  
  if (!m) {
    showToast('模型不存在', 'error');
    return;
  }
  
  try {
    await queryExtendInfo(m);
    showToast('扩展信息更新成功', 'success');
    showModelDetail(id);
  } catch (e) {
    showToast('更新失败: ' + e.message, 'error');
  }
}

function updateVendorFilter() {
  loadVendors().then(vendors => {
    const drop = document.getElementById('vendor-combo-drop');
    drop.innerHTML = vendors.map(v => `<label><input type="checkbox" data-vendor="${v.id}"> ${esc(v.name)}</label>`).join('');
  });
}

async function updateVendorFilterAsync() {
  const vendors = await loadVendors();
  const drop = document.getElementById('vendor-combo-drop');
  drop.innerHTML = vendors.map(v => `<label><input type="checkbox" data-vendor="${v.id}"> ${esc(v.name)}</label>`).join('');
}

function updateFamilyFilter() {
  loadAllModels().then(models => {
    const families = [...new Set(models.map(m => m.family || '-').filter(Boolean))];
    families.sort();
    const drop = document.getElementById('family-combo-drop');
    drop.innerHTML = families.map(f => `<label><input type="checkbox" data-family="${esc(f)}"> ${esc(f === '-' ? '无家族' : f)}</label>`).join('');
  });
}

async function updateFamilyFilterAsync() {
  const models = await loadAllModels();
  const families = [...new Set(models.map(m => m.family || '-').filter(Boolean))];
  families.sort();
  const drop = document.getElementById('family-combo-drop');
  drop.innerHTML = families.map(f => `<label><input type="checkbox" data-family="${esc(f)}"> ${esc(f === '-' ? '无家族' : f)}</label>`).join('');
}

function updateTagFilter() {
  loadAllModels().then(models => {
    const tags = [...new Set(models.map(m => m.tag).filter(Boolean))];
    const sorted = tags.filter(t => t !== 'latest').sort((a, b) => {
      const aDigit = /^\d/.test(a), bDigit = /^\d/.test(b);
      if (aDigit && bDigit) return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0);
      if (aDigit) return -1;
      if (bDigit) return 1;
      return a.localeCompare(b);
    });
    sorted.unshift('latest');
    const drop = document.getElementById('tag-combo-drop');
    drop.innerHTML = sorted.map(t => `<label><input type="checkbox" data-tag="${esc(t)}"> ${esc(t)}</label>`).join('');
  });
}

async function updateTagFilterAsync() {
  const models = await loadAllModels();
  const tags = [...new Set(models.map(m => m.tag).filter(Boolean))];
  const sorted = tags.filter(t => t !== 'latest').sort((a, b) => {
    const aDigit = /^\d/.test(a), bDigit = /^\d/.test(b);
    if (aDigit && bDigit) return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0);
    if (aDigit) return -1;
    if (bDigit) return 1;
    return a.localeCompare(b);
  });
  sorted.unshift('latest');
  const drop = document.getElementById('tag-combo-drop');
  drop.innerHTML = sorted.map(t => `<label><input type="checkbox" data-tag="${esc(t)}"> ${esc(t)}</label>`).join('');
}

function updateQuantFilter() {
  loadAllModels().then(models => {
    const quants = [...new Set(models.map(m => m.quantizationLevel).filter(Boolean))];
    quants.sort();
    const drop = document.getElementById('quant-combo-drop');
    drop.innerHTML = quants.map(q => `<label><input type="checkbox" data-quant="${esc(q)}"> ${esc(q)}</label>`).join('');
  });
}

async function updateQuantFilterAsync() {
  const models = await loadAllModels();
  const quants = [...new Set(models.map(m => m.quantizationLevel).filter(Boolean))];
  quants.sort();
  const drop = document.getElementById('quant-combo-drop');
  drop.innerHTML = quants.map(q => `<label><input type="checkbox" data-quant="${esc(q)}"> ${esc(q)}</label>`).join('');
}

function resetFilters() {
  document.querySelectorAll('#model-filters input, #model-filters select').forEach(el => {
    if (el.type === 'range') { el.value = el.id.includes('min') ? '0' : '30'; }
    else if (el.type === 'date') el.value = '';
    else if (el.type === 'checkbox') el.checked = false;
    else el.value = '';
  });
  document.getElementById('filter-vendor').value = '';
  document.getElementById('filter-capability').value = '';
  paramSingleVal = 0;
  paramDualMin = 0;
  paramDualMax = 30;
  sizeSingleVal = 0;
  sizeDualMin = 0;
  sizeDualMax = 30;
  sizeSliderMode = 'dual';
  sortState = {};
  document.querySelectorAll('#model-thead th').forEach(th => {
    th.classList.remove('sorted', 'asc', 'desc');
    const icon = th.querySelector('.sort-icon');
    if (icon) {
      icon.textContent = '▲▼';
      icon.style.opacity = '';
      icon.style.color = '';
    }
  });
  initDualRange();
  initSizeRange();
  renderModels();
}

// ============ Table Sort ============
document.getElementById('model-thead')?.addEventListener('click', e => {
  const th = e.target.closest('th');
  if (!th || !th.dataset.sort) return;
  const key = th.dataset.sort;
  const cur = sortState[key] || 'none';
  const next = cur === 'none' ? 'asc' : cur === 'asc' ? 'desc' : 'none';
  sortState = {};
  if (next !== 'none') sortState[key] = next;
  document.querySelectorAll('#model-thead th').forEach(t => {
    t.classList.remove('sorted', 'asc', 'desc');
    const icon = t.querySelector('.sort-icon');
    if (icon) {
      icon.textContent = '▲▼';
      icon.style.opacity = '';
      icon.style.color = '';
    }
  });
  if (next !== 'none') {
    th.classList.add('sorted', next);
    const icon = th.querySelector('.sort-icon');
    if (icon) {
      icon.textContent = next === 'asc' ? '▲ 升序' : '▼ 降序';
      icon.style.opacity = '1';
      icon.style.color = 'var(--primary)';
    }
  }
  renderModels();
});

document.getElementById('vendor-thead')?.addEventListener('click', e => {
  const th = e.target.closest('th');
  if (!th || !th.dataset.sort) return;
  const key = th.dataset.sort;
  const cur = vendorSortState[key] || 'none';
  const next = cur === 'none' ? 'asc' : cur === 'asc' ? 'desc' : 'none';
  vendorSortState = {};
  if (next !== 'none') vendorSortState[key] = next;
  document.querySelectorAll('#vendor-thead th').forEach(t => {
    t.classList.remove('sorted', 'asc', 'desc');
    const icon = t.querySelector('.sort-icon');
    if (icon) {
      icon.textContent = '▲▼';
      icon.style.opacity = '';
      icon.style.color = '';
    }
  });
  if (next !== 'none') {
    th.classList.add('sorted', next);
    const icon = th.querySelector('.sort-icon');
    if (icon) {
      icon.textContent = next === 'asc' ? '▲ 升序' : '▼ 降序';
      icon.style.opacity = '1';
      icon.style.color = 'var(--primary)';
    }
  }
  renderVendors();
});

// ============ Model Extend Info ============
async function getModelExtras() {
  const { store } = await dbTx('modelExtras');
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function getModelExtra(digest) {
  const { store } = await dbTx('modelExtras');
  return new Promise(r => { const q = store.get(digest); q.onsuccess = () => r(q.result); });
}

async function saveModelExtra(digest, model, contextLength, capabilities) {
  const { store, tx } = await dbTx('modelExtras', 'readwrite');
  store.put({ digest, model, contextLength, capabilities, updatedAt: new Date().toISOString() });
  tx.commit();
}

async function queryExtendInfo(m) {
  const v = await getVendor(m.vendorId);
  const url = joinUrl(v.baseUrl, '/api/show');
  const body = { model: m.model };
  const ctl = new AbortController();
  const tmr = setTimeout(() => ctl.abort(), 30000);
  const resp = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
  clearTimeout(tmr);
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const data = await resp.json();
  let contextLength = 0;
  let capabilities = '';
  if (data.model_info) {
    const arch = data.model_info['general.architecture'] || '';
    if (arch) {
      const ctxKey = arch + '.context_length';
      contextLength = data.model_info[ctxKey] || 0;
    }
  }
  if (data.capabilities && Array.isArray(data.capabilities)) {
    capabilities = data.capabilities.join(',');
  }
  await saveModelExtra(m.digest, m.model, contextLength, capabilities);
  const { store: ms, tx: mtx } = await dbTx('models', 'readwrite');
  const allModels = await new Promise(r => { const q = ms.getAll(); q.onsuccess = () => r(q.result); });
  for (const modelObj of allModels) {
    if (modelObj.digest === m.digest) {
      modelObj.contextLength = contextLength;
      modelObj.capabilities = capabilities;
      ms.put(modelObj);
    }
  }
  mtx.commit();
  return { contextLength, capabilities };
}

async function querySingleExtend(id) {
  const { store } = await dbTx('models');
  const m = await new Promise(r => { const q = store.get(id); q.onsuccess = () => r(q.result); });
  try {
    await queryExtendInfo(m);
    renderModels();
    alert('扩展信息更新成功');
  } catch (e) {
    alert('查询失败: ' + e.message);
  }
}

let extendCtx = null;

async function showBatchExtend() {
  const all = await loadAllModels();
  const filtered = getFilteredModels(all);
  if (!filtered.length) { alert('当前筛选结果为空'); return; }
  startExtendQuery(filtered, '批量');
}

async function showFullExtend() {
  const all = await loadAllModels();
  if (!all.length) { alert('没有模型数据'); return; }
  startExtendQuery(all, '全量');
}

function startExtendQuery(models, label) {
  if (extendRunning) { alert('已有查询正在运行'); return; }
  extendModels = models;
  extendRunning = true;
  extendPaused = false;
  extendCancelled = false;
  document.getElementById('extend-status').textContent = label + '查询中...';
  document.getElementById('extend-counter').textContent = '0/' + models.length;
  document.getElementById('extend-progress-bar').style.width = '0%';
  document.getElementById('extend-log').innerHTML = '';
  document.getElementById('extend-pause-btn').textContent = '暂停';
  openModal('modal-extend');
  runExtendQuery();
}

async function runExtendQuery() {
  const models = extendModels;
  let completed = 0;
  const total = models.length;

  for (let i = 0; i < models.length; i++) {
    if (extendCancelled) {
      addLog('查询已取消', 'skip');
      break;
    }
    while (extendPaused && !extendCancelled) {
      await sleep(200);
    }
    if (extendCancelled) {
      addLog('查询已取消', 'skip');
      break;
    }

    const m = models[i];
    const ts = new Date().toLocaleTimeString();

    const existing = await getModelExtra(m.digest);
    if (existing) {
      if (!m.capabilities) {
        const { store: ms, tx: mtx } = await dbTx('models', 'readwrite');
        const modelObj = await new Promise(r => { const q = ms.get(m.id); q.onsuccess = () => r(q.result); });
        if (modelObj) {
          modelObj.contextLength = existing.contextLength || 0;
          modelObj.capabilities = existing.capabilities || '';
          ms.put(modelObj);
          mtx.commit();
        }
      }
      completed++;
      document.getElementById('extend-counter').textContent = completed + '/' + total;
      document.getElementById('extend-progress-bar').style.width = (completed / total * 100) + '%';
      addLog(ts + ' ' + m.vendorName + ', ' + m.model + ' - 已存在，跳过', 'skip');
      continue;
    }

    try {
      await queryExtendInfo(m);
      completed++;
      document.getElementById('extend-counter').textContent = completed + '/' + total;
      document.getElementById('extend-progress-bar').style.width = (completed / total * 100) + '%';
      addLog(ts + ' ' + m.vendorName + ', ' + m.model + ' - 成功', 'ok');
    } catch (e) {
      completed++;
      document.getElementById('extend-counter').textContent = completed + '/' + total;
      document.getElementById('extend-progress-bar').style.width = (completed / total * 100) + '%';
      addLog(ts + ' ' + m.vendorName + ', ' + m.model + ' - 失败: ' + e.message, 'fail');
    }
  }

  extendRunning = false;
  document.getElementById('extend-status').textContent = '查询完成';
  renderModels();
}

function addLog(msg, cls) {
  const log = document.getElementById('extend-log');
  let styledMsg = msg;
  if (cls === 'skip') {
    styledMsg = msg.replace('跳过', '<strong>跳过</strong>');
  } else if (cls === 'ok') {
    styledMsg = msg.replace('成功', '<span style="color:#22c55e">成功</span>');
  } else if (cls === 'fail') {
    styledMsg = msg.replace('失败', '<span style="color:#ef4444;font-weight:700">失败</span>');
  }
  log.innerHTML += '<div>' + styledMsg + '</div>';
  log.scrollTop = log.scrollHeight;
}

function toggleExtendPause() {
  extendPaused = !extendPaused;
  document.getElementById('extend-pause-btn').textContent = extendPaused ? '继续' : '暂停';
}

function cancelExtend() {
  extendCancelled = true;
  extendRunning = false;
}

// ============ Dashboard ============
async function renderDashboard() {
  const vendors = await loadVendors();
  const models = await loadAllModels();
  const extras = await getModelExtras();

  const vendorCount = vendors.length;
  const modelCount = models.length;
  const uniqueDigests = new Set(models.map(m => m.digest)).size;
  const digestCounts = {};
  models.forEach(m => { digestCounts[m.digest] = (digestCounts[m.digest] || 0) + 1; });
  const soleCount = Object.values(digestCounts).filter(c => c === 1).length;
  const latestCount = models.filter(m => m.tag === 'latest').length;

  document.getElementById('dash-cards').innerHTML = `
    <div class="card"><div class="label">供应商数量</div><div class="num">${vendorCount}</div></div>
    <div class="card"><div class="label">模型总数量</div><div class="num">${modelCount}</div></div>
    <div class="card"><div class="label">实体模型数量</div><div class="num">${uniqueDigests}</div></div>
    <div class="card"><div class="label">孤本模型数量</div><div class="num">${soleCount}</div></div>
    <div class="card"><div class="label">最新模型(latest)数量</div><div class="num">${latestCount}</div></div>
  `;

  const vendorMap = {};
  vendors.forEach(v => vendorMap[v.id] = v.name);
  const labels = vendors.map(v => v.name);

  const modelCounts = vendors.map(v => models.filter(m => m.vendorId === v.id).length);
  const uniqueMap = {};
  vendors.forEach(v => { uniqueMap[v.id] = new Set(); });
  models.forEach(m => { if (uniqueMap[m.vendorId]) uniqueMap[m.vendorId].add(m.digest); });
  const uniqueCounts = vendors.map(v => uniqueMap[v.id]?.size || 0);
  const latestCounts = vendors.map(v => models.filter(m => m.vendorId === v.id && m.tag === 'latest').length);

  renderChart('chart-model-count', 'table-model-count', 'ctl-model-count', labels, modelCounts, '模型数量');
  renderChart('chart-unique-count', 'table-unique-count', 'ctl-unique-count', labels, uniqueCounts, '实体模型数量');
  renderChart('chart-latest-count', 'table-latest-count', 'ctl-latest-count', labels, latestCounts, '最新模型数量');
}

function renderChart(chartId, tableId, ctlId, labels, data, label) {
  const canvas = document.querySelector('#' + chartId + ' canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  if (chartInstances[chartId]) {
    chartInstances[chartId].destroy();
    delete chartInstances[chartId];
  }

  const tableBox = document.getElementById(tableId);
  if (tableBox) {
    tableBox.innerHTML = '<table><thead><tr><th>供应商</th><th>' + label + '</th></tr></thead><tbody>' +
      labels.map((l, i) => '<tr><td>' + esc(l) + '</td><td>' + data[i] + '</td></tr>').join('') + '</tbody></table>';
  }

  const btns = document.querySelectorAll('#' + ctlId + ' button');
  let currentType = 'pie';
  btns.forEach(b => {
    b.onclick = () => {
      btns.forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      currentType = b.dataset.chart;
      if (currentType === 'table') {
        document.getElementById(chartId).style.display = 'none';
        document.getElementById(tableId).style.display = '';
      } else {
        document.getElementById(chartId).style.display = '';
        document.getElementById(tableId).style.display = 'none';
        renderChartInstance(chartId, ctx, labels, data, label, currentType);
      }
    };
  });

  const activeBtn = document.querySelector('#' + ctlId + ' button.active');
  currentType = activeBtn?.dataset.chart || 'pie';
  if (currentType === 'table') {
    document.getElementById(chartId).style.display = 'none';
    document.getElementById(tableId).style.display = '';
  } else {
    document.getElementById(chartId).style.display = '';
    document.getElementById(tableId).style.display = 'none';
    renderChartInstance(chartId, ctx, labels, data, label, currentType);
  }
}

function renderChartInstance(chartId, ctx, labels, data, label, type) {
  if (chartInstances[chartId]) {
    chartInstances[chartId].destroy();
  }
  const isPie = type === 'pie';
  chartInstances[chartId] = new Chart(ctx, {
    type: isPie ? 'pie' : 'bar',
    data: {
      labels,
      datasets: [{
        label,
        data,
        backgroundColor: isPie ? [
          '#2563eb','#ef4444','#22c55e','#f59e0b','#8b5cf6','#ec4899','#14b8a6','#f97316',
          '#6366f1','#84cc16','#06b6d4','#d946ef','#10b981','#eab308','#3b82f6','#a855f7'
        ] : '#2563eb',
        borderColor: isPie ? '#fff' : '#2563eb',
        borderWidth: isPie ? 2 : 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: isPie ? { position: 'right', labels: { boxWidth: 12, padding: 8, font: { size: 11 } } } : { display: false },
        datalabels: {
          color: isPie ? '#fff' : '#2563eb',
          anchor: isPie ? 'center' : 'end',
          align: isPie ? 'center' : 'end',
          font: { weight: 'bold', size: 11 },
          formatter: (v, ctx) => {
            if (isPie) return ctx.chart.data.labels[ctx.dataIndex] + '\n' + v;
            return v;
          }
        }
      },
      scales: isPie ? {} : { y: { beginAtZero: true, ticks: { stepSize: 1 } } }
    },
    plugins: [ChartDataLabels]
  });
}

// ============ Settings ============
function renderSettings() {
  setSizeMode(sizeMode);
  document.querySelectorAll('#settings-size-mode input[name="settingsSize"]').forEach(r => {
    r.onchange = () => { setSizeMode(r.value); renderModels(); };
  });
  document.querySelectorAll('#settings-context-mode input[name="settingsContext"]').forEach(r => {
    r.checked = r.value === contextMode;
    r.onchange = () => {
      contextMode = r.value;
      localStorage.setItem('ollamaContextMode', contextMode);
      renderModels();
    };
  });
  document.querySelectorAll('#settings-cap-logic input[name="settingsCapLogic"]').forEach(r => {
    r.checked = r.value === capFilterLogic;
    r.onchange = () => {
      capFilterLogic = r.value;
      localStorage.setItem('ollamaCapFilterLogic', capFilterLogic);
      renderModels();
    };
  });
  renderColumnVisibilitySettings();
}

function renderColumnVisibilitySettings() {
  const container = document.getElementById('column-visibility-settings');
  if (!container) return;

  const hidden = getHiddenColumns();

  container.innerHTML = MODEL_TABLE_COLUMNS.map(col => {
    const isChecked = !hidden.includes(col.key);
    return `<label>
      <input type="checkbox" data-column="${col.key}" ${isChecked ? 'checked' : ''} onchange="onColumnVisibilityChange(this)">
      <span>${col.label}</span>
    </label>`;
  }).join('');
}

function onColumnVisibilityChange(checkbox) {
  const hidden = getHiddenColumns();
  const columnKey = checkbox.dataset.column;

  if (checkbox.checked) {
    const index = hidden.indexOf(columnKey);
    if (index > -1) hidden.splice(index, 1);
  } else {
    if (!hidden.includes(columnKey)) hidden.push(columnKey);
  }

  setHiddenColumns(hidden);
  applyColumnVisibility();
  renderModels();
}

function applyColumnVisibility() {
  const hidden = getHiddenColumns();
  const ths = document.querySelectorAll('#model-thead th[data-sort]');
  const headerRow = document.getElementById('model-thead');

  ths.forEach(th => {
    const sortKey = th.dataset.sort;
    if (sortKey && hidden.includes(sortKey)) {
      th.style.display = 'none';
    } else {
      th.style.display = '';
    }
  });

  const allThs = headerRow.querySelectorAll('th');
  allThs.forEach((th, index) => {
    if (index === 0 || index === allThs.length - 1) return;
    const sortKey = th.dataset.sort;
    if (sortKey && hidden.includes(sortKey)) {
      th.style.display = 'none';
    } else {
      th.style.display = '';
    }
  });
}

function resetColumnVisibility() {
  setHiddenColumns([]);
  renderColumnVisibilitySettings();
  applyColumnVisibility();
  renderModels();
}

// ============ Data Export/Import ============
async function exportVendors() {
  const vendors = await loadVendors();

  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    exportUrl: window.location.href,
    type: 'vendors',
    vendors
  };

  downloadJson(data, `ollama-vendors-backup-${new Date().toISOString().split('T')[0]}.json`);
  showToast('供应商数据导出成功', 'success');
}

async function exportModels() {
  const models = await loadAllModels();
  const modelExtras = await getModelExtras();
  const vendors = await loadVendors();

  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    exportUrl: window.location.href,
    type: 'models',
    vendors,
    models,
    modelExtras
  };

  downloadJson(data, `ollama-models-backup-${new Date().toISOString().split('T')[0]}.json`);
  showToast('模型数据导出成功', 'success');
}

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function importData() {
  if (!confirm('导入数据将清空现有数据，确定继续吗？')) {
    return;
  }
  document.getElementById('data-import-file').click();
}

async function handleFileImport(input) {
  const file = input.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const data = JSON.parse(text);

    if (!data.vendors || !Array.isArray(data.vendors) || data.vendors.length === 0) {
      showToast('无效的数据格式：必须包含供应商数据', 'error');
      return;
    }

    await ensureDBExists();
    await clearAllDataInternal();

    if (data.vendors && Array.isArray(data.vendors)) {
      await importVendors(data.vendors);
    }

    if (data.models && Array.isArray(data.models)) {
      await importModels(data.models);
    }

    if (data.modelExtras && Array.isArray(data.modelExtras)) {
      await importModelExtras(data.modelExtras);
    }

    showToast('数据导入成功', 'success');

    refreshActivePages();

  } catch (e) {
    showToast('导入失败: ' + e.message, 'error');
  }

  input.value = '';
}

async function ensureDBExists() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('vendors')) {
        const vs = db.createObjectStore('vendors', { keyPath: 'id', autoIncrement: true });
        vs.createIndex('name', 'name', { unique: false });
      }
      if (!db.objectStoreNames.contains('models')) {
        const ms = db.createObjectStore('models', { keyPath: 'id', autoIncrement: true });
        ms.createIndex('vendorId', 'vendorId', { unique: false });
        ms.createIndex('digest', 'digest', { unique: false });
        ms.createIndex('vendorId_digest', ['vendorId', 'digest'], { unique: false });
      }
      if (!db.objectStoreNames.contains('modelExtras')) {
        const es = db.createObjectStore('modelExtras', { keyPath: 'digest' });
      }
    };
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}

async function importVendors(vendors) {
  const { store: vs, tx: vtx } = await dbTx('vendors', 'readwrite');
  for (const vendor of vendors) {
    delete vendor.id;
    vs.add(vendor);
  }
  await new Promise(r => { vtx.commit(); r(); });
}

async function importModels(models) {
  const { store: ms, tx: mtx } = await dbTx('models', 'readwrite');
  for (const model of models) {
    delete model.id;
    ms.add(model);
  }
  await new Promise(r => { mtx.commit(); r(); });
}

async function importModelExtras(extras) {
  const { store: es, tx: etx } = await dbTx('modelExtras', 'readwrite');
  for (const extra of extras) {
    es.put(extra);
  }
  await new Promise(r => { etx.commit(); r(); });
}

function refreshActivePages() {
  if (document.getElementById('page-vendors').classList.contains('active')) {
    renderVendors();
  }
  if (document.getElementById('page-models').classList.contains('active')) {
    renderModels();
  }
  if (document.getElementById('page-dashboard').classList.contains('active')) {
    renderDashboard();
  }
}

function clearAllData() {
  if (!confirm('确定要清空所有数据吗？此操作不可恢复！')) {
    return;
  }
  clearAllDataInternal().then(() => {
    showToast('数据已清空', 'success');
    if (document.getElementById('page-vendors').classList.contains('active')) {
      renderVendors();
    }
    if (document.getElementById('page-models').classList.contains('active')) {
      renderModels();
    }
    if (document.getElementById('page-dashboard').classList.contains('active')) {
      renderDashboard();
    }
  }).catch(e => {
    showToast('清空失败: ' + e.message, 'error');
  });
}

async function clearAllDataInternal() {
  const { store: vs, tx: vtx } = await dbTx('vendors', 'readwrite');
  vs.clear();
  await new Promise(r => { vtx.commit(); r(); });

  const { store: ms, tx: mtx } = await dbTx('models', 'readwrite');
  ms.clear();
  await new Promise(r => { mtx.commit(); r(); });

  const { store: es, tx: etx } = await dbTx('modelExtras', 'readwrite');
  es.clear();
  await new Promise(r => { etx.commit(); r(); });
}

// ============ Modal Helpers ============
function openModal(id) {
  document.getElementById(id).classList.add('active');
}
function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}
document.querySelectorAll('.modal-overlay').forEach(el => {
  el.addEventListener('click', e => {
    if (e.target === el) el.classList.remove('active');
  });
});

// ============ Navigation ============
document.querySelectorAll('.nav button').forEach(btn => {
  btn.addEventListener('click', async () => {
    document.querySelectorAll('.nav button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('page-' + btn.dataset.tab).classList.add('active');
    localStorage.setItem('ollamaActiveTab', btn.dataset.tab);
    if (btn.dataset.tab === 'dashboard') renderDashboard();
    if (btn.dataset.tab === 'vendors') renderVendors();
    if (btn.dataset.tab === 'models') { 
      const savedChecks = {
        vendor: [...document.querySelectorAll('#vendor-combo-drop input:checked')].map(c => c.dataset.vendor),
        family: [...document.querySelectorAll('#family-combo-drop input:checked')].map(c => c.dataset.family),
        tag: [...document.querySelectorAll('#tag-combo-drop input:checked')].map(c => c.dataset.tag),
        quant: [...document.querySelectorAll('#quant-combo-drop input:checked')].map(c => c.dataset.quant),
        cap: [...document.querySelectorAll('#cap-combo-drop input:checked')].map(c => c.dataset.cap)
      };
      await Promise.all([
        updateVendorFilterAsync(),
        updateFamilyFilterAsync(),
        updateTagFilterAsync(),
        updateQuantFilterAsync()
      ]);
      savedChecks.vendor.forEach(v => { const cb = document.querySelector(`#vendor-combo-drop input[data-vendor="${v}"]`); if (cb) cb.checked = true; });
      savedChecks.family.forEach(f => { const cb = document.querySelector(`#family-combo-drop input[data-family="${f}"]`); if (cb) cb.checked = true; });
      savedChecks.tag.forEach(t => { const cb = document.querySelector(`#tag-combo-drop input[data-tag="${t}"]`); if (cb) cb.checked = true; });
      savedChecks.quant.forEach(q => { const cb = document.querySelector(`#quant-combo-drop input[data-quant="${q}"]`); if (cb) cb.checked = true; });
      savedChecks.cap.forEach(c => { const cb = document.querySelector(`#cap-combo-drop input[data-cap="${c}"]`); if (cb) cb.checked = true; });
      initDualRange();
      renderModels(); 
    }
    if (btn.dataset.tab === 'settings') renderSettings();
  });
});

// ============ Init ============
document.addEventListener('DOMContentLoaded', () => {
  const savedTab = localStorage.getItem('ollamaActiveTab') || 'dashboard';
  document.querySelectorAll('.nav button').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === savedTab);
  });
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + savedTab));
  setSizeMode(sizeMode);
  const refreshExtendModeEl = document.getElementById('refresh-extend-mode');
  if (refreshExtendModeEl) refreshExtendModeEl.checked = refreshExtendMode;
  initDualRange();
  initSizeRange();
  applyColumnVisibility();
  renderDashboard();
  renderVendors();
  updateVendorFilter();
  updateFamilyFilter();
  updateTagFilter();
  updateQuantFilter();
  renderModels();
  if (savedTab === 'dashboard') renderDashboard();
  else if (savedTab === 'vendors') renderVendors();
  else if (savedTab === 'models') { updateVendorFilter(); updateFamilyFilter(); updateTagFilter(); updateQuantFilter(); initDualRange(); renderModels(); }
  else if (savedTab === 'settings') renderSettings();

  function initCombo(inpId, dropId, dataAttr, inputValFn) {
    const inp = document.getElementById(inpId);
    const drop = document.getElementById(dropId);
    if (!inp || !drop) return;
    inp.addEventListener('focus', () => {
      drop.querySelectorAll('label').forEach(l => l.style.display = '');
      drop.classList.add('show');
    });
    inp.addEventListener('input', () => {
      const v = inp.value.trim().toLowerCase();
      drop.querySelectorAll('label').forEach(l => {
        l.style.display = (!v || l.textContent.trim().toLowerCase().includes(v)) ? '' : 'none';
      });
    });
    drop.addEventListener('mousedown', e => e.preventDefault());
    drop.addEventListener('change', e => {
      if (e.target.type === 'checkbox') {
        inputValFn();
        renderModels();
      }
    });
  }

  initCombo('filter-capability', 'cap-combo-drop', 'cap', () => {
    const sel = [...document.querySelectorAll('#cap-combo-drop input:checked')].map(c => c.dataset.cap);
    document.getElementById('filter-capability').value = sel.length ? sel.join(', ') : '';
  });
  initCombo('filter-vendor', 'vendor-combo-drop', 'vendor', () => {
    const names = [...document.querySelectorAll('#vendor-combo-drop input:checked')].map(c => c.closest('label').textContent.trim());
    document.getElementById('filter-vendor').value = names.length ? names.join(', ') : '';
  });
  initCombo('filter-family', 'family-combo-drop', 'family', () => {
    const sel = [...document.querySelectorAll('#family-combo-drop input:checked')].map(c => c.dataset.family);
    document.getElementById('filter-family').value = sel.length ? sel.map(f => f === '-' ? '无家族' : f).join(', ') : '';
  });
  initCombo('filter-tag', 'tag-combo-drop', 'tag', () => {
    const sel = [...document.querySelectorAll('#tag-combo-drop input:checked')].map(c => c.dataset.tag);
    document.getElementById('filter-tag').value = sel.length ? sel.join(', ') : '';
  });
  initCombo('filter-quant', 'quant-combo-drop', 'quant', () => {
    const sel = [...document.querySelectorAll('#quant-combo-drop input:checked')].map(c => c.dataset.quant);
    document.getElementById('filter-quant').value = sel.length ? sel.join(', ') : '';
  });

  document.addEventListener('click', e => {
    if (!e.target.closest('.combo')) {
      document.querySelectorAll('.combo-drop.show').forEach(d => d.classList.remove('show'));
    }
  });
});
