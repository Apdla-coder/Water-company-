/* سجل عدادات المياه - طبقة التخزين (Supabase)
   الواجهة بتتكلم مع store بس. لو احتجنا نغيّر مصدر البيانات بعدين، الملف ده لوحده هو اللي يتغيّر. */
(function (global) {
  'use strict';

  var URL_KEY = 'wm_supabase_url';
  var KEY_KEY = 'wm_supabase_key';
  var client = null;

  function readConfig() {
    var cfg = global.WM_CONFIG || {};
    var url = String(cfg.SUPABASE_URL || '').trim();
    var key = String(cfg.SUPABASE_ANON_KEY || '').trim();
    try {
      if (!url) url = global.localStorage.getItem(URL_KEY) || '';
      if (!key) key = global.localStorage.getItem(KEY_KEY) || '';
    } catch (e) {}
    if (url.indexOf('PUT_') === 0) url = '';
    if (key.indexOf('PUT_') === 0) key = '';
    return { url: url.replace(/\/+$/, ''), key: key };
  }

  function configured() {
    var c = readConfig();
    return !!(c.url && c.key);
  }

  function saveConfig(url, key) {
    url = String(url || '').trim().replace(/\/+$/, '');
    key = String(key || '').trim();
    if (!/^https:\/\/[^\s]+$/i.test(url)) throw new Error('لينك المشروع لازم يبدأ بـ https://');
    if (key.length < 40) throw new Error('المفتاح شكله ناقص، انسخه كامل');
    global.localStorage.setItem(URL_KEY, url);
    global.localStorage.setItem(KEY_KEY, key);
    client = null;
    return true;
  }

  function clearConfig() {
    try {
      global.localStorage.removeItem(URL_KEY);
      global.localStorage.removeItem(KEY_KEY);
    } catch (e) {}
    client = null;
  }

  function mkErr(message, code) {
    var e = new Error(message);
    e.code = code || '';
    return e;
  }

  function init() {
    if (!configured()) return Promise.reject(mkErr('محتاج تدخل لينك المشروع والمفتاح', 'CONFIG'));
    if (!global.supabase) return Promise.reject(mkErr('مكتبة الاتصال مش حملت، اتأكد من النت وحدّث الصفحة', 'LIB'));
    if (!client) {
      var c = readConfig();
      client = global.supabase.createClient(c.url, c.key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
    }
    return Promise.resolve(true);
  }

  function fail(res) {
    var e = res && res.error;
    var code = (e && (e.code || e.status)) || '';
    var msg = (e && e.message) || 'مشكلة في الاتصال';
    if (code === '23505') msg = 'رقم الحساب ده مسجل بالفعل لعميل تاني';
    if (code === '42501' || code === 'PGRST301' || code === 401 || code === '401') msg = 'الجلسة انتهت أو مفيش صلاحية. سجّل دخول تاني.';
    if (code === 'PGRST116') msg = 'السطر مش موجود';
    if (!navigator.onLine) msg = 'الجهاز مش متصل بالنت';
    return mkErr(msg, String(code));
  }

  function run(builder) {
    return builder.then(function (res) {
      if (res.error) throw fail(res);
      return res.data;
    });
  }

  function auth() { return client.auth; }

  function session() {
    return auth().getSession().then(function (res) {
      return (res && res.data && res.data.session) || null;
    }).catch(function () { return null; });
  }

  function signIn(email, password) {
    return auth().signInWithPassword({ email: String(email || '').trim(), password: String(password || '') })
      .then(function (res) {
        if (res.error) {
          var code = res.error.code || res.error.status;
          if (code === 'invalid_credentials' || code === 400) {
            throw mkErr('الإيميل أو الباسورد مش مظبوط', 'invalid_credentials');
          }
          if (code === 'email_not_confirmed') {
            throw mkErr('الإيميل محتاج تأكيد. من Supabase: Authentication → Users → اعمل المستخدم تاني واختار Auto Confirm.', 'email_not_confirmed');
          }
          throw mkErr(res.error.message || 'مش قادر أدخل', String(code || ''));
        }
        return res.data.session;
      });
  }

  function signOut() {
    return auth().signOut().catch(function () {});
  }

  function allCustomers() {
    return run(client.from('wm_customers').select('*').order('account_no', { ascending: true }).limit(5000));
  }

  function allProcedures() {
    return run(client.from('wm_procedures').select('*').order('created_at', { ascending: false }).limit(5000));
  }

  function customerByAccount(accountNo) {
    var acc = String(accountNo == null ? '' : accountNo).trim();
    if (!acc) return Promise.resolve(null);
    return run(client.from('wm_customers').select('*').eq('account_no', acc).limit(1))
      .then(function (rows) { return (rows && rows[0]) || null; });
  }

  function saveCustomer(data) {
    var rec = {
      name: String(data.name || '').trim(),
      account_no: String(data.account_no || '').trim(),
      national_id: String(data.national_id || '').trim(),
      phone: String(data.phone || '').trim()
    };
    if (data.id) {
      return run(client.from('wm_customers').update(rec).eq('id', data.id).select().single());
    }
    return customerByAccount(rec.account_no).then(function (existing) {
      if (existing) {
        return run(client.from('wm_customers').update(rec).eq('id', existing.id).select().single());
      }
      return run(client.from('wm_customers').insert(rec).select().single());
    });
  }

  function num(v) { return (v === undefined || v === null || v === '') ? null : v; }

  function procedureRecord(data) {
    return {
      customer_id: data.customer_id,
      meter_no: data.meter_no || '',
      meter_type: data.meter_type || '',
      fault: data.fault || '',
      entry_date: data.entry_date || null,
      install_date: data.install_date || null,
      reading_mech_before: num(data.reading_mech_before),
      reading_screen_before: num(data.reading_screen_before),
      balance_before: num(data.balance_before),
      reading_mech_after: num(data.reading_mech_after),
      reading_screen_after: num(data.reading_screen_after),
      balance_after: num(data.balance_after),
      receipt_no: data.receipt_no || '',
      debt: num(data.debt),
      recipient_signature: data.recipient_signature || '',
      delivered_at: data.delivered_at || null,
      status: data.status || 'in_maintenance'
    };
  }

  function saveProcedure(data) {
    var rec = procedureRecord(data);
    if (data.id) {
      return run(client.from('wm_procedures').update(rec).eq('id', data.id).select().single());
    }
    return run(client.from('wm_procedures').insert(rec).select().single());
  }

  function deleteProcedure(id) {
    return run(client.from('wm_procedures').delete().eq('id', id).select('id'));
  }

  function deleteCustomerIfEmpty(customerId) {
    return client.from('wm_procedures').select('id', { count: 'exact', head: true }).eq('customer_id', customerId)
      .then(function (res) {
        if (res.error) throw fail(res);
        if ((res.count || 0) > 0) return false;
        return run(client.from('wm_customers').delete().eq('id', customerId).select('id')).then(function () { return true; });
      });
  }

  function getMeta(key, fallback) {
    try {
      var v = global.localStorage.getItem('wm_meta_' + key);
      return Promise.resolve(v === null ? (fallback === undefined ? null : fallback) : v);
    } catch (e) {
      return Promise.resolve(fallback === undefined ? null : fallback);
    }
  }

  function setMeta(key, value) {
    try { global.localStorage.setItem('wm_meta_' + key, value); } catch (e) {}
    return Promise.resolve(true);
  }

  function exportAll() {
    return Promise.all([allCustomers(), allProcedures()]).then(function (res) {
      return {
        app: 'water-meters-register',
        version: 2,
        exported_at: new Date().toISOString(),
        customers: res[0],
        procedures: res[1]
      };
    });
  }

  function chunk(arr, size) {
    var out = [];
    for (var i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
  }

  function importAll(payload, mode) {
    if (!payload || !Array.isArray(payload.customers) || !Array.isArray(payload.procedures)) {
      return Promise.reject(mkErr('الملف ده مش نسخة احتياطية صالحة'));
    }
    var counters = { customers: 0, procedures: 0, updated: 0 };
    var idMap = {};
    var chain = Promise.resolve();

    if (mode === 'replace') {
      chain = chain
        .then(function () { return run(client.from('wm_procedures').delete().neq('id', '00000000-0000-0000-0000-000000000000').select('id')); })
        .then(function () { return run(client.from('wm_customers').delete().neq('id', '00000000-0000-0000-0000-000000000000').select('id')); });
    }

    payload.customers.forEach(function (inc) {
      chain = chain.then(function () {
        if (!inc) return null;
        var rec = {
          name: String(inc.name || '').trim(),
          account_no: String(inc.account_no || '').trim(),
          national_id: String(inc.national_id || '').trim(),
          phone: String(inc.phone || '').trim()
        };
        return customerByAccount(rec.account_no).then(function (existing) {
          if (existing) {
            idMap[inc.id] = existing.id;
            counters.updated++;
            return run(client.from('wm_customers').update(rec).eq('id', existing.id).select('id'));
          }
          var insert = { id: inc.id || undefined };
          for (var k in rec) if (Object.prototype.hasOwnProperty.call(rec, k)) insert[k] = rec[k];
          counters.customers++;
          return run(client.from('wm_customers').insert(insert).select('id')).then(function (rows) {
            idMap[inc.id] = rows[0].id;
            return rows;
          });
        });
      });
    });

    chain = chain.then(function () {
      var procs = payload.procedures.map(function (p) {
        if (!p) return null;
        var cid = idMap[p.customer_id] || p.customer_id;
        if (!cid) return null;
        var rec = procedureRecord(p);
        rec.customer_id = cid;
        rec.id = p.id || undefined;
        return rec;
      }).filter(Boolean);

      counters.procedures = procs.length;
      var batches = chunk(procs, 40);
      var c2 = Promise.resolve();
      batches.forEach(function (batch) {
        c2 = c2.then(function () {
          return run(client.from('wm_procedures').upsert(batch, { onConflict: 'id' }).select('id'));
        });
      });
      return c2;
    });

    return chain.then(function () { return counters; });
  }

  function stats() {
    return Promise.all([allCustomers(), allProcedures()]).then(function (res) {
      var p = res[1];
      return {
        customers: res[0].length,
        procedures: p.length,
        in_maintenance: p.filter(function (x) { return x.status === 'in_maintenance'; }).length,
        ready: p.filter(function (x) { return x.status === 'ready'; }).length,
        delivered: p.filter(function (x) { return x.status === 'delivered'; }).length
      };
    });
  }

  global.WMStore = {
    configured: configured,
    config: readConfig,
    saveConfig: saveConfig,
    clearConfig: clearConfig,
    init: init,
    session: session,
    signIn: signIn,
    signOut: signOut,
    allCustomers: allCustomers,
    allProcedures: allProcedures,
    customerByAccount: customerByAccount,
    saveCustomer: saveCustomer,
    saveProcedure: saveProcedure,
    deleteProcedure: deleteProcedure,
    deleteCustomerIfEmpty: deleteCustomerIfEmpty,
    getMeta: getMeta,
    setMeta: setMeta,
    exportAll: exportAll,
    importAll: importAll,
    stats: stats
  };
})(window);
