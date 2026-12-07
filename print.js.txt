/* كشف عدادات المياه - صفحة الطباعة */
(function () {
  'use strict';

  var Store = window.WMStore;
  var ROWS = [];
  var singleId = '';

  var $ = function (s, r) { return (r || document).querySelector(s); };

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var AR = '٠١٢٣٤٥٦٧٨٩';
  function toLatin(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/[٠-٩]/g, function (d) { return String(AR.indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); });
  }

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

  function numText(v) {
    return (v === null || v === undefined || v === '') ? '' : String(v);
  }

  function rowDate(r) {
    return r.entry_date || String(r.created_at || '').slice(0, 10);
  }

  function matches(r, q) {
    var needle = toLatin(q).toLowerCase().replace(/\s+/g, '');
    if (!needle) return true;
    var c = r.customer || {};
    var fields = [c.name, c.account_no, c.national_id, c.phone, r.meter_no, r.fault, r.receipt_no, r.meter_type];
    for (var i = 0; i < fields.length; i++) {
      var v = toLatin(fields[i] || '').toLowerCase().replace(/\s+/g, '');
      if (v && v.indexOf(needle) >= 0) return true;
    }
    return false;
  }

  function filtered() {
    var from = $('#from').value;
    var to = $('#to').value;
    var st = $('#status').value;
    var q = $('#q').value;
    return ROWS.filter(function (r) {
      var d = rowDate(r);
      if (from && d && d < from) return false;
      if (to && d && d > to) return false;
      if (st !== 'all' && r.status !== st) return false;
      return matches(r, q);
    }).sort(function (a, b) {
      var ad = rowDate(a), bd = rowDate(b);
      if (ad !== bd) {
        if (!ad) return 1;
        if (!bd) return -1;
        return ad < bd ? 1 : -1;
      }
      return String(a.created_at || '').localeCompare(String(b.created_at || ''));
    });
  }

  function cell(value, cls) {
    var v = value === null || value === undefined ? '' : String(value);
    return '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + (v ? esc(v) : '') + '</td>';
  }

  function render() {
    var rows = filtered();
    var html = rows.map(function (r) {
      var c = r.customer || {};
      var sig = r.recipient_signature
        ? '<td><img class="sig" alt="" src="' + esc(r.recipient_signature) + '"></td>'
        : '<td></td>';
      return '<tr>' +
        cell(c.name, 'txt') +
        cell(c.account_no, 'num') +
        cell(r.meter_no, 'num') +
        cell(numText(r.reading_mech_before), 'num') +
        cell(numText(r.reading_screen_before), 'num') +
        cell(numText(r.balance_before), 'num') +
        cell(fmtDate(r.entry_date), 'num') +
        cell(c.phone, 'num') +
        cell(fmtDate(r.install_date), 'num') +
        cell(r.fault, 'txt') +
        cell(r.receipt_no, 'num') +
        cell(numText(r.reading_mech_after), 'num') +
        cell(numText(r.reading_screen_after), 'num') +
        cell(numText(r.balance_after), 'num') +
        cell(numText(r.debt), 'num') +
        cell(r.meter_type) +
        sig +
        cell(c.national_id, 'num') +
        cell(fmtDate(r.delivered_at), 'num') +
      '</tr>';
    }).join('');

    $('#rows').innerHTML = html;

    var empty = $('#empty');
    if (!rows.length) {
      empty.hidden = false;
      empty.textContent = ROWS.length ? 'مفيش صفوف في المدى ده.' : 'السجل لسه فاضي. سجّل أول إجراء من صفحة السجل.';
    } else {
      empty.hidden = true;
    }

    var from = $('#from').value;
    var to = $('#to').value;
    var range = singleId
      ? 'سطر واحد'
      : ('من ' + (from ? fmtDate(from) : 'البداية') + ' إلى ' + (to ? fmtDate(to) : 'النهاية'));
    $('#range-text').textContent = range + ' · عدد الصفوف: ' + rows.length;
    var d = new Date();
    $('#meta-text').innerHTML = 'تاريخ الطباعة: ' + fmtDate(today()) + ' — ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) +
      '<br>سجل عدادات المياه — الصيانة والتسليم';
  }

  function csv() {
    var rows = filtered();
    var head = ['الاسم', 'رقم الحساب', 'رقم العداد', 'قراءة الميكانيكي قبل', 'قراءة الشاشة قبل',
      'رصيد العداد قبل', 'تاريخ الدخول', 'تليفون العميل', 'تاريخ تركيب اللي', 'العطل',
      'رقم القسيمة الخاصة بالرسوم', 'قراءة الميكانيكي بعد', 'قراءة الشاشة بعد', 'رصيد العداد بعد',
      'المديونية', 'نوع العداد', 'توقيع المستلم', 'رقم القومي', 'تاريخ الاستلام'];

    function q(v) {
      var s = String(v === null || v === undefined ? '' : v).replace(/"/g, '""');
      return '"' + s + '"';
    }

    var lines = [head.map(q).join(',')];
    rows.forEach(function (r) {
      var c = r.customer || {};
      lines.push([
        c.name, c.account_no, r.meter_no,
        numText(r.reading_mech_before), numText(r.reading_screen_before), numText(r.balance_before),
        fmtDate(r.entry_date), c.phone, fmtDate(r.install_date), r.fault, r.receipt_no,
        numText(r.reading_mech_after), numText(r.reading_screen_after), numText(r.balance_after),
        numText(r.debt), r.meter_type,
        r.recipient_signature ? 'موقّع' : '',
        c.national_id, fmtDate(r.delivered_at)
      ].map(q).join(','));
    });

    var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'water-meters-sheet-' + today() + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function notice(msg) {
    var box = $('#empty');
    box.hidden = false;
    box.innerHTML = '<div style="max-width:520px;margin:0 auto">' + esc(msg) +
      '<div style="margin-top:14px"><a class="btn primary" href="index.html">افتح صفحة السجل</a></div></div>';
  }

  function init() {
    var params = new URLSearchParams(location.search);
    singleId = params.get('pid') || '';

    var d = new Date();
    $('#from').value = singleId ? '' : (d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-01');
    $('#to').value = singleId ? '' : today();

    ['from', 'to', 'status'].forEach(function (id) {
      $('#' + id).addEventListener('change', render);
    });
    $('#q').addEventListener('input', render);
    $('#btn-print').addEventListener('click', function () { window.print(); });
    $('#btn-csv').addEventListener('click', csv);
    $('#btn-back').addEventListener('click', function () {
      if (window.history.length > 1) window.history.back();
      else window.location.href = 'index.html';
    });

    if (!Store.configured()) {
      notice('لسه مظبطتش لينك المشروع والمفتاح. افتح صفحة السجل الأول واضغط حفظ.');
      return;
    }

    Store.init().then(function () {
      return Store.session();
    }).then(function (s) {
      if (!s) {
        notice('سجّل دخولك من صفحة السجل الأول، وبعدين ارجع للكشف.');
        return null;
      }
      return Promise.all([Store.allCustomers(), Store.allProcedures()]).then(function (res) {
      var byId = {};
      res[0].forEach(function (c) { byId[c.id] = c; });
      ROWS = res[1].map(function (p) {
        var copy = {};
        for (var k in p) { if (Object.prototype.hasOwnProperty.call(p, k)) copy[k] = p[k]; }
        copy.customer = byId[p.customer_id] || null;
        return copy;
      });

        if (singleId) {
          ROWS = ROWS.filter(function (r) { return r.id === singleId; });
          ['from', 'to', 'status', 'q'].forEach(function (id) { $('#' + id).disabled = true; });
          $('.brand').textContent = '💧 كشف عدادات المياه — سطر واحد';
        }
        render();
        if (singleId) setTimeout(function () { window.print(); }, 500);
        return true;
      });
    }).catch(function (err) {
      notice('مش قادر أجيب البيانات: ' + ((err && err.message) || ''));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
