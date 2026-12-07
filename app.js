/* سجل عدادات المياه - واجهة الاستخدام */
(function () {
  'use strict';

  var Store = window.WMStore;

  var ICONS = {
    tool: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 7.5V12l3.2 2"/></svg>',
    box: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 3l8 4v10l-8 4-8-4V7z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M4 7l8 4 8-4M12 11v10"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M7.5 12.5l3 3 6-6.5"/></svg>',
    list: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 6h16M4 12h16M4 18h10"/></svg>'
  };

  var STATUS = {
    in_maintenance: { label: 'في الصيانة', cls: 'st-maint' },
    ready: { label: 'جاهز للتسليم', cls: 'st-ready' },
    delivered: { label: 'متسلّم', cls: 'st-done' }
  };

  /* نوع العداد = ماركة + مقاس، بيتخزنوا في خانة واحدة زي «إسكرا ٣/٤».
     ماركة جديدة أو مقاس جديد بيتزاد هنا وبس. */
  var METER_BRANDS = ['إسكرا', 'السويدي', 'تي إم جي'];
  var METER_SIZES = ['٣/٤', '١', '١.٥'];

  var state = {
    rows: [],
    filter: 'open',
    q: '',
    currentId: null,
    busy: false,
    lastBackup: ''
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------------- helpers ---------------- */

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* قايمة نوع العداد: الاختيارين بيتجمعوا في قيمة واحدة، وأي قيمة قديمة
     مش على شكل ماركة + مقاس بتتحول لكتابة يدوية زي ما هي. */
  function buildOptions(sel, list, keep) {
    if (!sel) return;
    var html = '<option value="">—</option>';
    for (var i = 0; i < list.length; i++) {
      html += '<option value="' + esc(list[i]) + '">' + esc(list[i]) + '</option>';
    }
    sel.innerHTML = html;
    if (keep && list.indexOf(keep) === -1) {
      var extra = document.createElement('option');
      extra.value = keep;
      extra.textContent = keep;
      sel.appendChild(extra);
    }
    sel.value = keep || '';
  }

  function splitMeterType(v) {
    var str = String(v === null || v === undefined ? '' : v).trim().replace(/\s+/g, ' ');
    if (!str) return { brand: '', size: '', free: '' };
    for (var i = 0; i < METER_BRANDS.length; i++) {
      for (var j = 0; j < METER_SIZES.length; j++) {
        if (str === METER_BRANDS[i] + ' ' + METER_SIZES[j]) {
          return { brand: METER_BRANDS[i], size: METER_SIZES[j], free: '' };
        }
      }
      if (str === METER_BRANDS[i]) return { brand: METER_BRANDS[i], size: '', free: '' };
    }
    return { brand: '', size: '', free: str };
  }

  function meterTypeIsFree() {
    var box = $('#f-mtype-free');
    return !!box && box.hidden === false;
  }

  function paintMeterTypeMode(useFree) {
    $('#f-mtype-free').hidden = !useFree;
    $('#f-mbrand').hidden = useFree;
    $('#f-msize').hidden = useFree;
    var link = $('#f-mtype-toggle');
    if (link) link.textContent = useFree ? 'رجوع للقايمة' : 'مش في القايمة؟ اكتبه بنفسك';
  }

  function setMeterType(v) {
    var parts = splitMeterType(v);
    buildOptions($('#f-mbrand'), METER_BRANDS, parts.brand);
    buildOptions($('#f-msize'), METER_SIZES, parts.size);
    $('#f-mtype-free').value = parts.free;
    paintMeterTypeMode(!!parts.free);
  }

  function meterTypeValue() {
    if (meterTypeIsFree()) return txt($('#f-mtype-free').value);
    var brand = $('#f-mbrand').value;
    var size = $('#f-msize').value;
    return [brand, size].filter(function (x) { return !!x; }).join(' ');
  }

  function toggleMeterTypeFree() {
    if (meterTypeIsFree()) {
      setMeterType($('#f-mtype-free').value);
      return;
    }
    $('#f-mtype-free').value = meterTypeValue();
    paintMeterTypeMode(true);
    $('#f-mtype-free').focus();
  }

  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

  function toLatin(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String(FA_DIGITS.indexOf(d)); });
  }

  function digitsOnly(v) { return toLatin(v).replace(/[^\d]+/g, ''); }

  function numOrNull(v) {
    var t = toLatin(v).replace(/[^\d.\-]/g, '');
    if (t === '' || t === '-' || t === '.') return null;
    var n = Number(t);
    return isFinite(n) ? n : null;
  }

  function txt(v) { return String(v === null || v === undefined ? '' : v).trim(); }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function fmtDate(v) {
    if (!v) return '';
    var p = String(v).slice(0, 10).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(v);
  }

  function fmtDateTime(d) {
    if (!d) return '';
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function numText(v) {
    if (v === null || v === undefined || v === '') return '';
    return String(v);
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function toast(msg, kind) {
    var box = $('#toast');
    box.textContent = msg;
    box.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(box._t);
    box._t = setTimeout(function () { box.className = 'toast'; }, 3200);
  }

  function ask(opts) {
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.className = 'modal';
      wrap.innerHTML =
        '<div class="modal-card" style="width:min(460px,100%)">' +
          '<div class="modal-head"><h2>' + esc(opts.title || 'تأكيد') + '</h2></div>' +
          '<div style="padding:16px 18px;font-size:13.5px;line-height:1.8;color:#37586a">' + esc(opts.text || '') + '</div>' +
          '<div class="modal-foot">' +
            '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-yes>' + esc(opts.ok || 'تمام') + '</button>' +
            '<button class="btn ghost" data-no>إلغاء</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(wrap);
      function done(v) {
        wrap.remove();
        document.removeEventListener('keydown', onKey);
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Escape') done(false); }
      wrap.querySelector('[data-yes]').onclick = function () { done(true); };
      wrap.querySelector('[data-no]').onclick = function () { done(false); };
      document.addEventListener('keydown', onKey);
      setTimeout(function () { wrap.querySelector('[data-yes]').focus(); }, 20);
    });
  }

  /* ---------------- data ---------------- */

  function load() {
    return Promise.all([Store.allCustomers(), Store.allProcedures()]).then(function (res) {
      var byId = {};
      res[0].forEach(function (c) { byId[c.id] = c; });
      state.rows = res[1].map(function (p) {
        var copy = {};
        for (var k in p) { if (Object.prototype.hasOwnProperty.call(p, k)) copy[k] = p[k]; }
        copy.customer = byId[p.customer_id] || null;
        return copy;
      });
      render();
      return true;
    }).catch(function (err) {
      if (err && (err.code === '42501' || err.code === 'PGRST301' || err.code === '401')) showLogin();
      toast((err && err.message) || 'مش قادر أجيب البيانات', 'err');
      return false;
    });
  }

  function sortedRows(rows) {
    return rows.slice().sort(function (a, b) {
      var ad = a.entry_date || '';
      var bd = b.entry_date || '';
      if (ad !== bd) {
        if (!ad) return 1;
        if (!bd) return -1;
        return ad < bd ? 1 : -1;
      }
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
  }

  function matches(r, q) {
    var needle = toLatin(q).toLowerCase().replace(/\s+/g, '');
    if (!needle) return true;
    var c = r.customer || {};
    var fields = [c.name, c.account_no, c.national_id, c.phone, r.meter_no, r.fault,
      r.receipt_no, r.meter_type, fmtDate(r.entry_date), fmtDate(r.delivered_at)];
    for (var i = 0; i < fields.length; i++) {
      if (fields[i] === null || fields[i] === undefined) continue;
      var v = toLatin(fields[i]).toLowerCase().replace(/\s+/g, '');
      if (!v) continue;
      if (v.indexOf(needle) >= 0) return true;
      if (/^\d+$/.test(needle) && /^\d+$/.test(v)) {
        var tail = v.length > needle.length ? v.slice(v.length - needle.length) : v;
        if (tail === needle) return true;
        if (v.length >= 9 && needle.length >= 8 && v.slice(-9) === needle.slice(-9)) return true;
      }
    }
    return false;
  }

  function visibleRows() {
    var f = state.filter;
    return sortedRows(state.rows.filter(function (r) {
      if (f === 'open' && r.status === 'delivered') return false;
      if (f === 'in_maintenance' && r.status !== 'in_maintenance') return false;
      if (f === 'ready' && r.status !== 'ready') return false;
      if (f === 'delivered' && r.status !== 'delivered') return false;
      return matches(r, state.q);
    }));
  }

  function findRow(id) {
    for (var i = 0; i < state.rows.length; i++) if (state.rows[i].id === id) return state.rows[i];
    return null;
  }

  /* ---------------- render ---------------- */

  function render() {
    renderStats();
    renderChips();
    renderTable();
  }

  function renderStats() {
    var monthStart = today().slice(0, 8) + '01';
    var maint = 0, ready = 0, doneMonth = 0;
    state.rows.forEach(function (r) {
      if (r.status === 'in_maintenance') maint++;
      else if (r.status === 'ready') ready++;
      else if (r.status === 'delivered' && (r.delivered_at || '') >= monthStart) doneMonth++;
    });
    var cards = [
      { cls: 'a', ico: ICONS.tool, lbl: 'في الصيانة', val: maint },
      { cls: 'b', ico: ICONS.box, lbl: 'جاهز للتسليم', val: ready },
      { cls: 'c', ico: ICONS.check, lbl: 'متسلّم الشهر ده', val: doneMonth },
      { cls: 'd', ico: ICONS.list, lbl: 'إجمالي الإجراءات', val: state.rows.length }
    ];
    $('#stats').innerHTML = cards.map(function (c) {
      return '<div class="stat ' + c.cls + '">' +
        '<div class="ico">' + c.ico + '</div>' +
        '<div><div class="lbl">' + c.lbl + '</div><div class="val">' + c.val + '</div></div>' +
      '</div>';
    }).join('');
  }

  function renderChips() {
    var counts = { open: 0, in_maintenance: 0, ready: 0, delivered: 0, all: state.rows.length };
    state.rows.forEach(function (r) {
      if (r.status === 'in_maintenance') { counts.in_maintenance++; counts.open++; }
      else if (r.status === 'ready') { counts.ready++; counts.open++; }
      else if (r.status === 'delivered') counts.delivered++;
    });
    var chips = [
      ['open', 'الشغّال'],
      ['in_maintenance', 'في الصيانة'],
      ['ready', 'جاهز للتسليم'],
      ['delivered', 'متسلّم'],
      ['all', 'الكل']
    ];
    $('#chips').innerHTML = chips.map(function (c) {
      return '<button class="chip' + (state.filter === c[0] ? ' on' : '') + '" data-filter="' + c[0] + '">' +
        c[1] + ' <b>' + (counts[c[0]] || 0) + '</b></button>';
    }).join('');
  }

  function cell(label, value, extraClass) {
    var v = value === null || value === undefined ? '' : String(value);
    var isEmpty = v === '' ? '1' : '0';
    return '<td data-label="' + esc(label) + '" data-empty="' + isEmpty + '"' +
      (extraClass ? ' class="' + extraClass + '"' : '') + '>' +
      (v === '' ? '<span class="dim">—</span>' : esc(v)) + '</td>';
  }

  function renderTable() {
    var rows = visibleRows();
    var body = $('#tbody');

    if (!rows.length) {
      body.innerHTML = '';
    } else {
      body.innerHTML = rows.map(function (r) {
        var c = r.customer || {};
        var st = STATUS[r.status] || STATUS.in_maintenance;
        var sig = r.recipient_signature
          ? '<td data-label="توقيع المستلم" data-empty="0"><img class="sig-thumb" alt="توقيع" src="' + esc(r.recipient_signature) + '"></td>'
          : '<td data-label="توقيع المستلم" data-empty="1"><span class="dim">—</span></td>';
        return '<tr tabindex="0" data-id="' + esc(r.id) + '">' +
          '<td class="cell-name" data-label="الاسم">' +
            '<span class="nm">' + esc(c.name || '—') + '</span>' +
            '<span class="meta"><span class="pill ' + st.cls + '">' + st.label + '</span></span>' +
          '</td>' +
          cell('رقم الحساب', c.account_no, 'num') +
          cell('رقم العداد', r.meter_no, 'num') +
          cell('قراءة الميكانيكي قبل', numText(r.reading_mech_before), 'num') +
          cell('قراءة الشاشة قبل', numText(r.reading_screen_before), 'num') +
          cell('رصيد العداد قبل', numText(r.balance_before), 'num') +
          cell('تاريخ الدخول', fmtDate(r.entry_date)) +
          cell('تليفون العميل', c.phone, 'num') +
          cell('تاريخ تركيب اللي', fmtDate(r.install_date)) +
          cell('العطل', r.fault) +
          cell('رقم القسيمة الخاصة بالرسوم', r.receipt_no, 'num') +
          cell('قراءة الميكانيكي بعد', numText(r.reading_mech_after), 'num') +
          cell('قراءة الشاشة بعد', numText(r.reading_screen_after), 'num') +
          cell('رصيد العداد بعد', numText(r.balance_after), 'num') +
          cell('المديونية', numText(r.debt), 'num') +
          cell('نوع العداد', r.meter_type) +
          sig +
          cell('رقم القومي', c.national_id, 'num') +
          cell('تاريخ الاستلام', fmtDate(r.delivered_at)) +
        '</tr>';
      }).join('');
    }

    $('#result-count').textContent = rows.length + ' إجراء معروض من ' + state.rows.length;
    renderEmpty(rows);
  }

  function renderEmpty(rows) {
    var box = $('#empty');
    var grid = $('#grid');
    if (grid) grid.style.display = state.rows.length ? '' : 'none';
    if (rows.length) { box.hidden = true; return; }
    box.hidden = false;
    var q = txt(state.q);
    if (q) {
      var canCreate = /\d/.test(q);
      box.innerHTML = '<h3>مفيش نتائج لـ «' + esc(q) + '»</h3>' +
        '<p>جرّب رقم الحساب أو الرقم القومي أو الموبايل أو اسم العميل.</p>' +
        (canCreate ? '<button class="btn primary" id="empty-new">إجراء جديد بالرقم ' + esc(q) + '</button>' : '');
    } else if (state.rows.length) {
      box.innerHTML = '<h3>مفيش إجراءات في الفلتر ده</h3><p>غيّر الفلتر من فوق.</p>';
    } else {
      box.innerHTML = '<h3>السجل لسه فاضي</h3><p>ابدأ بأول إجراء: سجّل بيانات العميل والعداد وقراءاته.</p>' +
        '<button class="btn primary" id="empty-new">إجراء جديد</button>';
    }
  }

  /* ---------------- drawer ---------------- */

  function openDrawer(id) {
    var r = findRow(id);
    if (!r) return;
    state.currentId = id;
    renderDrawerDetail(r);
    $('#drawer').classList.add('open');
    $('#scrim').classList.add('open');
    $('#drawer').setAttribute('aria-hidden', 'false');
  }

  function closeDrawer() {
    state.currentId = null;
    $('#drawer').classList.remove('open');
    $('#scrim').classList.remove('open');
    $('#drawer').setAttribute('aria-hidden', 'true');
  }

  function group(title, items) {
    var html = '<div class="dgroup"><h3>' + esc(title) + '</h3><div class="dgrid">';
    items.forEach(function (it) {
      var v = it[1];
      var shown = (v === null || v === undefined || v === '') ? '—' : String(v);
      html += '<div class="dfield' + (it[2] ? ' wide' : '') + '">' +
        '<span class="k">' + esc(it[0]) + '</span>' +
        '<span class="v">' + esc(shown) + '</span></div>';
    });
    return html + '</div></div>';
  }

  function renderDrawerDetail(r) {
    var c = r.customer || {};
    var st = STATUS[r.status] || STATUS.in_maintenance;

    $('#drawer-title').textContent = c.name || 'بدون اسم';
    $('#drawer-sub').innerHTML = 'حساب ' + esc(c.account_no || '—') +
      ' · <span class="pill ' + st.cls + '">' + st.label + '</span>' +
      (r.entry_date ? ' · دخل ' + esc(fmtDate(r.entry_date)) : '');

    var html = '';
    html += group('بيانات العميل', [
      ['الاسم', c.name],
      ['رقم الحساب', c.account_no],
      ['رقم القومي', c.national_id],
      ['تليفون العميل', c.phone]
    ]);
    html += group('العداد', [
      ['رقم العداد', r.meter_no],
      ['نوع العداد', r.meter_type]
    ]);
    html += group('الاستلام — قبل', [
      ['العطل', r.fault, true],
      ['تاريخ الدخول', fmtDate(r.entry_date)],
      ['تاريخ تركيب اللي', fmtDate(r.install_date)],
      ['قراءة الميكانيكي قبل', numText(r.reading_mech_before)],
      ['قراءة الشاشة قبل', numText(r.reading_screen_before)],
      ['رصيد العداد قبل', numText(r.balance_before)]
    ]);
    html += group('التسليم — بعد', [
      ['قراءة الميكانيكي بعد', numText(r.reading_mech_after)],
      ['قراءة الشاشة بعد', numText(r.reading_screen_after)],
      ['رصيد العداد بعد', numText(r.balance_after)],
      ['رقم القسيمة الخاصة بالرسوم', r.receipt_no],
      ['المديونية', numText(r.debt)],
      ['تاريخ الاستلام', fmtDate(r.delivered_at)]
    ]);
    html += '<div class="dgroup"><h3>توقيع المستلم</h3>' +
      (r.recipient_signature
        ? '<div class="sig-box"><img alt="توقيع المستلم" src="' + esc(r.recipient_signature) + '"></div>'
        : '<div class="hint">مفيش توقيع محفوظ لسه.</div>') +
      '</div>';

    $('#drawer-body').innerHTML = html;

    var main = '';
    if (r.status !== 'delivered') {
      main += '<button class="btn primary" data-act="deliver">تسليم العداد</button>';
    }
    if (r.status === 'in_maintenance') {
      main += '<button class="btn" data-act="ready">خلص الصيانة (جاهز للتسليم)</button>';
    }
    if (r.status === 'ready') {
      main += '<button class="btn" data-act="back">رجوع للصيانة</button>';
    }
    var sub = '<button class="btn sm" data-act="edit">تعديل بيانات الاستلام</button>' +
      '<button class="btn sm" data-act="print">طباعة السطر</button>' +
      '<span style="flex:1"></span>' +
      '<button class="btn sm danger" data-act="delete">حذف الإجراء</button>';
    $('#drawer-actions').innerHTML = '<div class="act-row">' + main + '</div>' +
      '<div class="act-row sub">' + sub + '</div>';
  }

  function renderDelivery(r) {
    var c = r.customer || {};
    $('#drawer-title').textContent = 'تسليم العداد';
    $('#drawer-sub').textContent = (c.name || '') + (c.account_no ? ' · حساب ' + c.account_no : '');

    var before = 'قبل: ميكانيكي <b>' + (numText(r.reading_mech_before) || '—') +
      '</b> · شاشة <b>' + (numText(r.reading_screen_before) || '—') +
      '</b> · رصيد <b>' + (numText(r.balance_before) || '—') + '</b>' +
      (r.meter_no ? ' · عداد <b>' + esc(r.meter_no) + '</b>' : '');

    $('#drawer-body').innerHTML =
      '<div class="before-strip">' + before + '</div>' +
      '<div class="section-title">بيانات التسليم</div>' +
      '<div class="grid2">' +
        fieldHtml('d-mech-a', 'قراءة الميكانيكي بعد', 'decimal', numText(r.reading_mech_after)) +
        fieldHtml('d-screen-a', 'قراءة الشاشة بعد', 'decimal', numText(r.reading_screen_after)) +
        fieldHtml('d-bal-a', 'رصيد العداد بعد', 'decimal', numText(r.balance_after)) +
        fieldHtml('d-debt', 'المديونية', 'decimal', numText(r.debt)) +
        fieldHtml('d-receipt', 'رقم القسيمة الخاصة بالرسوم', 'text', r.receipt_no || '') +
        fieldHtml('d-install', 'تاريخ تركيب اللي', 'date', r.install_date || '') +
        fieldHtml('d-delivered', 'تاريخ الاستلام', 'date', r.delivered_at || today()) +
      '</div>' +
      '<div class="section-title">توقيع المستلم</div>' +
      '<div class="sig-wrap"><canvas class="sigpad" id="d-sig"></canvas></div>' +
      '<div class="sig-tools">' +
        '<button class="btn sm" type="button" id="d-clear">مسح التوقيع</button>' +
        '<label class="btn sm" for="d-file" style="margin:0">رفع صورة توقيع</label>' +
        '<input id="d-file" type="file" accept="image/*" hidden>' +
        '<span class="hint">وقّع بالموس أو بالإصبع، أو ارفع صورة التوقيع.</span>' +
      '</div>';

    $('#drawer-actions').innerHTML =
      '<button class="btn primary" id="d-save">حفظ التسليم</button>' +
      '<button class="btn ghost" id="d-cancel">رجوع</button>';

    var pad = makeSigPad($('#d-sig'));
    if (r.recipient_signature) pad.loadDataUrl(r.recipient_signature);

    $('#d-clear').onclick = function () { pad.clear(); };
    $('#d-file').onchange = function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) pad.loadFile(f);
      e.target.value = '';
    };
    $('#d-cancel').onclick = function () { renderDrawerDetail(r); };
    $('#d-save').onclick = function () { saveDelivery(r, pad); };
  }

  function fieldHtml(id, label, type, value) {
    var inputMode = type === 'decimal' ? ' inputmode="decimal"' : '';
    var inputType = type === 'date' ? 'date' : 'text';
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label>' +
      '<input id="' + id + '" type="' + inputType + '"' + inputMode + ' value="' + esc(value || '') + '"></div>';
  }

  function saveDelivery(r, pad) {
    var sig = pad.value();
    var go = Promise.resolve(true);
    if (!sig && !r.recipient_signature) {
      go = ask({
        title: 'مفيش توقيع',
        text: 'انت لسه مضفتش توقيع المستلم. تحفظ التسليم من غير توقيع؟',
        ok: 'احفظ من غير توقيع'
      });
    }
    go.then(function (ok) {
      if (!ok) return;
      var payload = {
        id: r.id,
        customer_id: r.customer_id,
        meter_no: r.meter_no,
        meter_type: r.meter_type,
        fault: r.fault,
        entry_date: r.entry_date,
        install_date: $('#d-install').value || r.install_date || '',
        reading_mech_before: r.reading_mech_before,
        reading_screen_before: r.reading_screen_before,
        balance_before: r.balance_before,
        reading_mech_after: numOrNull($('#d-mech-a').value),
        reading_screen_after: numOrNull($('#d-screen-a').value),
        balance_after: numOrNull($('#d-bal-a').value),
        receipt_no: txt($('#d-receipt').value),
        debt: numOrNull($('#d-debt').value),
        delivered_at: $('#d-delivered').value || today(),
        recipient_signature: sig || r.recipient_signature || '',
        status: 'delivered'
      };
      return Store.saveProcedure(payload).then(function () {
        return load();
      }).then(function () {
        toast('تم تسجيل التسليم', 'ok');
        openDrawer(r.id);
      });
    }).catch(function (err) {
      toast((err && err.message) || 'حصل خطأ في الحفظ', 'err');
    });
  }

  /* ---------------- signature pad ---------------- */

  function makeSigPad(canvas) {
    var ctx = canvas.getContext('2d');
    var drawing = false;
    var dirty = false;
    var last = null;

    function paint() {
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#12242f';
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var img = dirty ? canvas.toDataURL('image/png') : null;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint();
      if (img) {
        var i = new Image();
        i.onload = function () { ctx.drawImage(i, 0, 0, rect.width, rect.height); };
        i.src = img;
      }
    }

    function pos(e) {
      var rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      drawing = true;
      last = pos(e);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(last.x + 0.2, last.y + 0.2);
      ctx.stroke();
      dirty = true;
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!drawing) return;
      var p = pos(e);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
    });

    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
      canvas.addEventListener(t, function () { drawing = false; });
    });

    resize();
    window.addEventListener('resize', resize);

    return {
      clear: function () {
        dirty = false;
        var rect = canvas.getBoundingClientRect();
        ctx.clearRect(0, 0, rect.width, rect.height);
      },
      value: function () { return dirty ? canvas.toDataURL('image/png') : null; },
      loadFile: function (file) {
        var reader = new FileReader();
        reader.onload = function () {
          var img = new Image();
          img.onload = function () {
            var rect = canvas.getBoundingClientRect();
            ctx.clearRect(0, 0, rect.width, rect.height);
            var scale = Math.min(rect.width / img.width, rect.height / img.height);
            var w = img.width * scale;
            var h = img.height * scale;
            ctx.drawImage(img, (rect.width - w) / 2, (rect.height - h) / 2, w, h);
            dirty = true;
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      },
      loadDataUrl: function (url) {
        var img = new Image();
        img.onload = function () {
          var rect = canvas.getBoundingClientRect();
          var scale = Math.min(rect.width / img.width, rect.height / img.height);
          var w = img.width * scale;
          var h = img.height * scale;
          ctx.drawImage(img, (rect.width - w) / 2, (rect.height - h) / 2, w, h);
          dirty = true;
        };
        img.src = url;
      }
    };
  }

  /* ---------------- modal form ---------------- */

  function openModal(row) {
    var c = row && row.customer ? row.customer : {};
    $('#modal-title').textContent = row ? 'تعديل إجراء' : 'إجراء جديد';
    $('#f-proc-id').value = row ? row.id : '';
    $('#f-cust-id').value = c.id || '';
    $('#f-account').value = c.account_no || '';
    $('#f-name').value = c.name || '';
    $('#f-national').value = c.national_id || '';
    $('#f-phone').value = c.phone || '';
    $('#f-meter').value = row ? (row.meter_no || '') : '';
    setMeterType(row ? row.meter_type : '');
    $('#f-entry').value = row ? (row.entry_date || '') : today();
    $('#f-install').value = row ? (row.install_date || '') : '';
    $('#f-fault').value = row ? (row.fault || '') : '';
    $('#f-mech-b').value = row ? numText(row.reading_mech_before) : '';
    $('#f-screen-b').value = row ? numText(row.reading_screen_before) : '';
    $('#f-bal-b').value = row ? numText(row.balance_before) : '';
    $('#cust-hint').hidden = true;
    $('#cust-hint').className = 'hint';
    $('#modal').hidden = false;
    setTimeout(function () { $('#f-account').focus(); }, 30);
  }

  function closeModal() {
    $('#modal').hidden = true;
  }

  function lookupAccount() {
    var acc = txt($('#f-account').value);
    if (!acc || $('#f-cust-id').value) return Promise.resolve();
    return Store.customerByAccount(acc).then(function (c) {
      if (!c) return;
      $('#f-cust-id').value = c.id;
      if (!$('#f-name').value) $('#f-name').value = c.name || '';
      if (!$('#f-national').value) $('#f-national').value = c.national_id || '';
      if (!$('#f-phone').value) $('#f-phone').value = c.phone || '';
      var last = sortedRows(state.rows.filter(function (r) { return r.customer_id === c.id; }))[0];
      if (last) {
        if (!$('#f-meter').value) $('#f-meter').value = last.meter_no || '';
        if (!meterTypeValue()) setMeterType(last.meter_type || '');
      }
      var hint = $('#cust-hint');
      hint.hidden = false;
      hint.className = 'hint ok';
      hint.textContent = 'عميل مسجل: ' + c.name + ' — بياناته اتجابت تلقائي. عنده ' +
        state.rows.filter(function (r) { return r.customer_id === c.id; }).length + ' إجراء قبله.';
    });
  }

  function submitForm(e) {
    e.preventDefault();
    if (state.busy) return;

    var procId = $('#f-proc-id').value;
    var account = txt($('#f-account').value);
    var name = txt($('#f-name').value);

    if (!account) { toast('رقم الحساب مطلوب', 'err'); $('#f-account').focus(); return; }
    if (!name) { toast('الاسم مطلوب', 'err'); $('#f-name').focus(); return; }

    state.busy = true;
    $('#modal-save').disabled = true;

    Store.saveCustomer({
      id: $('#f-cust-id').value || undefined,
      account_no: account,
      name: name,
      national_id: txt($('#f-national').value),
      phone: txt($('#f-phone').value)
    }).then(function (cust) {
      var payload = {
        id: procId || undefined,
        customer_id: cust.id,
        meter_no: txt($('#f-meter').value),
        meter_type: txt(meterTypeValue()),
        fault: txt($('#f-fault').value),
        entry_date: $('#f-entry').value || '',
        install_date: $('#f-install').value || '',
        reading_mech_before: numOrNull($('#f-mech-b').value),
        reading_screen_before: numOrNull($('#f-screen-b').value),
        balance_before: numOrNull($('#f-bal-b').value)
      };
      if (procId) {
        var existing = findRow(procId);
        if (existing) {
          payload.reading_mech_after = existing.reading_mech_after;
          payload.reading_screen_after = existing.reading_screen_after;
          payload.balance_after = existing.balance_after;
          payload.receipt_no = existing.receipt_no;
          payload.debt = existing.debt;
          payload.recipient_signature = existing.recipient_signature;
          payload.delivered_at = existing.delivered_at;
          payload.status = existing.status;
        }
      } else {
        payload.status = 'in_maintenance';
      }
      return Store.saveProcedure(payload);
    }).then(function (saved) {
      closeModal();
      return load().then(function () {
        toast(procId ? 'تم تعديل الإجراء' : 'تم حفظ الإجراء', 'ok');
        openDrawer(saved.id);
      });
    }).catch(function (err) {
      toast((err && err.message) || 'حصل خطأ في الحفظ', 'err');
    }).then(function () {
      state.busy = false;
      $('#modal-save').disabled = false;
    });
  }

  /* ---------------- backup ---------------- */

  function downloadJson(obj, filename) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  function doExport() {
    return Store.exportAll().then(function (data) {
      var d = new Date();
      var stamp = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
        '-' + pad2(d.getHours()) + pad2(d.getMinutes());
      downloadJson(data, 'water-meters-backup-' + stamp + '.json');
      var iso = new Date().toISOString();
      return Store.setMeta('last_backup_at', iso).then(function () {
        state.lastBackup = iso;
        updateBackupUI();
        toast('تم تنزيل النسخة: ' + data.procedures.length + ' إجراء و ' + data.customers.length + ' عميل', 'ok');
      });
    }).catch(function (err) {
      toast((err && err.message) || 'مش قادر أعمل النسخة', 'err');
    });
  }

  function doImport(file, mode) {
    return file.text().then(function (text) {
      var data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        toast('الملف ده مش ملف JSON صالح', 'err');
        return;
      }
      var msg = mode === 'replace'
        ? 'هيتم مسح كل اللي على الجهاز واستبداله بمحتوى الملف. متأكد؟'
        : 'هيتم دمج محتوى الملف مع اللي عندك: نفس رقم الحساب بيتحدّث، والباقي بيتضاف.';
      return ask({
        title: mode === 'replace' ? 'استرجاع كامل' : 'استرجاع نسخة',
        text: msg,
        ok: mode === 'replace' ? 'امسح واسترجع' : 'ادمج',
        danger: mode === 'replace'
      }).then(function (ok) {
        if (!ok) return;
        return Store.importAll(data, mode).then(function (res) {
          return load().then(function () {
            toast('تم الاسترجاع: ' + res.customers + ' عميل جديد و ' + res.procedures + ' إجراء', 'ok');
          });
        });
      });
    }).catch(function (err) {
      toast((err && err.message) || 'مش قادر أقرا الملف', 'err');
    });
  }

  function updateBackupUI() {
    var note = $('#backup-note');
    var banner = $('#backup-banner');
    var text = $('#backup-banner-text');
    var last = state.lastBackup ? new Date(state.lastBackup) : null;

    if (!last || isNaN(last.getTime())) {
      note.textContent = 'لسه معملتش نسخة احتياطية.';
      banner.hidden = false;
      text.textContent = 'لسه معملتش نسخة احتياطية. السجل محفوظ على الجهاز ده بس — لو الجهاز باظ أو اتمسح تاريخ المتصفح، مش هيرجع. اعمل نسخة واحفظها.';
      return;
    }

    note.textContent = 'آخر نسخة: ' + fmtDateTime(last);
    var days = Math.floor((Date.now() - last.getTime()) / 86400000);
    if (days >= 7) {
      banner.hidden = false;
      text.textContent = 'آخر نسخة احتياطية من ' + days + ' يوم. اعمل نسخة دلوقتي عشان السجل يبقى في أمان.';
    } else {
      banner.hidden = true;
    }
  }

  /* ---------------- events ---------------- */

  function bindEvents() {
    var onSearch = debounce(function () {
      state.q = $('#search').value;
      renderTable();
    }, 90);
    $('#search').addEventListener('input', onSearch);
    $('#search').addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { $('#search').value = ''; state.q = ''; renderTable(); }
      if (e.key === 'Enter') {
        var rows = visibleRows();
        if (rows.length) openDrawer(rows[0].id);
      }
    });

    $('#chips').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-filter]');
      if (!btn) return;
      state.filter = btn.getAttribute('data-filter');
      renderChips();
      renderTable();
    });

    $('#tbody').addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-id]');
      if (tr) openDrawer(tr.getAttribute('data-id'));
    });
    $('#tbody').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var tr = e.target.closest('tr[data-id]');
      if (tr) openDrawer(tr.getAttribute('data-id'));
    });

    $('#empty').addEventListener('click', function (e) {
      if (e.target.id !== 'empty-new') return;
      openModal(null);
      var q = txt(state.q);
      if (/^\d+$/.test(q)) {
        $('#f-account').value = q;
        lookupAccount();
      }
    });

    $('#btn-new').addEventListener('click', function () { openModal(null); });
    $('#btn-sheet').addEventListener('click', function () {
      window.open('print.html', '_blank');
    });

    $('#modal-x').addEventListener('click', closeModal);
    $('#modal-cancel').addEventListener('click', closeModal);
    $('#f-mtype-toggle').addEventListener('click', toggleMeterTypeFree);
    $('#proc-form').addEventListener('submit', submitForm);
    $('#f-account').addEventListener('blur', lookupAccount);

    $('#drawer-close').addEventListener('click', closeDrawer);
    $('#scrim').addEventListener('click', closeDrawer);

    $('#drawer-actions').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var r = findRow(state.currentId);
      if (!r) return;
      var act = btn.getAttribute('data-act');

      if (act === 'deliver') renderDelivery(r);

      if (act === 'ready') {
        Store.saveProcedure(Object.assign({}, r, { status: 'ready' })).then(function () {
          return load();
        }).then(function () {
          toast('العداد بقى جاهز للتسليم', 'ok');
          openDrawer(r.id);
        });
      }

      if (act === 'back') {
        Store.saveProcedure(Object.assign({}, r, { status: 'in_maintenance' })).then(function () {
          return load();
        }).then(function () {
          openDrawer(r.id);
        });
      }

      if (act === 'edit') openModal(r);

      if (act === 'print') {
        window.open('print.html?pid=' + encodeURIComponent(r.id), '_blank');
      }

      if (act === 'delete') {
        ask({
          title: 'حذف الإجراء',
          text: 'هيتحذف الإجراء ده بكل بياناته وتوقيعه. مش هينفع ترجعه.',
          ok: 'احذف',
          danger: true
        }).then(function (ok) {
          if (!ok) return;
          var customerId = r.customer_id;
          Store.deleteProcedure(r.id)
            .then(function () { return Store.deleteCustomerIfEmpty(customerId); })
            .then(function () { closeDrawer(); return load(); })
            .then(function () { toast('تم حذف الإجراء', 'ok'); });
        });
      }
    });

    $('#btn-backup').addEventListener('click', function (e) {
      e.stopPropagation();
      var m = $('#backup-menu');
      m.hidden = !m.hidden;
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.menu')) $('#backup-menu').hidden = true;
    });
    $('#btn-export').addEventListener('click', function () {
      $('#backup-menu').hidden = true;
      doExport();
    });
    $('#btn-import').addEventListener('click', function () {
      $('#backup-menu').hidden = true;
      $('#import-file').dataset.mode = 'merge';
      $('#import-file').click();
    });
    $('#btn-import-replace').addEventListener('click', function () {
      $('#backup-menu').hidden = true;
      $('#import-file').dataset.mode = 'replace';
      $('#import-file').click();
    });
    $('#banner-export').addEventListener('click', doExport);
    $('#import-file').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      var mode = e.target.dataset.mode || 'merge';
      e.target.value = '';
      if (f) doImport(f, mode);
    });

    if ($('#login-form')) {
      $('#login-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var err = $('#login-err');
        err.hidden = true;
        $('#login-btn').disabled = true;
        Store.signIn($('#login-email').value, $('#login-pass').value).then(function () {
          $('#login-pass').value = '';
          hideLogin();
          return startData();
        }).catch(function (e2) {
          err.textContent = (e2 && e2.message) || 'مش قادر أدخل';
          err.hidden = false;
        }).then(function () { $('#login-btn').disabled = false; });
      });
    }

    if ($('#btn-logout')) {
      $('#btn-logout').addEventListener('click', function () {
        $('#backup-menu').hidden = true;
        Store.signOut().then(function () { location.reload(); });
      });
    }

    $('#btn-density').addEventListener('click', function () {
      var wrap = $('.tablewrap');
      wrap.classList.toggle('comfort');
      var comfort = wrap.classList.contains('comfort');
      try { localStorage.setItem('wm_density', comfort ? 'comfort' : 'compact'); } catch (err) {}
    });

    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (e.key === 'Escape') {
        if (!$('#modal').hidden) closeModal();
        else if ($('#drawer').classList.contains('open')) closeDrawer();
        return;
      }
      if (e.key === '/' && !typing) {
        e.preventDefault();
        $('#search').focus();
      }
    });
  }

  /* ---------------- boot ---------------- */

  function showLogin() {
    if (!$('#auth')) return;
    $('#auth').hidden = false;
    setTimeout(function () { $('#login-email').focus(); }, 80);
  }

  function hideLogin() {
    if ($('#auth')) $('#auth').hidden = true;
  }

  function startData() {
    return Store.getMeta('last_backup_at', '').then(function (last) {
      state.lastBackup = last || '';
      updateBackupUI();
      return load();
    });
  }

  function boot() {
    bindEvents();

    try {
      if (localStorage.getItem('wm_density') === 'comfort') $('.tablewrap').classList.add('comfort');
    } catch (err) {}

    if (!Store.configured()) {
      document.body.insertAdjacentHTML('afterbegin',
        '<div class="banner warn" style="display:flex">ملف config.js مش موجود أو القيم جواه ناقصة. ارفعه مع باقي الملفات.</div>');
      return;
    }

    Store.init()
      .then(function () { return Store.session(); })
      .then(function (s) {
        if (!s) { showLogin(); return null; }
        hideLogin();
        return startData();
      })
      .catch(function (err) {
        toast((err && err.message) || 'مش قادر أفتح قاعدة البيانات', 'err');
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
