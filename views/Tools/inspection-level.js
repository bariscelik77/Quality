/*
  Procurement inspection level tool (Tools page, #inspection-level).
  Seven factors scored 0-3 are summed to a criticality score 0-21; score bands set the level:
  0 = L0, 1-8 = L1, 9-11 = L2, 12-18 = L3, 19-21 = L4.
  Runs in the browser only; nothing is stored or sent.
*/
(function () {
  var L = I18N.L;
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var NS = [['Not significant', 'Önemsiz'], ['Low', 'Düşük'], ['Medium', 'Orta'], ['High', 'Yüksek']];
  // [EN name, TR name, short EN, short TR, words per score (null = NS), hints per score [EN, TR]]
  var F = [
    ['A. Design maturity', 'A. Tasarım olgunluğu', 'design maturity', 'tasarım olgunluğu',
      [['Very high', 'Çok yüksek'], ['High', 'Yüksek'], ['Medium', 'Orta'], ['Low', 'Düşük']],
      [['proven catalogue item', 'kanıtlanmış katalog ürünü'], ['proven design, minor changes', 'kanıtlanmış tasarım, küçük değişiklikler'],
       ['adapted design, limited track record', 'uyarlanmış tasarım, sınırlı geçmiş'], ['first of a kind', 'ilk kez yapılan tasarım']]],
    ['B. Design complexity', 'B. Tasarım karmaşıklığı', 'design complexity', 'tasarım karmaşıklığı',
      [['Low', 'Düşük'], ['Medium', 'Orta'], ['High', 'Yüksek'], ['Very high', 'Çok yüksek']],
      [['simple, few parts, standard design', 'basit, az parça, standart tasarım'], ['several components, routine engineering', 'birkaç bileşen, rutin mühendislik'],
       ['many interfaces or controls', 'çok sayıda arayüz veya kontrol'], ['complex system across several disciplines', 'birden çok disiplini kapsayan karmaşık sistem']]],
    ['C. HSE', 'C. İSG ve çevre', 'HSE', 'İSG',
      null,
      [['no safety or environmental role', 'güvenlik veya çevre rolü yok'], ['minor, contained effect if it fails', 'arızada küçük, sınırlı etki'],
       ['failure could create a dangerous situation', 'arıza tehlikeli bir durum yaratabilir'], ['failure could injure people or cause a release', 'arıza insanları yaralayabilir veya salıma yol açabilir']]],
    ['D. Manufacturing complexity', 'D. İmalat karmaşıklığı', 'manufacturing complexity', 'imalat karmaşıklığı',
      null,
      [['off the shelf, no fabrication', 'hazır ürün, imalat yok'], ['standard fabrication, routine checks', 'standart imalat, rutin kontroller'],
       ['special processes such as welding, coating or NDT', 'kaynak, kaplama veya NDT gibi özel prosesler'], ['critical special processes, tight tolerances or code stamp', 'kritik özel prosesler, dar toleranslar veya kod damgası']]],
    ['E. Economics (cost if unavailable)', 'E. Ekonomi (kullanılamazsa maliyet)', 'economics', 'ekonomi',
      null,
      [['no effect on output', 'üretime etkisi yok'], ['small cost; spare or redundancy available', 'küçük maliyet; yedek veya yedeklilik var'],
       ['reduced output or a unit out of service', 'üretimde düşüş veya bir ünite devre dışı'], ['plant shutdown or major revenue loss', 'tesis duruşu veya büyük gelir kaybı']]],
    ['F. Lead time', 'F. Teslim süresi', 'lead time', 'teslim süresi',
      null,
      [['off the shelf, days', 'hazır, günler içinde'], ['weeks', 'haftalar'],
       ['months, recoverable', 'aylar, telafi edilebilir'], ['long lead, on the critical path', 'uzun teslim, kritik yolda']]],
    ['G. Construction and installation', 'G. İnşaat ve montaj', 'installation', 'montaj',
      null,
      [['no effect on installation', 'montaja etkisi yok'], ['easy to replace or rework at site', 'sahada kolay değiştirilir veya düzeltilir'],
       ['site rework is costly or delays others', 'sahada düzeltme pahalı veya diğer işleri geciktirir'], ['hard to replace once installed, or blocks follow-on work', 'monte edildikten sonra zor değiştirilir veya sonraki işleri durdurur']]]
  ];
  var BANDS = [[0, 0], [1, 8], [9, 11], [12, 18], [19, 21]]; // index = level
  // [from level, to level, EN, TR] -- a level's list is every item whose range covers it
  var REQ = [
    [0, 0, 'No visits to the supplier', 'Tedarikçiye ziyaret yok'],
    [0, 4, 'Certificates (CoC or EN 10204 3.1) reviewed', 'Sertifikalar (CoC veya EN 10204 3.1) incelenir'],
    [0, 4, 'Goods inspected on arrival at site', 'Mallar sahaya varışta muayene edilir'],
    [0, 1, 'Lots accepted with ISO 2859-1 sampling', 'Partiler ISO 2859-1 numune alma ile kabul edilir'],
    [1, 1, 'Final inspection before shipment (may be virtual, or waived with documented justification)', 'Sevkiyat öncesi son muayene (sanal olabilir veya belgelenmiş gerekçeyle muaf tutulabilir)'],
    [1, 4, 'Inspection release note issued', 'Muayene onay notu düzenlenir'],
    [2, 4, 'EPC and client attend the Hold and Witness points they mark on the supplier’s ITP, including the final test', 'EPC ve müşteri, tedarikçinin ITP’sinde işaretledikleri Hold ve Witness noktalarına, son test dahil, katılır'],
    [2, 4, 'Packing inspection', 'Ambalaj muayenesi'],
    [3, 4, 'Pre-inspection meeting (mandatory)', 'Muayene öncesi toplantı (zorunlu)'],
    [3, 4, 'In-process surveillance visits', 'İmalat sırasında gözetim ziyaretleri'],
    [3, 4, 'FAT witnessed', 'FAT’e tanıklık'],
    [3, 4, 'MDR reviewed before release', 'Onaydan önce MDR incelemesi'],
    [4, 4, 'Resident or continuous inspector at critical stages', 'Kritik aşamalarda yerleşik veya sürekli muayene görevlisi'],
    [4, 4, 'Client attends FAT', 'Müşteri FAT’e katılır'],
    [4, 4, 'Every special process witnessed', 'Her özel prosese tanıklık edilir']
  ];
  // Example items: [EN, TR, [A..G]]
  var EX = [
    ['Non-structural catalogue fasteners', 'Yapısal olmayan katalog bağlantı elemanları', [0, 0, 0, 0, 0, 0, 0]],
    ['Conduits, boxes and fittings', 'Kablo boruları, kutular ve bağlantı parçaları', [1, 1, 1, 1, 1, 1, 1]],
    ['LV power cable', 'AG güç kablosu', [1, 1, 2, 1, 1, 2, 1]],
    ['Motorised vehicle barrier', 'Motorlu araç bariyeri', [1, 1, 1, 1, 1, 2, 2]],
    ['Emergency diesel generator package', 'Acil durum dizel jeneratör paketi', [1, 1, 2, 2, 2, 2, 2]],
    ['LV switchgear', 'AG şalt panosu', [2, 2, 3, 3, 3, 3, 3]],
    ['Pressure relief valve', 'Emniyet ventili', [0, 1, 3, 1, 1, 1, 1]]
  ];
  var DEFAULT = [1, 1, 1, 1, 1, 1, 1];
  var state = { s: DEFAULT.slice(), raise: false, reason: 'new', other: '' };
  var REASONS = {
    'new': ['vendor new to the company', 'tedarikçi şirket için yeni'],
    ncr: ['open or repeat NCRs with this vendor', 'bu tedarikçiyle açık veya tekrarlayan NCR’lar'],
    audit: ['vendor’s shop or subcontracted processes not yet audited', 'tedarikçinin atölyesi veya taşeron prosesleri henüz denetlenmedi'],
    other: ['other', 'diğer']
  };

  /* ---------- logic (pure) ---------- */
  function bandLevel(score) { for (var l = 0; l < BANDS.length; l++) if (score >= BANDS[l][0] && score <= BANDS[l][1]) return l; return null; }
  function assess(s, raise) {
    var score = s.reduce(function (a, b) { return a + b; }, 0);
    var band = bandLevel(score), level = raise ? Math.min(4, band + 1) : band;
    var top = s.map(function (v, i) { return [v, i]; }).filter(function (p) { return p[0] > 0; })
      .sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; }).slice(0, 3);
    return { score: score, band: band, level: level, raised: level > band, top: top };
  }
  window.InspectionLevel = { assess: assess, EX: EX, BANDS: BANDS };

  function reqs(level) { return REQ.filter(function (q) { return level >= q[0] && level <= q[1]; }); }
  function word(i, v) { var w = F[i][4] || NS; return w[v][I18N.lang === 'tr' ? 1 : 0]; }
  function topText(r) {
    var k = I18N.lang === 'tr' ? 1 : 0;
    if (!r.top.length) return L('All factors are 0.', 'Tüm faktörler 0.');
    return r.top.map(function (p) { return F[p[1]][k ? 3 : 2] + ' ' + p[0]; }).join(', ');
  }

  /* ---------- form ---------- */
  function buildForm() {
    var k = I18N.lang === 'tr' ? 1 : 0, h = '';
    F.forEach(function (f, i) {
      h += '<fieldset class="q"><legend>' + esc(f[k]) + '</legend><div class="opts o4">';
      for (var v = 0; v < 4; v++) {
        h += '<label class="opt"><input type="radio" name="ilf' + i + '" value="' + v + '"' + (state.s[i] === v ? ' checked' : '') + '><span><b>' + v + ' <em>' + esc(word(i, v)) + '</em></b>' + esc(f[5][v][k]) + '</span></label>';
      }
      h += '</div></fieldset>';
    });
    el('ilCons').innerHTML = h;
    var sel = el('ilEx'), cur = sel.value;
    sel.innerHTML = '<option value="">' + L('Choose an example…', 'Bir örnek seçin…') + '</option>' +
      EX.map(function (e, n) { return '<option value="' + n + '">' + esc(e[k]) + '</option>'; }).join('');
    sel.value = cur;
  }
  function syncForm() {
    F.forEach(function (f, i) {
      [].slice.call(document.getElementsByName('ilf' + i)).forEach(function (r) { r.checked = state.s[i] === Number(r.value); });
    });
  }

  el('ilCons').addEventListener('change', function (e) {
    var m = /^ilf(\d)$/.exec(e.target.name || '');
    if (!m) return;
    state.s[Number(m[1])] = Number(e.target.value);
    el('ilEx').value = '';
    render();
  });
  el('ilEx').addEventListener('change', function () {
    var e = EX[Number(this.value)];
    if (!this.value || !e) return;
    state.s = e[2].slice();
    syncForm(); render();
  });
  function syncRaise() {
    el('ilRaise').checked = state.raise;
    el('ilRaiseBox').hidden = !state.raise;
    el('ilReason').value = state.reason;
    el('ilOther').hidden = state.reason !== 'other';
    el('ilOther').value = state.other;
  }
  el('ilRaise').addEventListener('change', function () { state.raise = this.checked; syncRaise(); render(); });
  el('ilReason').addEventListener('change', function () { state.reason = this.value; syncRaise(); render(); if (state.reason === 'other') el('ilOther').focus(); });
  el('ilOther').addEventListener('input', function () { state.other = this.value; render(); });
  el('ilReset').addEventListener('click', function () {
    state.s = DEFAULT.slice(); state.raise = false; state.reason = 'new'; state.other = '';
    syncRaise();
    el('ilEx').value = '';
    syncForm(); render();
  });

  /* ---------- result ---------- */
  var last = null;
  function bar(r) {
    var total = 22, h = '<div class="il-bar" role="img" aria-label="' + L('Score ', 'Puan ') + r.score + ' / 21"><div class="il-bands">';
    BANDS.forEach(function (b, l) {
      h += '<div class="b' + l + (l === r.band ? ' on' : '') + '" style="flex:' + (b[1] - b[0] + 1) + '"><span>L' + l + '</span></div>';
    });
    h += '</div><i class="il-mark" style="left:' + ((r.score + 0.5) / total * 100).toFixed(2) + '%"></i>' +
      '<div class="il-ticks"><span style="left:0">0</span><span style="left:' + (9 / total * 100).toFixed(2) + '%">9</span><span style="left:' + (12 / total * 100).toFixed(2) + '%">12</span><span style="left:' + (19 / total * 100).toFixed(2) + '%">19</span><span style="right:0">21</span></div></div>';
    return h;
  }
  function reasonText() {
    var t = REASONS[state.reason][I18N.lang === 'tr' ? 1 : 0];
    if (state.reason === 'other' && state.other.trim()) t = state.other.trim();
    return t;
  }
  function raiseText(r) {
    if (!state.raise) return '';
    if (!r.raised) return L('Raise not applied: L4 is the cap (' + reasonText() + ').', 'Yükseltme uygulanmadı: üst sınır L4 (' + reasonText() + ').');
    return L('Score ' + r.score + ', L' + r.band + '. Raised to L' + r.level + ': ' + reasonText() + '.',
             'Puan ' + r.score + ', L' + r.band + '. L' + r.level + (r.level === 2 ? '’ye' : '’e') + ' yükseltildi: ' + reasonText() + '.');
  }
  function summary(r) {
    var k = I18N.lang === 'tr' ? 1 : 0, lines = [];
    lines.push(L('Inspection level: L', 'Muayene seviyesi: L') + r.level + ' (' + L('criticality score ', 'kritiklik puanı ') + r.score + '/21' + ')');
    if (state.raise) lines.push(raiseText(r));
    lines.push(L('Factors: ', 'Faktörler: ') + F.map(function (f, i) { return f[k].charAt(0) + ' ' + state.s[i]; }).join(' · '));
    lines.push(L('Top drivers: ', 'En yüksek faktörler: ') + topText(r));
    lines.push(L('EPC and client surveillance (minimum):', 'EPC ve müşteri gözetimi (minimum):'));
    reqs(r.level).forEach(function (q) { lines.push('- ' + q[k ? 3 : 2]); });
    lines.push(L('At every level the supplier performs all ITP, code and specification tests in full.', 'Her seviyede tedarikçi tüm ITP, kod ve şartname testlerini eksiksiz yapar.'));
    lines.push(L('Example method only; the contract, owner specification and ITP take precedence.', 'Yalnızca örnek yöntem; sözleşme, işveren şartnamesi ve ITP önceliklidir.'));
    return lines.join('\n');
  }

  function render() {
    var out = el('ilOut'), k = I18N.lang === 'tr' ? 1 : 0;
    var r = assess(state.s, state.raise);
    last = r;
    var h = '<div class="il-head"><div class="il-lvl"><b>L' + r.level + '</b><span>' + L('inspection level', 'muayene seviyesi') + '</span></div>' +
      '<div class="il-rate"><b>' + r.score + ' / 21</b><span>' + L('criticality score', 'kritiklik puanı') + '</span></div></div>';
    h += bar(r);
    h += '<p class="il-why">' + (state.raise ? '<b>' + esc(raiseText(r)) + '</b><br>' : '') + '<b>' + L('Top drivers: ', 'En yüksek faktörler: ') + '</b>' + esc(topText(r)) + '</p>';
    h += '<b style="font-size:14px">' + L('What the EPC and client do at L' + r.level, 'L' + r.level + ' seviyesinde EPC ve müşterinin yaptıkları') + '</b><ul class="il-req">';
    reqs(r.level).forEach(function (q) {
      h += '<li class="' + (q[0] === r.level ? 'new' : '') + '"><i>L' + q[0] + '</i>' + esc(q[k ? 3 : 2]) + '</li>';
    });
    h += '</ul><p class="note" style="margin-top:8px">' + L('At every level the supplier performs all ITP, code and specification tests in full.', 'Her seviyede tedarikçi tüm ITP, kod ve şartname testlerini eksiksiz yapar.') + '</p>';
    h += '<div class="il-act"><button type="button" class="btn-s primary" id="ilCopy">' + L('Copy summary', 'Özeti kopyala') + '</button>';
    if (r.level <= 1) h += '<a class="btn-s" href="#sampling">' + L('Open the ISO 2859-1 sampling calculator', 'ISO 2859-1 numune hesaplayıcısını aç') + '</a>';
    h += '</div>';
    out.innerHTML = h;
    el('ilCopy').addEventListener('click', copy);
    var table = el('ilTable');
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

  function all() { buildForm(); syncForm(); syncRaise(); render(); }
  I18N.on(all);
  all();
})();
