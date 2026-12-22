/*
  EN/TR switch for the demo screens. The page text stays in English; Turkish comes from the list below.
  Shares the saved "lang" setting with the rest of the site.
  data-tr on an element gives its Turkish text where the same English word means something else.
  Look-up order: the whole text, then each part between " · ", then the patterns for dates and amounts.
*/
(function () {
  var T = {
    /* menu and shared */
    'Dashboard': 'Gösterge paneli', 'Herd': 'Sürü', 'Health': 'Sağlık', 'Breeding': 'Üreme', 'Calves': 'Buzağılar',
    'Weights & Growth': 'Tartım ve büyüme', 'Pastures': 'Meralar', 'Feed & Inventory': 'Yem ve stok', 'Tasks': 'Görevler',
    'Business': 'İşletme', 'Sales & Costs': 'Satış ve maliyet', 'Reports': 'Raporlar', 'Settings': 'Ayarlar', 'Farm': 'Çiftlik',
    'Wadi Ranch': 'Wadi Çiftliği', 'Unit A': 'A Birimi', 'Unit A ▾': 'A Birimi ▾', '14 paddocks': '14 padok',
    'Search tag, RFID, name…': 'Küpe, RFID, ad ara…', 'Cancel': 'Vazgeç', 'Save': 'Kaydet', 'Home': 'Ana sayfa', 'All': 'Tümü', 'Move': 'Taşı', 'Weigh': 'Tart',
    'Demo with sample data. Nothing you do here is saved.': 'Örnek verili demo. Burada yaptığınız hiçbir şey kaydedilmez.',
    'Back to the website': 'Web sitesine dön', 'Animals': 'Hayvanlar', 'Alerts': 'Uyarılar', 'Today': 'Bugün', 'Status': 'Durum', 'Head': 'Baş',
    'Group': 'Grup', 'Group A': 'A Grubu', 'Group B': 'B Grubu', 'Weight': 'Ağırlık', 'BCS': 'VKS', 'Birth': 'Doğum', 'Born': 'Doğum', 'Sire': 'Baba', 'Dam': 'Ana', 'Sex': 'Cinsiyet',
    'Bull': 'Erkek', 'Heifer': 'Dişi', 'AI': 'Suni', 'Cleanup': 'Boğa', 'With dam': 'Anasının yanında', 'Stillborn': 'Ölü doğum', 'Alive': 'Canlı',
    'Log treatment': 'Tedavi kaydet', 'Add event': 'Olay ekle', 'Record birth': 'Doğum kaydet', 'Record birth ·': 'Doğum kaydı ·', 'Overview': 'Genel bakış', 'Weights': 'Ağırlıklar',
    'Lineage': 'Soy', 'Movements': 'Hareketler', 'Under treatment': 'Tedavide', 'Planned': 'Planlandı', 'Scheduled': 'Programlandı', 'Booked': 'Ayarlandı', 'Whole herd': 'Tüm sürü',
    'Pregnancy check': 'Gebelik kontrolü', 'Weigh-in': 'Tartım', 'Feedlot pen 2': 'Besi padoku 2', 'Vet team': 'Veteriner ekibi',
    'Clostridial 7-in-1 booster': 'Clostridial 7’li aşı rapeli', 'Clostridial booster': 'Clostridial aşı rapeli', 'Clostridial 7-in-1': 'Clostridial 7’li aşı',
    'Calving interval': 'Buzağılama aralığı', 'Confirmed pregnant': 'Gebeliği kesinleşen', 'Paddock P3': 'P3 padoku', 'Due today': 'Bugün',

    /* dashboard */
    'Good morning': 'Günaydın', 'Monday, 21 December': '21 Aralık Pazartesi', '24°C, clear': '24°C, açık', '3 tasks due today': 'bugün 3 görev var', 'Add record': 'Kayıt ekle',
    'Total head': 'Toplam baş', '▲ 36 this month': '▲ bu ay 36', 'Avg daily gain': 'Günlük ağırlık artışı', '▲ 0.08 vs last 30d': '▲ son 30 güne göre 0.08',
    'Open health alerts': 'Açık sağlık uyarıları', '3 high priority': '3 yüksek öncelikli', 'Pregnancy rate': 'Gebelik oranı', '▲ 4% vs last season': '▲ geçen sezona göre %4',
    'Feed on hand': 'Eldeki yem', 'Silage below 30d': 'Silaj 30 günün altında', 'Average herd weight': 'Ortalama sürü ağırlığı', 'Actual': 'Gerçekleşen', 'Target': 'Hedef',
    'Herd mix': 'Sürü dağılımı', 'Cows': 'İnekler', 'Heifers': 'Düveler', 'Steers': 'Besi danaları', 'Bulls': 'Boğalar', 'Pasture occupancy': 'Mera doluluğu', 'GPS live': 'Canlı GPS',
    'Resting': 'Boş', 'Grazing': 'Otlatılan', '6 paddocks': '6 padok', 'Avg rest left': 'Kalan dinlenme (ort.)', 'View all': 'Tümünü gör', 'High': 'Acil', 'Med': 'Orta', 'Info': 'Bilgi',
    'Tag NG-0482 · Temp 40.6°C, reduced rumination': 'NG-0482 · Ateş 40.6°C, geviş azaldı', 'Water trough P3 · level under 15%': 'P3 suluğu · seviye %15’in altında',
    '6 calves due for Clostridial booster': '6 buzağının Clostridial rapeli geldi', 'Tag NG-1107 · lame, left hind': 'NG-1107 · topallık, sol arka', 'Bull BR-07 breeding soundness exam due': 'BR-07 boğasının damızlık muayenesi geldi', 'Thu': 'Per',
    'Upcoming tasks': 'Yaklaşan görevler', 'Open planner': 'Planı aç', 'Task': 'Görev', 'Assigned': 'Görevli', 'Date': 'Tarih', 'Move herd P1 → P4': 'Sürüyü taşı P1 → P4',
    'FMD vaccination round': 'Şap aşılaması', 'Hoof trimming': 'Tırnak kesimi', 'Contractor': 'Dış hizmet',

    /* phone screens */
    'Mobile app': 'Mobil uygulama', 'Mobile app preview': 'Mobil uygulama önizlemesi', 'tap the scan button, the alert or "Add event"': 'tarama düğmesine, uyarıya veya “Olay ekle” düğmesine dokunun',
    'Open web app': 'Web uygulamasını aç', 'After scanning an ear tag': 'Küpe okutulduktan sonra', 'Log a treatment': 'Tedavi kaydı', 'Scanned animal': 'Okutulan hayvan',
    'Monday, 21 Dec': '21 Ara Pazartesi', 'Morning': 'Günaydın', 'Synced 2 min ago': '2 dk önce eşitlendi', 'Due to calve': 'Doğumu yaklaşan', 'Tasks today': 'Bugünkü görevler',
    'fever 40.6°C': 'ateş 40.6°C', 'Collar alert': 'Tasma uyarısı', 'Treat': 'Tedavi', 'See all': 'Tümü', 'Crush pen 1': '1. bölme', 'Scale 2': 'Baskül 2', 'Calf yard': 'Buzağı bölümü',
    'RFID matched': 'RFID eşleşti', 'Pregnant 133 d': 'Gebe, 133 gün', 'Age': 'Yaş', '25 mo': '25 ay', 'Withdrawal': 'Arınma süresi', '· do not sell before 18 Jan': '· 18 Ocak’tan önce satmayın', 'Recent': 'Son kayıtlar',
    'Oxytetracycline': 'Oksitetrasiklin', 'Oxytetracycline 20 mg/kg': 'Oksitetrasiklin 20 mg/kg', 'Pregnancy confirmed': 'Gebelik kesinleşti', 'Weighed 486 kg': 'Tartıldı: 486 kg', 'ADG 0.95': 'günlük artış 0.95',
    'Scan more': 'Başka küpe okut', 'Diagnosis': 'Teşhis', 'Bovine respiratory disease (BRD)': 'Sığır solunum yolu hastalığı (BRD)', 'Medicine': 'İlaç', 'Oxytetracycline LA 200 mg/ml': 'Oksitetrasiklin LA 200 mg/ml',
    'Dose': 'Doz', 'auto': 'otomatik', 'Route': 'Uygulama yolu', 'IM': 'Kas içi', 'neck': 'boyun', 'Based on 486 kg × 20 mg/kg (last weigh-in 12 Nov)': '486 kg × 20 mg/kg üzerinden (son tartım 12 Kas)',
    'Meat withdrawal 28 days': 'Et için arınma süresi 28 gün', 'NG-0482 will be blocked from sale until': 'NG-0482 şu tarihe kadar satılamaz:', 'Batch / Lot': 'Seri / Parti', 'Add photo or vet note': 'Fotoğraf veya veteriner notu ekle', 'Save treatment': 'Tedaviyi kaydet',

    /* health */
    'Health & Breeding': 'Sağlık ve üreme', 'Vaccinations, treatments, withdrawal periods and breeding cycle': 'Aşılar, tedaviler, arınma süreleri ve üreme döngüsü', 'Vet report': 'Veteriner raporu',
    'Vaccination coverage': 'Aşılanma oranı', '▲ 1.2% this quarter': '▲ bu çeyrekte %1.2', 'Animals under withdrawal': 'Arınma süresindeki hayvanlar', 'Blocked from sale automatically': 'Satışı otomatik engellenir',
    'Mortality (12 m)': 'Ölüm oranı (12 ay)', '▼ 0.4% vs last year': '▼ geçen yıla göre %0.4', 'Vaccination schedule': 'Aşı takvimi', 'All groups': 'Tüm gruplar', 'Next 90 days': 'Önümüzdeki 90 gün',
    'Program': 'Program', 'Next date': 'Sonraki tarih', 'Meat withdrawal': 'Et arınma süresi', 'FMD (O/A/SAT2)': 'Şap (O/A/SAT2)', 'Due in 6 d': '6 gün kaldı', 'Calves 3–6 m': 'Buzağılar 3–6 ay', 'Brucellosis (RB51)': 'Bruselloz (RB51)',
    'Heifers 4–12 m': 'Düveler 4–12 ay', 'Lumpy skin disease': 'Nodüler ekzantem (LSD)', 'Anthelmintic (Ivermectin)': 'Parazit ilacı (İvermektin)', 'Withdrawal periods': 'Arınma süreleri', '4 active': '4 aktif',
    'Meloxicam': 'Meloksikam', 'Penicillin G': 'Penisilin G', 'Florfenicol': 'Florfenikol', 'Breeding pipeline': 'Üreme durumu', 'Season 2026/27': '2026/27 sezonu', '426 breeding females': '426 damızlık dişi', 'Open breeding calendar': 'Üreme takvimini aç',
    'Open': 'Boş', 'Heat expected Jan 08': 'Kızgınlık beklentisi 8 Oca', 'Cycled Dec 18': 'Kızgınlık 18 Ara', 'Post-calving 52 d': 'Doğumdan sonra 52 gün', 'Ready to breed': 'Tohumlamaya hazır', 'Bred': 'Tohumlanan', 'Sire BR-04': 'Baba BR-04',
    'check Jan 06': 'kontrol 6 Oca', 'check Jan 02': 'kontrol 2 Oca', 'Natural': 'Doğal', 'Due to calve (30 d)': 'Doğumu yaklaşan (30 gün)',

    /* breeding */
    'Season 2026': '2026 sezonu', 'AI 10–16 Mar': 'suni tohumlama 10–16 Mar', 'cleanup bulls 10–14 days later': 'boğalar 10–14 gün sonra katıldı', 'Bulls & AI sires': 'Boğalar ve suni tohumlama', 'Mated this season': 'Bu sezon çiftleşen',
    '148 AI · 64 cleanup bull': '148 suni · 64 boğa ile', '88% of mated': 'Çiftleşenlerin %88’i', 'Due next 30 days': '30 gün içinde doğacak', '2 overdue, still waiting': '2’si gecikti, bekleniyor', 'Births recorded': 'Kaydedilen doğumlar', '3 stillborn this season': 'Bu sezon 3 ölü doğum',
    'Upcoming births': 'Yaklaşan doğumlar', 'Due date = mating + 283 d. Cows stay at 0 d until the birth is recorded': 'Beklenen tarih = çiftleşme + 283 gün. Doğum kaydedilene kadar inek 0 günde kalır', '2 overdue': '2 gecikmiş', 'Cow': 'İnek', 'Due': 'Beklenen', 'Countdown': 'Kalan', 'Sire (auto by date)': 'Baba (tarihe göre otomatik)',
    '3 d overdue': '3 gün gecikti', 'Breeding bulls & AI sires': 'Damızlık ve suni tohumlama boğaları', 'Only these appear in the sire list. Male calves are not added automatically.': 'Baba listesinde yalnızca bunlar çıkar. Erkek buzağılar otomatik eklenmez.', 'Manage': 'Yönet',
    'imported semen': 'ithal sperma', '48 straws': '48 payet', '22 straws': '22 payet', 'Breeding bull': 'Damızlık boğa', 'on farm': 'çiftlikte', 'Record mating': 'Çiftleşme kaydet', '42 cows': '42 inek', 'Method': 'Yöntem', 'Embryo': 'Embriyo',
    'AI sire (from sire catalog)': 'Suni tohumlama boğası (katalogdan)', 'Breeder: Kalahari Stud': 'Yetiştirici: Kalahari Stud', 'Reg. BOR-21-0457': 'Kayıt BOR-21-0457', 'Not on farm?': 'Çiftlikte değil mi?', '+ Add AI sire with breeder lineage': '+ Soy bilgisiyle boğa ekle', 'AI date': 'Tohumlama tarihi', 'Technician': 'Teknisyen',
    'Add cleanup bull': 'Sonradan boğa kat', 'usually 10–14 days after AI': 'genelde 10–14 gün sonra', 'Date bull added': 'Boğanın katıldığı tarih', 'Due dates set automatically.': 'Beklenen tarihler otomatik hesaplanır.',
    'AI calves due 23 Dec 2026. Cleanup bull calves due from 4 Jan 2027. At birth the sire is picked by date, and you can override it.': 'Suni tohumlama buzağıları 23 Ara 2026’da, boğanın buzağıları 4 Oca 2027’den itibaren beklenir. Baba doğumda tarihe göre seçilir, isterseniz değiştirirsiniz.', 'Save mating for 42 cows': '42 inek için çiftleşmeyi kaydet',

    /* record birth */
    'Due 18 Dec': 'Beklenen 18 Ara', 'AI on 10 Mar': 'suni tohumlama 10 Mar', 'cleanup bull BR-07 joined 22 Mar': 'BR-07 boğası 22 Mar’ta katıldı', 'Event type: Birth': 'Olay türü: Doğum', 'Brahman × cow': 'Brahman × inek', 'Birth date': 'Doğum tarihi', 'Calving ease': 'Doğum kolaylığı', 'Unassisted': 'Yardımsız',
    'Sire: Boran “Kalahari Gold” (AI)': 'Baba: Boran “Kalahari Gold” (suni)', '· chosen automatically': '· otomatik seçildi', 'Born 285 days after AI. Calves from the cleanup bull are not expected before 30 Dec.': 'Tohumlamadan 285 gün sonra doğdu. Boğanın buzağıları 30 Ara’dan önce beklenmez.', 'Change sire': 'Babayı değiştir', 'Twins': 'İkiz', '+ Add calf': '+ Buzağı ekle',
    'Calf 1': 'Buzağı 1', 'Calf 2': 'Buzağı 2', 'Goes to Calf register, not the herd list': 'Sürü listesine değil, buzağı kaydına girer', 'Calf ID (temporary)': 'Buzağı no (geçici)', 'Birth weight': 'Doğum ağırlığı', 'Status at birth': 'Doğumdaki durum', 'Already used by calf 1': 'Buzağı 1’de kullanıldı',
    'On save, MEY003 leaves Upcoming births. Both calves are added to her calving history.': 'Kaydedince MEY003 yaklaşan doğumlardan çıkar. İki buzağı da doğum geçmişine eklenir.', 'Save birth': 'Doğumu kaydet',

    /* one cow's calves */
    'MEY024 calving history': 'MEY024 doğum geçmişi', 'Breeding herd A': 'Damızlık sürü A', 'Breeding herd B': 'Damızlık sürü B', 'Calved 14 Dec': '14 Ara’da doğurdu', 'calf at foot': 'buzağısı yanında', 'Active': 'Aktif', 'Record weaning weights': 'Sütten kesim ağırlığı kaydet', 'Brahman × Simmental cow': 'Brahman × Simental inek', '7 years': '7 yaş', '5 calvings': '5 doğum',
    'Calves (5)': 'Buzağılar (5)', 'Calves born': 'Doğan buzağı', '4 alive': '4 canlı', '1 stillborn': '1 ölü doğum', 'Avg weaning weight': 'Ort. sütten kesim ağırlığı', 'Herd avg 209 kg': 'Sürü ort. 209 kg', 'Calves sold': 'Satılan buzağı', 'Lot sales, auction scale': 'Toplu satış, müzayede baskülü', 'Calving history': 'Doğum geçmişi',
    'Each calf opens its own record. Stillbirths are kept as their own status.': 'Her buzağının kendi kaydı açılır. Ölü doğumlar ayrı bir durum olarak tutulur.', 'Calf': 'Buzağı', 'Weaning': 'Sütten kesim', 'Sale (lot avg)': 'Satış (parti ort.)', 'Kept → NG-1388': 'Sürüde → NG-1388', 'Sold': 'Satıldı',
    'Sale weight is the lot average from the auction scale. It also fills in the weaning weight when none was recorded.': 'Satış ağırlığı, müzayede baskülündeki parti ortalamasıdır. Sütten kesim ağırlığı girilmemişse onu da doldurur.', 'AI calves': 'Suni tohumlama buzağıları', 'Cleanup bull calves': 'Boğanın buzağıları', 'Avg weaning 228 kg': 'Ort. sütten kesim 228 kg', 'Avg weaning 212 kg': 'Ort. sütten kesim 212 kg',
    'Sire set by': 'Babayı belirleyen', 'Auto 4': 'Otomatik 4', 'Manual 1': 'Elle 1', 'Override kept in history': 'Değişiklik geçmişte saklanır', 'Weaning weight by calf': 'Buzağıya göre sütten kesim ağırlığı', 'kg, at ~7 months': 'kg, yaklaşık 7 aylıkken', 'Best result from AI sire Angus “Rito 707”.': 'En iyi sonuç suni tohumlama boğası Angus “Rito 707”den.',

    /* calf register */
    'Kept apart from the herd list until you give them a permanent tag': 'Kalıcı küpe numarası verene kadar sürü listesinden ayrı tutulur', 'Keep in herd': 'Sürüye al', 'Lot sale': 'Toplu satış', 'Calves on farm': 'Çiftlikteki buzağılar', 'Not counted in herd list': 'Sürü listesinde sayılmaz', 'Ready to wean': 'Sütten kesilecek', 'Over 6 months': '6 aydan büyük', 'Kept as replacements': 'Damızlığa ayrılan', 'Given permanent tags': 'Kalıcı küpe verildi', 'Sold this season': 'Bu sezon satılan', '5 lot sales': '5 toplu satış',
    'All (148)': 'Tümü (148)', 'With dam (92)': 'Anasının yanında (92)', 'Ready to wean (36)': 'Sütten kesilecek (36)', 'Kept (12)': 'Sürüde (12)', 'Sold (64)': 'Satıldı (64)', 'Stillborn (3)': 'Ölü doğum (3)', 'Calf ID': 'Buzağı no', 'Wean wt': 'Sütten kesim', 'Keep candidate': 'Damızlık adayı',
    'gives the heifer a permanent tag (e.g. NG-1402) and moves her to the herd list. Her calf ID and history stay linked.': 'düğmesi düveye kalıcı küpe numarası (örn. NG-1402) verir ve onu sürü listesine taşır. Buzağı numarası ve geçmişi bağlı kalır.', '5 calves selected': '5 buzağı seçildi', 'Pick calves in the table or type their IDs.': 'Tablodan seçin veya numaralarını yazın.', 'Type ID…': 'No yazın…', 'Auction': 'Müzayede', 'Regional livestock auction': 'Bölge hayvan müzayedesi', 'Lot no.': 'Parti no', 'Sale date': 'Satış tarihi', 'Head in lot': 'Partideki baş',
    'Avg weight (auction scale)': 'Ort. ağırlık (müzayede baskülü)', 'Price': 'Fiyat', 'Lot total': 'Parti toplamı', 'Per calf': 'Buzağı başına', 'When you save': 'Kaydettiğinizde', '· 5 calves change to': '· 5 buzağının yeni durumu:', '· 229 kg is saved as sale weight, and as weaning weight for 2 calves with none': '· 229 kg satış ağırlığı olarak, ayrıca kaydı olmayan 2 buzağıya sütten kesim ağırlığı olarak yazılır', '· Each dam\'s calving history is updated': '· Her ananın doğum geçmişi güncellenir', 'Record lot sale': 'Toplu satışı kaydet',

    /* one animal */
    'Pregnant': 'Gebe', 'Angus × Brahman cow': 'Angus × Brahman inek', '25 months': '25 aylık', 'Dam NG-0117': 'Ana NG-0117', 'Sire BR-04 “Atlas”': 'Baba BR-04 “Atlas”', 'ADG': 'Günlük artış', '0.95 kg/d': '0.95 kg/gün', 'Value est.': 'Tahmini değer', 'Export': 'Dışa aktar', 'Record weight': 'Ağırlık kaydet', 'Documents': 'Belgeler', 'Details': 'Ayrıntılar', 'Breed': 'Irk', 'Female': 'Dişi',
    '14 Nov 2024 (25 mo)': '14 Kas 2024 (25 ay)', 'Origin': 'Kaynak', 'Born on farm': 'Çiftlikte doğdu', 'Location': 'Konum', 'Body condition': 'Kondisyon', 'Live sensor (collar)': 'Canlı sensör (tasma)', 'Body temp': 'Vücut ısısı', 'Rumination (24 h)': 'Geviş (24 saat)', '312 min ▼': '312 dk ▼', 'Activity': 'Hareket', 'Normal': 'Normal', 'Growth curve': 'Büyüme eğrisi', '17 weigh-ins': '17 tartım', 'Activity timeline': 'Olay geçmişi', 'Treatment': 'Tedavi',
    'suspected BRD': 'BRD şüphesi', 'Withdrawal until Jan 18': '18 Oca’ya kadar arınma süresi', 'Pregnancy confirmed (ultrasound), 112 days': 'Gebelik kesinleşti (ultrason), 112 gün', 'ADG 0.95 kg/day': 'günlük artış 0.95 kg', 'Vaccination': 'Aşılama', 'Gestation progress': 'Gebelik ilerlemesi', '133 / 283 days': '133 / 283 gün', 'Due date': 'Beklenen tarih', 'Calvings': 'Doğumlar', 'Last calf': 'Son buzağı', 'This animal': 'Bu hayvan', '6M': '6A'
  };
  var M = { Jan: 'Oca', Feb: 'Şub', Mar: 'Mar', May: 'May', Jul: 'Tem', Aug: 'Ağu', Sep: 'Eyl', Oct: 'Eki', Nov: 'Kas', Dec: 'Ara' };
  var MO = '(' + Object.keys(M).join('|') + ')';
  var P = [
    [new RegExp('^(Due )?' + MO + ' (\\d\\d)$'), function (m, due, mo, d) { return (due ? 'Beklenen ' : '') + (+d) + ' ' + M[mo]; }],
    [new RegExp('^(Due )?(\\d+) ' + MO + '( \\d{4})?$'), function (m, due, d, mo, y) { return (due ? 'Beklenen ' : '') + (+d) + ' ' + M[mo] + (y || ''); }],
    [new RegExp('^' + MO + '$'), function (m) { return M[m]; }],
    [new RegExp('^Clear for sale / slaughter on ' + MO + ' (\\d\\d)$'), function (m, mo, d) { return 'Satış ve kesim serbest: ' + (+d) + ' ' + M[mo]; }],
    [/^([\d,]+) head$/, '$1 baş'], [/^(\d+) days left$/, '$1 gün kaldı'], [/^(\d+) (?:days|d)$/, '$1 gün'], [/^Target (\d+) d$/, 'Hedef $1 gün'],
    [/^(\d+) min ago$/, '$1 dk önce'], [/^(\d+) h ago$/, '$1 saat önce'], [/^Lot (\S+)$/, 'Parti $1'], [/^SAR ([\d.,]+)( \/ kg)?$/, '$1 SAR$2'], [/^([\d.]+)%$/, '%$1'], [/^(· )?([\d.]+) ?m$/, '$1$2 ay']
  ];

  function one(s) {
    if (Object.prototype.hasOwnProperty.call(T, s)) return T[s];
    for (var i = 0; i < P.length; i++) if (P[i][0].test(s)) return s.replace(P[i][0], P[i][1]);
    return null;
  }
  function tr(raw) {
    var s = raw.replace(/\s+/g, ' ').trim();
    if (!s) return raw;
    var out = one(s);
    if (out === null) out = s.split(' · ').map(function (p) { var t = one(p); return t === null ? p : t; }).join(' · ');
    out = out.replace(/(\d)([.,])(?=\d)/g, function (m, d, c) { return d + (c === '.' ? ',' : '.'); });
    return raw.match(/^\s*/)[0] + out + raw.match(/\s*$/)[0];
  }

  var texts = [], attrs = [], title = document.title, lang;
  var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (!/^(SCRIPT|STYLE)$/.test(w.currentNode.parentNode.nodeName)) texts.push([w.currentNode, w.currentNode.data]);
  ['title', 'placeholder', 'aria-label'].forEach(function (a) {
    [].forEach.call(document.querySelectorAll('[' + a + ']'), function (n) { attrs.push([n, a, n.getAttribute(a)]); });
  });

  function saved() { var l = ''; try { l = localStorage.getItem('lang') || ''; } catch (e) {} return l === 'en' || l === 'tr' ? l : (/^tr\b/i.test(navigator.language || '') ? 'tr' : 'en'); }
  function apply(l) {
    lang = l;
    texts.forEach(function (t) { t[0].data = l === 'tr' ? t[0].parentNode.getAttribute('data-tr') || tr(t[1]) : t[1]; });
    attrs.forEach(function (t) { t[0].setAttribute(t[1], l === 'tr' ? tr(t[2]) : t[2]); });
    document.title = l === 'tr' ? tr(title) : title;
    document.documentElement.lang = l;
    [].forEach.call(document.querySelectorAll('.lang-sw button'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-l') === l ? 'true' : 'false'); });
  }

  /* the phone screens sit inside mobile/index.html, which has the switch and passes the choice on */
  var framed = window.self !== window.top;
  if (!framed) {
    var sw = document.createElement('div');
    sw.className = 'lang-sw'; sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Language / Dil');
    sw.innerHTML = '<button type="button" data-l="en" lang="en">EN</button><button type="button" data-l="tr" lang="tr">TR</button>';
    sw.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      try { localStorage.setItem('lang', b.getAttribute('data-l')); } catch (x) {}
      apply(b.getAttribute('data-l'));
    });
    var slot = document.querySelector('[data-lang-slot]');
    if (slot) slot.parentNode.insertBefore(sw, slot);
  }
  window.addEventListener('storage', function (e) { if (e.key === 'lang' && saved() !== lang) apply(saved()); });
  window.addEventListener('pageshow', function () { if (saved() !== lang) apply(saved()); });
  apply(saved());
})();
