/* Frost Fire 2026 chrome: Schedule Now dialog, header "More" menu, click tracking.
 * Loaded (defer) by the shared footer on every page. No framework, no polling.
 *
 *  [data-ff-schedule]  opens the Schedule Now <dialog> (the link still goes to /claim without JS)
 *  [data-ff-view=x]    switches the dialog view (menu | voice)
 *  [data-ff-chat]      closes the dialog and opens the site chat (chat-widget.js)
 *  [data-ff-close]     closes the dialog
 *  [data-track]        every click is sent to the CRM as a cta_click event (attribution.js)
 */
(function () {
  'use strict';
  var dialog = document.getElementById('ff-schedule');

  function track(el) {
    try {
      var api = window.FrostFireAttribution;
      if (!api || typeof api.trackEvent !== 'function') return;
      api.trackEvent('cta_click', {
        cta_type: el.getAttribute('data-track'),
        label: el.getAttribute('data-location') || el.getAttribute('data-step') || undefined,
        value: el.getAttribute('data-value') || undefined,
      });
    } catch (e) { /* tracking never blocks a click */ }
  }

  function openChat() {
    var win = document.getElementById('cw-window');
    var bubble = document.getElementById('cw-bubble');
    if (bubble && !(win && win.classList.contains('open'))) bubble.click();
    else if (!bubble) window.location.href = 'tel:9192304439';
  }

  function show(view) {
    if (!dialog) return;
    dialog.setAttribute('data-view', view || 'menu');
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
  }

  function close() {
    if (!dialog) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    dialog.setAttribute('data-view', 'menu');
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var tracked = t.closest('[data-track]');
    // tel: links are already counted by attribution.js as click_to_call.
    if (tracked && !/^tel:/.test(tracked.getAttribute('href') || '')) track(tracked);

    if (dialog && t === dialog) return close(); // click on the backdrop
    var opener = t.closest('[data-ff-schedule]');
    if (opener && dialog) {
      e.preventDefault();
      var menu = document.getElementById('ff-menu');
      if (menu && !menu.hidden) {
        menu.hidden = true;
        var btn = document.querySelector('[aria-controls="ff-menu"]');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }
      return show('menu');
    }
    var view = t.closest('[data-ff-view]');
    if (view) return show(view.getAttribute('data-ff-view'));
    if (t.closest('[data-ff-chat]')) { close(); return openChat(); }
    if (t.closest('[data-ff-close]')) return close();

    // Close an open "More" menu when the click lands outside it.
    var more = document.querySelectorAll('details.ff-more[open]');
    for (var i = 0; i < more.length; i++) if (!more[i].contains(t)) more[i].removeAttribute('open');
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var more = document.querySelector('details.ff-more[open]');
    if (more) {
      more.removeAttribute('open');
      var s = more.querySelector('summary');
      if (s) s.focus();
    }
  });

  if (dialog) dialog.addEventListener('close', function () { dialog.setAttribute('data-view', 'menu'); });
})();
