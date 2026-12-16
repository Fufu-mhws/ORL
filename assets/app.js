/* Fiches ORL : figures stockées localement (IndexedDB), import du pack zip, recherche, hors ligne. */
(function () {
  'use strict';
  var ROOT = document.body.getAttribute('data-root') || './';
  var DB_NAME = 'fiches-orl', STORE = 'figs';

  function openDB() {
    return new Promise(function (res, rej) {
      var rq = indexedDB.open(DB_NAME, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(STORE); };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  function tx(db, mode) { return db.transaction(STORE, mode).objectStore(STORE); }
  function getFig(db, key) {
    return new Promise(function (res) {
      var r = tx(db, 'readonly').get(key);
      r.onsuccess = function () { res(r.result || null); };
      r.onerror = function () { res(null); };
    });
  }
  function countFigs(db) {
    return new Promise(function (res) {
      var r = tx(db, 'readonly').count();
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { res(0); };
    });
  }
  function putMany(db, entries) {
    return new Promise(function (res, rej) {
      var t = db.transaction(STORE, 'readwrite'), s = t.objectStore(STORE);
      entries.forEach(function (e) { s.put(e[1], e[0]); });
      t.oncomplete = function () { res(entries.length); };
      t.onerror = function () { rej(t.error); };
    });
  }

  // « fig-1-03.jpg » -> « 1-3 » ; « fig-15-02a.jpg » -> « 15-2a »
  function keyFromName(name) {
    var m = /fig-(\d+)-(\d+)([a-z]?)\.(jpe?g|png|webp)$/i.exec(name);
    return m ? (parseInt(m[1], 10) + '-' + parseInt(m[2], 10) + m[3].toLowerCase()) : null;
  }

  // Lecture minimale d'un zip (entrées stockées ou deflate)
  async function readZip(file) {
    var buf = await file.arrayBuffer(), dv = new DataView(buf), u8 = new Uint8Array(buf);
    var eocd = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('fichier zip illisible');
    var n = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true), out = [];
    var dec = new TextDecoder();
    for (var k = 0; k < n; k++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      var method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true);
      var nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
      var loc = dv.getUint32(off + 42, true);
      var name = dec.decode(u8.subarray(off + 46, off + 46 + nlen));
      off += 46 + nlen + elen + clen;
      var key = keyFromName(name);
      if (!key) continue;
      var start = loc + 30 + dv.getUint16(loc + 26, true) + dv.getUint16(loc + 28, true);
      var data = u8.slice(start, start + csize), blob;
      if (method === 0) blob = new Blob([data], { type: 'image/jpeg' });
      else if (method === 8 && 'DecompressionStream' in window) {
        var ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        blob = new Blob([await new Response(ds).arrayBuffer()], { type: 'image/jpeg' });
      } else continue;
      out.push([key, blob]);
    }
    return out;
  }

  async function loadFigures(db) {
    var imgs = document.querySelectorAll('img[data-fig]'), missing = 0;
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i], blob = await getFig(db, img.getAttribute('data-fig'));
      if (blob) { img.src = URL.createObjectURL(blob); img.closest('figure').classList.add('ok'); }
      else { img.closest('figure').classList.add('missing'); missing++; }
    }
    var st = document.querySelector('.figstatus');
    if (st && missing) {
      st.hidden = false;
      st.innerHTML = missing + ' figure(s) non installée(s) sur ce téléphone. <a href="' + ROOT + 'index.html">Importer le pack depuis l’accueil</a>.';
    }
  }

  async function initIndex(db) {
    var cnt = document.getElementById('figcount'), msg = document.getElementById('figmsg');
    var panel = document.getElementById('figpanel'), notice = document.getElementById('fignotice');
    var total = parseInt((panel && panel.getAttribute('data-total')) || '0', 10);
    async function refresh() {
      var n = await countFigs(db), complete = total > 0 && n >= total;
      cnt.textContent = complete ? 'Figures du livre : ' + n + ' installées' : 'Figures du livre : ' + n + ' / ' + total + ' installées';
      if (notice) notice.hidden = complete;
      if (panel) { panel.classList.toggle('complete', complete); if (!complete && n === 0) panel.open = true; }
    }
    var go = document.getElementById('figgo');
    if (go) go.addEventListener('click', function () { if (panel) panel.open = true; });
    refresh();
    document.getElementById('figfile').addEventListener('change', async function (ev) {
      var files = Array.prototype.slice.call(ev.target.files || []), total = 0;
      msg.textContent = 'Import en cours…';
      try {
        for (var i = 0; i < files.length; i++) {
          var entries = await readZip(files[i]);
          total += await putMany(db, entries);
        }
        if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) {} }
        msg.textContent = total + ' figures importées.';
      } catch (e) {
        msg.textContent = 'Échec de l’import : ' + e.message;
      }
      ev.target.value = '';
      refresh();
    });
    var clr = document.getElementById('figclear');
    if (clr) clr.addEventListener('click', async function () {
      if (!window.confirm('Effacer toutes les figures stockées sur ce téléphone ?')) return;
      await new Promise(function (r) { var t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).clear(); t.oncomplete = r; });
      msg.textContent = 'Figures effacées.'; refresh();
    });
    initSearch();
  }

  function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function initSearch() {
    var q = document.getElementById('q'), res = document.getElementById('results'), docs = null;
    if (!q) return;
    q.addEventListener('input', async function () {
      var v = norm(q.value.trim());
      if (v.length < 2) { res.hidden = true; res.innerHTML = ''; return; }
      if (!docs) {
        try { docs = await (await fetch(ROOT + 'assets/search.json')).json(); } catch (e) { docs = []; }
        docs.forEach(function (d) { d.n = norm(d.t + ' ' + d.x); });
      }
      var hits = docs.filter(function (d) { return d.n.indexOf(v) >= 0; }).slice(0, 30);
      res.innerHTML = hits.map(function (d) {
        var p = d.n.indexOf(v), a = Math.max(0, p - 60);
        var snip = d.x.substr(a, 160);
        return '<li><a href="' + ROOT + 'chapitres/ch' + String(d.c).padStart(2, '0') + '.html#' + d.id + '"><b>Ch. ' + d.c + ' · ' + d.t + '</b><span>' + (a ? '…' : '') + snip.replace(/</g, '&lt;') + '…</span></a></li>';
      }).join('') || '<li class="none">Aucun résultat</li>';
      res.hidden = false;
    });
  }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register(ROOT + 'sw.js').catch(function () {});
  }

  openDB().then(function (db) {
    if (document.body.classList.contains('index')) initIndex(db);
    else loadFigures(db);
  }).catch(function () {
    var st = document.querySelector('.figstatus');
    if (st) { st.hidden = false; st.textContent = 'Stockage local indisponible : figures non affichables.'; }
  });
})();
