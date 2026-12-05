/*
  Procurement inspection level tool (Tools page, #inspection-level).
  Criticality rating = the worst of three consequence answers (0-4).
  Likelihood "yes" answers raise the level: +1 maximum, or +1 per yes; capped at L4.
  Runs in the browser only; nothing is stored or sent.
*/
(function () {
  var L = I18N.L;
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var CONS = [
    { en: 'Safety and environment', tr: 'Güvenlik ve çevre', qen: 'if it fails in service', qtr: 'serviste arızalanırsa', short: ['safety', 'güvenlik'],
      o: [['No safety role', 'Güvenlik rolü yok'], ['Nuisance only, no injury potential', 'Yalnızca rahatsızlık, yaralanma potansiyeli yok'], ['Minor, contained', 'Küçük, sınırlı kalır'],
          ['Could create a dangerous situation for people, environment or property', 'İnsanlar, çevre veya mülk için tehlikeli bir durum yaratabilir'], ['Immediate danger to life, or a major release', 'Can için doğrudan tehlike veya büyük salım']] },
    { en: 'Operations', tr: 'Operasyon', qen: 'if it fails or is out of service', qtr: 'arızalanırsa veya devre dışı kalırsa', short: ['operations', 'operasyon'],
      o: [['No effect', 'Etkisi yok'], ['Can stay out of service, no effect', 'Devre dışı kalabilir, etkisi yok'], ['Out of service without serious effect (spare or redundancy)', 'Ciddi etki olmadan devre dışı (yedek veya yedeklilik var)'],
          ['Loss of a unit or reduced output', 'Bir ünitenin kaybı veya üretimde düşüş'], ['Plant shutdown or major revenue loss', 'Tesis duruşu veya büyük gelir kaybı']] },
    { en: 'Schedule', tr: 'Takvim', qen: 'if it is rejected or arrives late', qtr: 'reddedilirse veya geç gelirse', short: ['schedule', 'takvim'],
      o: [['No impact', 'Etkisi yok'], ['No impact, off-the-shelf replacement', 'Etkisi yok, raftan yedeği var'], ['Little impact', 'Az etki'],
          ['Some impact, recoverable at premium cost', 'Bir miktar etki, ek maliyetle telafi edilebilir'], ['Critical-path delay', 'Kritik yolda gecikme']] }
  ];
  var LIKE = [
    { en: 'Is the supplier new for this item, or unproven against this code?', tr: 'Tedarikçi bu kalem için yeni mi, ya da bu koda göre kanıtlanmamış mı?', short: ['new supplier', 'yeni tedarikçi'] },
    { en: 'Is it custom-engineered or a first-of-a-kind design?', tr: 'Özel mühendislik ürünü mü, ya da ilk kez yapılan bir tasarım mı?', short: ['custom design', 'özel tasarım'] },
    { en: 'Does it involve special processes (welding, PWHT, coating, NDT) or need a code stamp or third-party certification?', tr: 'Özel prosesler (kaynak, PWHT, kaplama, NDT) içeriyor mu, ya da kod damgası veya üçüncü taraf sertifikası gerekiyor mu?', short: ['special processes', 'özel prosesler'] }
  ];
  var RATING = [['No risk', 'Risk yok'], ['Little risk', 'Çok az risk'], ['Low risk', 'Düşük risk'], ['Medium risk', 'Orta risk'], ['High risk', 'Yüksek risk']];
  // [from level, to level, EN, TR] -- a level's list is every item whose range covers it
  var REQ = [
    [0, 0, 'No supplier surveillance', 'Tedarikçi gözetimi yok'],
    [0, 4, 'Certificate review (CoC or EN 10204 3.1)', 'Sertifika incelemesi (CoC veya EN 10204 3.1)'],
    [0, 4, 'Inspection on arrival at site', 'Sahaya varışta muayene'],
    [0, 1, 'Sampling: ISO 2859-1 for lots', 'Numune alma: partiler için ISO 2859-1'],
    [1, 1, 'Final inspection before shipment (may be virtual, or waived with documented justification)', 'Sevkiyat öncesi son muayene (sanal olabilir veya belgelenmiş gerekçeyle muaf tutulabilir)'],
    [1, 4, 'Inspection release note', 'Muayene onay notu'],
    [2, 4, 'Approved ITP with Hold, Witness and Review points; sampling as per ITP', 'Hold, Witness ve Review noktaları olan onaylı ITP; numune alma ITP’ye göre'],
    [2, 4, 'Witness of the final test', 'Son teste tanıklık'],
    [2, 4, 'Packing inspection', 'Ambalaj muayenesi'],
    [3, 4, 'Pre-inspection meeting (mandatory)', 'Muayene öncesi toplantı (zorunlu)'],
    [3, 4, 'In-process surveillance visits', 'İmalat sırasında gözetim ziyaretleri'],
    [3, 4, 'FAT witnessed', 'FAT’e tanıklık'],
    [3, 4, 'Hold points before key stages', 'Kilit aşamalardan önce hold noktaları'],
    [3, 4, 'MDR reviewed before release', 'Onaydan önce MDR incelemesi'],
    [4, 4, 'Resident or continuous inspection at critical stages', 'Kritik aşamalarda yerleşik veya sürekli muayene'],
    [4, 4, 'Owner or client takes part in FAT', 'İşveren veya müşteri FAT’e katılır'],
    [4, 4, 'Every special process witnessed', 'Her özel prosese tanıklık edilir']
  ];
  // Example items: [EN, TR, safety, ops, schedule, [new supplier, custom, special]]
  var EX = [
    ['Building lighting fixtures', 'Bina aydınlatma armatürleri', 0, 0, 0, [0, 0, 0]],
    ['Conduits, boxes and fittings', 'Kablo boruları, kutular ve bağlantı parçaları', 0, 1, 1, [0, 0, 0]],
    ['LV power cable drums', 'AG güç kablosu makaraları', 2, 2, 2, [0, 0, 0]],
    ['Secondary structural steel, new fabricator', 'İkincil yapısal çelik, yeni imalatçı', 2, 1, 2, [1, 0, 1]],
    ['Fire water pump package, listed supplier', 'Yangın suyu pompa paketi, listelenmiş tedarikçi', 3, 1, 2, [0, 0, 0]],
    ['Custom pressure vessel, hydrogen service', 'Özel tasarım basınçlı kap, hidrojen servisi', 4, 4, 4, [0, 1, 1]]
  ];

  var state = { c: [null, null, null], y: [false, false, false], mode: 'max' };

  /* ---------- logic (pure) ---------- */
  function assess(c, y, mode) {
    var vals = c.map(function (v) { return v == null ? 0 : v; });
    var rating = Math.max.apply(null, vals);
    var deciding = [];
    if (rating > 0) vals.forEach(function (v, i) { if (v === rating) deciding.push(i); });
    var yes = []; y.forEach(function (v, i) { if (v) yes.push(i); });
    var raise = yes.length === 0 ? 0 : (mode === 'each' ? yes.length : 1);
    var level = Math.min(4, rating + raise);
    return { rating: rating, level: level, deciding: deciding, yes: yes, raise: raise, capped: rating + raise > 4 };
  }
  window.InspectionLevel = { assess: assess, EX: EX };

  function list(arr) {
    if (arr.length < 2) return arr.join('');
    return arr.slice(0, -1).join(', ') + L(' and ', ' ve ') + arr[arr.length - 1];
  }
  function reason(r) {
    var k = I18N.lang === 'tr' ? 1 : 0;
    var dec = r.deciding.map(function (i) { return CONS[i].short[k]; });
    var ups = r.yes.map(function (i) { return LIKE[i].short[k]; }).join(', ');
    var s = r.rating === 0
      ? L('Rated 0: no consequence above 0', 'Derece 0: 0’ın üzerinde sonuç yok')
      : L('Rated ' + r.rating + ' from ' + list(dec), list(dec) + ' nedeniyle ' + r.rating + ' olarak derecelendirildi');
    if (!r.yes.length) s += L('; no uplift.', '; artırım yok.');
    else if (r.level === r.rating) s += L('; already at the L4 cap: ' + ups + '.', '; zaten L4 üst sınırında: ' + ups + '.');
    else s += L('; raised to L' + r.level + (r.capped ? ' (capped)' : '') + ': ' + ups + '.', '; ' + ups + ' nedeniyle L' + r.level + (r.level === 2 ? '’ye' : '’e') + ' yükseltildi' + (r.capped ? ' (üst sınır)' : '') + '.');
    return s.charAt(0).toLocaleUpperCase(I18N.locale) + s.slice(1);
  }
  function reqs(level) { return REQ.filter(function (q) { return level >= q[0] && level <= q[1]; }); }

  /* ---------- form ---------- */
  function buildForm() {
    var tr = I18N.lang === 'tr';
    var h = '';
    CONS.forEach(function (q, i) {
      h += '<fieldset class="q"><legend>' + esc(tr ? q.tr : q.en) + ': <small>' + esc(tr ? q.qtr : q.qen) + '</small></legend><div class="opts">';
      q.o.forEach(function (o, v) {
        h += '<label class="opt"><input type="radio" name="ilc' + i + '" value="' + v + '"' + (state.c[i] === v ? ' checked' : '') + '><span><b>' + v + '</b>' + esc(tr ? o[1] : o[0]) + '</span></label>';
      });
      h += '</div></fieldset>';
    });
    el('ilCons').innerHTML = h;
    h = '';
    LIKE.forEach(function (q, i) {
      h += '<div class="yn"><p>' + (i + 1) + '. ' + esc(tr ? q.tr : q.en) + '</p><div class="seg" role="group" aria-label="' + esc(tr ? q.tr : q.en) + '">' +
        '<button type="button" data-y="' + i + '" data-v="1" aria-pressed="' + state.y[i] + '">' + L('Yes', 'Evet') + '</button>' +
        '<button type="button" data-y="' + i + '" data-v="0" aria-pressed="' + !state.y[i] + '">' + L('No', 'Hayır') + '</button></div></div>';
    });
    el('ilLike').innerHTML = h;
    var sel = el('ilEx'), cur = sel.value;
    sel.innerHTML = '<option value="">' + L('Choose an example…', 'Bir örnek seçin…') + '</option>' +
      EX.map(function (e, k) { return '<option value="' + k + '">' + esc(tr ? e[1] : e[0]) + '</option>'; }).join('');
    sel.value = cur;
  }
  function syncForm() {
    CONS.forEach(function (q, i) {
      [].slice.call(document.getElementsByName('ilc' + i)).forEach(function (r) { r.checked = state.c[i] === Number(r.value); });
    });
    [].slice.call(document.querySelectorAll('#ilLike [data-y]')).forEach(function (b) {
      b.setAttribute('aria-pressed', String(state.y[b.dataset.y] === (b.dataset.v === '1')));
    });
    [].slice.call(document.querySelectorAll('[data-up]')).forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.up === state.mode)); });
  }

  el('ilCons').addEventListener('change', function (e) {
    var m = /^ilc(\d)$/.exec(e.target.name || '');
    if (!m) return;
    state.c[Number(m[1])] = Number(e.target.value);
    el('ilEx').value = '';
    render();
  });
  el('ilLike').addEventListener('click', function (e) {
    var b = e.target.closest('[data-y]');
    if (!b) return;
    state.y[Number(b.dataset.y)] = b.dataset.v === '1';
    el('ilEx').value = '';
    syncForm(); render();
  });
  [].slice.call(document.querySelectorAll('[data-up]')).forEach(function (b) {
    b.addEventListener('click', function () { state.mode = b.dataset.up; syncForm(); render(); });
  });
  el('ilEx').addEventListener('change', function () {
    var e = EX[Number(this.value)];
    if (!this.value || !e) return;
    state.c = [e[2], e[3], e[4]];
    state.y = e[5].map(Boolean);
    syncForm(); render();
  });
  el('ilReset').addEventListener('click', function () {
    state.c = [null, null, null]; state.y = [false, false, false];
    el('ilEx').value = '';
    syncForm(); render();
  });

  /* ---------- result ---------- */
  var last = null;
  function summary(r) {
    var tr = I18N.lang === 'tr';
    var lines = [];
    lines.push(L('Inspection level: L', 'Muayene seviyesi: L') + r.level + ' (' + L('criticality rating ', 'kritiklik derecesi ') + r.rating + ' – ' + RATING[r.rating][tr ? 1 : 0] + ')');
    lines.push(L('Reason: ', 'Gerekçe: ') + reason(r));
    lines.push(L('Consequence: ', 'Sonuç: ') + CONS.map(function (q, i) { return (tr ? q.tr : q.en) + ' ' + (state.c[i] == null ? '0' : state.c[i]); }).join(' · '));
    lines.push(L('Likelihood: ', 'Olasılık: ') + LIKE.map(function (q, i) { return q.short[tr ? 1 : 0] + ' ' + (state.y[i] ? L('yes', 'evet') : L('no', 'hayır')); }).join(' · '));
    lines.push(L('Uplift rule: ', 'Artırım kuralı: ') + (state.mode === 'each' ? L('+1 per yes', 'her evet için +1') : L('+1 maximum', 'en fazla +1')) + L(', capped at L4', ', üst sınır L4'));
    lines.push(L('Minimum requirements:', 'Minimum gereklilikler:'));
    reqs(r.level).forEach(function (q) { lines.push('- ' + q[tr ? 3 : 2]); });
    lines.push(L('Example method only; the contract, owner specification and ITP take precedence.', 'Yalnızca örnek yöntem; sözleşme, işveren şartnamesi ve ITP önceliklidir.'));
    return lines.join('\n');
  }

  function render() {
    var out = el('ilOut'), tr = I18N.lang === 'tr';
    var answered = state.c.filter(function (v) { return v != null; }).length;
    var table = el('ilTable');
    if (!answered) {
      out.innerHTML = '<p class="il-empty">' + L('Answer the consequence questions, or load an example item, to see the inspection level.', 'Muayene seviyesini görmek için sonuç sorularını cevaplayın veya örnek bir kalem yükleyin.') + '</p>';
      last = null;
      if (table) [].slice.call(table.querySelectorAll('tr[data-l]')).forEach(function (row) { row.classList.remove('on'); });
      return;
    }
    var r = assess(state.c, state.y, state.mode);
    last = r;
    var h = '<div class="il-head"><div class="il-lvl"><b>L' + r.level + '</b><span>' + L('inspection level', 'muayene seviyesi') + '</span></div>' +
      '<div class="il-rate"><b>' + L('Rating ', 'Derece ') + r.rating + ' · ' + RATING[r.rating][tr ? 1 : 0] + '</b><span>' + L('criticality rating (0 to 4)', 'kritiklik derecesi (0–4)') + '</span></div></div>';
    h += '<p class="il-why">' + esc(reason(r)) + '</p>';
    if (answered < 3) h += '<p class="note" style="margin-top:0">' + L((3 - answered) + ' consequence question(s) unanswered; counted as 0.', (3 - answered) + ' sonuç sorusu cevaplanmadı; 0 sayıldı.') + '</p>';
    h += '<b style="font-size:14px">' + L('Minimum requirements at L', 'L') + r.level + L('', ' için minimum gereklilikler') + '</b><ul class="il-req">';
    reqs(r.level).forEach(function (q) {
      var added = q[0] === r.level;
      h += '<li class="' + (added ? 'new' : '') + '"><i>L' + q[0] + '</i>' + esc(q[tr ? 3 : 2]) + '</li>';
    });
    h += '</ul><div class="il-act"><button type="button" class="btn-s primary" id="ilCopy">' + L('Copy summary', 'Özeti kopyala') + '</button>';
    if (r.level <= 1) h += '<a class="btn-s" href="#sampling">' + L('Open the ISO 2859-1 sampling calculator', 'ISO 2859-1 numune hesaplayıcısını aç') + '</a>';
    h += '</div>';
    out.innerHTML = h;
    el('ilCopy').addEventListener('click', copy);
    if (table) [].slice.call(table.querySelectorAll('tr[data-l]')).forEach(function (row) { row.classList.toggle('on', Number(row.dataset.l) === r.level); });
  }

  function copy() {
    if (!last) return;
    var text = summary(last), btn = el('ilCopy');
    function done(ok) { btn.textContent = ok ? L('Copied ✓', 'Kopyalandı ✓') : L('Copy failed', 'Kopyalanamadı'); setTimeout(function () { if (btn.isConnected) btn.textContent = L('Copy summary', 'Özeti kopyala'); }, 1800); }
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta); done(ok);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    else fallback();
  }

  function all() { buildForm(); syncForm(); render(); }
  I18N.on(all);
  all();
})();
