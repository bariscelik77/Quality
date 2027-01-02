// Optional "Tell us about you" sign-up and the privacy note.
// The form posts to Formspree (a form service for static sites). Until the real form id replaces
// YOUR_FORM_ID in index.html (data-endpoint on #joinForm), the sign-up card stays hidden. Live form: xjyrbgyn.
// Videos and activity files are never part of this: only what the visitor types in the form is sent.
(function () {
  var L = function (en, tr) { return window.I18N ? window.I18N.L(en, tr) : en; };
  var card = document.getElementById('joinCard'), form = document.getElementById('joinForm');
  var privacy = document.getElementById('privacy');
  var endpoint = form.getAttribute('data-endpoint') || '';
  var KEY = 'reelmetry-joined';

  // the privacy note opens when any "#privacy" link is clicked
  function openPrivacy(e) {
    if (e) e.preventDefault();
    privacy.open = true;
    privacy.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href="#privacy"]');
    if (a) openPrivacy(e);
  });
  if (location.hash === '#privacy') openPrivacy();

  if (!/^https:\/\/formspree\.io\/f\/[A-Za-z0-9]+$/.test(endpoint) || /YOUR_FORM_ID/.test(endpoint)) return; // not set up yet
  card.hidden = false;

  var msg = document.getElementById('joinMsg'), btn = document.getElementById('joinBtn');
  var del = document.getElementById('joinDel'), consent = document.getElementById('joinConsent');
  var joined = false;
  try { joined = !!localStorage.getItem(KEY); } catch (e) {}
  if (joined) msg.textContent = L('Thanks, you are already signed up on this browser.', 'Teşekkürler, bu tarayıcıda zaten kayıtlısınız.');

  // "delete my details" only needs the email
  del.onchange = function () {
    [].forEach.call(form.querySelectorAll('.join-fields'), function (d) { d.hidden = del.checked; });
  };

  form.onsubmit = function (e) {
    e.preventDefault();
    var email = form.elements.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = L('Please enter a valid email.', 'Lütfen geçerli bir e-posta girin.'); form.elements.email.focus(); return; }
    if (!del.checked && !consent.checked) { msg.textContent = L('Please tick the box to agree to the privacy note.', 'Lütfen gizlilik notunu kabul etmek için kutuyu işaretleyin.'); return; }
    var data = new FormData();
    data.append('request', del.checked ? 'DELETE my details' : 'sign-up');
    data.append('email', email);
    if (!del.checked) {
      data.append('name', form.elements.name.value.trim());
      data.append('handle', form.elements.handle.value.trim());
      data.append('updates', form.elements.updates.checked ? 'yes' : 'no');
      data.append('consent', 'yes, ' + new Date().toISOString());
    }
    data.append('language', window.I18N ? window.I18N.lang : 'en');
    data.append('_gotcha', form.elements._gotcha.value);
    data.append('_subject', del.checked ? 'Reelmetry: deletion request' : 'Reelmetry: new sign-up');
    btn.disabled = true; msg.textContent = L('Sending…', 'Gönderiliyor…');
    fetch(endpoint, { method: 'POST', body: data, headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); })
      .then(function () {
        if (del.checked) {
          try { localStorage.removeItem(KEY); } catch (e) {}
          msg.textContent = L('Got it. Your details will be deleted within 30 days.', 'Alındı. Bilgileriniz 30 gün içinde silinecek.');
        } else {
          try { localStorage.setItem(KEY, '1'); } catch (e) {}
          msg.textContent = L('Thanks! Happy riding.', 'Teşekkürler! İyi sürüşler.');
          if (window.gtag) window.gtag('event', 'sign_up', { method: 'reelmetry_form' });
        }
        form.reset(); del.onchange();
      })
      .catch(function () { msg.textContent = L('Could not send. Please try again later.', 'Gönderilemedi. Lütfen daha sonra tekrar deneyin.'); })
      .then(function () { btn.disabled = false; });
  };
})();
