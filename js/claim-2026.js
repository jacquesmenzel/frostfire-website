/* /claim: book the $14.44 diagnostic, one question per screen (Lovable claim.tsx + lib/claim.ts).
 * The finished request goes to the CRM through attribution.js (FrostFireAttribution.trackLead), the same
 * call and payload shape as every data-ff-lead form on the site. /claim?type=commercial starts with
 * "Commercial" already chosen. Every button carries data-track / data-step / data-value.
 */
(function () {
  'use strict';
  var root = document.getElementById('claim-step');
  if (!root) return;

  var PHONE = '(919) 230-4439';
  var TEL = 'tel:9192304439';
  var STEPS = ['type', 'issue', 'equipment', 'zip', 'window', 'contact'];
  var QUESTIONS = {
    type: 'Residential or commercial?',
    issue: "What's going on?",
    equipment: 'What equipment, if known?',
    zip: "What's your ZIP code?",
    window: 'Preferred arrival window',
    contact: 'Name and mobile number',
  };
  var OPTIONS = {
    type: [['residential', 'Residential'], ['commercial', 'Commercial']],
    issue: [['no-cooling', 'No cooling'], ['no-heat', 'No heat'], ['noise-or-leak', 'Noise or leak'],
      ['second-opinion', "Second opinion on another company's quote"], ['maintenance', 'Maintenance'], ['other', 'Other']],
    equipment: [['central-ac', 'Central AC'], ['heat-pump', 'Heat pump'], ['gas-furnace', 'Gas furnace'],
      ['rooftop-unit', 'Rooftop unit'], ['walk-in', 'Walk-in cooler or freezer'], ['not-sure', 'Not sure']],
    window: [['8-12', '8 am – 12 pm'], ['12-4', '12 – 4 pm'], ['3-7', '3 – 7 pm']],
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function label(step, value) {
    var list = OPTIONS[step] || [];
    for (var i = 0; i < list.length; i++) if (list[i][0] === value) return list[i][1];
    return '';
  }
  // The next four days after today, in America/New_York.
  function nextDays() {
    var parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(new Date()).split('-').map(Number);
    var fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
    var out = [];
    for (var i = 1; i <= 4; i++) {
      var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + i, 12));
      out.push([d.toISOString().slice(0, 10), fmt.format(d)]);
    }
    return out;
  }
  var DAYS = nextDays();
  var isZip = function (v) { return /^\d{5}$/.test(String(v || '').trim()); };
  var isMobile = function (v) {
    var d = String(v || '').replace(/\D/g, '');
    return d.length === 10 || (d.length === 11 && d.charAt(0) === '1');
  };

  var params = new URLSearchParams(location.search);
  var a = {};
  var step = 0;
  if (params.get('type') === 'commercial') { a.type = 'commercial'; step = 1; }
  var error = '';
  var sending = false;
  var moved = false;

  function choices(name, list, small) {
    return '<div class="claim-choices' + (list.length > 3 ? ' claim-choices--2' : '') + (small ? ' claim-choices--4' : '') + '">' +
      list.map(function (o) {
        var on = (name === 'day' ? a.day : a[name]) === o[0];
        return '<button type="button" class="claim-choice' + (small ? ' claim-choice--small' : '') + '" aria-pressed="' + on +
          '" data-pick="' + name + '" data-value="' + esc(o[0]) + '" data-track="' + (name === 'day' ? 'claim-day' : 'claim-option') +
          '" data-step="' + (name === 'day' ? 'window' : name) + '">' + esc(o[1]) + '</button>';
      }).join('') + '</div>';
  }

  function render() {
    var key = STEPS[step];
    var html;
    if (!key) {
      var first = String(a.name || '').trim().split(/\s+/)[0];
      var dayLabel = (DAYS.filter(function (d) { return d[0] === a.day; })[0] || [, ''])[1];
      var rows = [
        ['Offer', '$14.44 HVAC Diagnostic · Normally $99 · 85% OFF · SAVE $84.56'],
        ['Service', label('type', a.type)], ["What's going on", label('issue', a.issue)], ['Equipment', label('equipment', a.equipment)],
        ['ZIP code', a.zip], ['Arrival window', dayLabel + ' · ' + label('window', a.window)], ['Name', a.name], ['Mobile number', a.phone],
      ];
      html = '<div data-claim-step="confirmation" data-step-number="' + (STEPS.length + 1) + '" data-step-count="' + STEPS.length + '">' +
        '<p class="ff-eyebrow">Request received</p>' +
        '<h1 id="claim-h" tabindex="-1" class="claim-h">$14.44 offer applied</h1>' +
        '<p class="claim-thanks">Thanks, ' + esc(first) + '.</p>' +
        '<dl class="claim-summary">' + rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>' +
        '<a href="' + TEL + '" class="ff-btn ff-btn-xl ff-btn-flame claim-call" data-track="call" data-location="claim" data-step="confirmation">Call ' + PHONE + '</a></div>';
    } else {
      var body = '';
      if (OPTIONS[key] && key !== 'window') body = choices(key, OPTIONS[key]);
      if (key === 'zip') {
        body = '<label class="ff-label" for="claim-zip">ZIP code</label><input id="claim-zip" name="zip" class="ff-field claim-big" inputmode="numeric" autocomplete="postal-code" maxlength="5" value="' +
          esc(a.zip) + '"' + (error ? ' aria-invalid="true" aria-describedby="claim-error"' : '') + ' data-track="claim-input" data-step="zip">';
      }
      if (key === 'window') {
        body = '<p class="ff-label" id="claim-day-label">In the next few days</p><div role="group" aria-labelledby="claim-day-label">' + choices('day', DAYS, true) + '</div>' +
          '<p class="ff-label claim-gap" id="claim-window-label">Arrival window</p><div role="group" aria-labelledby="claim-window-label">' + choices('window', OPTIONS.window) + '</div>';
      }
      if (key === 'contact') {
        body = '<div class="claim-fields"><div><label class="ff-label" for="claim-name">Name</label><input id="claim-name" name="name" class="ff-field claim-big" autocomplete="name" value="' +
          esc(a.name) + '" data-track="claim-input" data-step="contact" data-field="name"></div>' +
          '<div><label class="ff-label" for="claim-phone">Mobile number</label><input id="claim-phone" name="phone" type="tel" class="ff-field claim-big" autocomplete="tel" value="' +
          esc(a.phone) + '" data-track="claim-input" data-step="contact" data-field="phone"></div></div>';
      }
      html = '<form id="claim-form" novalidate data-claim-step="' + key + '" data-step-number="' + (step + 1) + '" data-step-count="' + STEPS.length + '">' +
        '<div class="claim-top"><p>Step ' + (step + 1) + ' of ' + STEPS.length + '</p><a href="' + TEL + '" class="ff-link" data-track="call" data-location="claim" data-step="' + key + '">' + PHONE + '</a></div>' +
        '<div class="claim-progress" role="progressbar" aria-label="Booking progress" aria-valuemin="1" aria-valuemax="' + STEPS.length + '" aria-valuenow="' + (step + 1) +
        '"><span style="width:' + ((step + 1) / STEPS.length * 100) + '%"></span></div>' +
        '<h1 id="claim-h" tabindex="-1" class="claim-h">' + esc(QUESTIONS[key]) + '</h1>' +
        '<div class="claim-body">' + body + (error ? '<p id="claim-error" role="alert" class="claim-error">' + esc(error) + '</p>' : '') + '</div>' +
        '<div class="claim-nav"><button type="button" class="ff-btn ff-btn-xl ff-btn-outline" data-back' + (step === 0 ? ' disabled' : '') +
        ' data-track="claim-back" data-step="' + key + '">Back</button>' +
        '<button type="submit" class="ff-btn ff-btn-xl ff-btn-flame"' + (sending ? ' disabled' : '') + ' data-track="' + (key === 'contact' ? 'claim-submit' : 'claim-next') +
        '" data-step="' + key + '">' + (key === 'contact' ? (sending ? 'Sending…' : 'Claim Offer Now') : 'Next') + '</button></div></form>';
    }
    root.innerHTML = html;
    if (moved) {
      var h = document.getElementById('claim-h');
      if (h) h.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  function go(n) { moved = true; error = ''; step = n; render(); }

  function problem() {
    var key = STEPS[step];
    if (key === 'zip') return isZip(a.zip) ? '' : 'Enter a 5-digit ZIP code.';
    if (key === 'contact') {
      if (!String(a.name || '').trim()) return 'Enter your name.';
      return isMobile(a.phone) ? '' : 'Enter a 10-digit mobile number.';
    }
    if (key === 'window' && !a.day) a.day = DAYS[0][0];
    return a[key] ? '' : 'Choose one to continue.';
  }

  function buildLead() {
    var api = window.FrostFireAttribution;
    var dayLabel = (DAYS.filter(function (d) { return d[0] === a.day; })[0] || [, ''])[1];
    var typeLabel = label('type', a.type);
    var issueLabel = label('issue', a.issue);
    var message = [
      '$14.44 HVAC diagnostic offer (normally $99) — booked online at /claim',
      'Service type: ' + typeLabel,
      'Issue: ' + issueLabel,
      'Equipment: ' + label('equipment', a.equipment),
      'ZIP: ' + a.zip,
      'Preferred arrival: ' + dayLabel + ' (' + a.day + '), ' + label('window', a.window),
    ].join('\n');
    return {
      context: api && typeof api.getContext === 'function' ? api.getContext() : {
        website: 'frostfire', session_key: sessionStorage.getItem('ff_session_key') || 'manual-session',
        page_url: location.href, page_path: location.pathname, page_title: document.title, page_type: 'claim', user_agent: navigator.userAgent,
      },
      lead_channel: 'form',
      full_name: String(a.name || '').trim(),
      email: null,
      phone: String(a.phone || '').trim(),
      service_requested: issueLabel + ' (' + typeLabel + ')',
      city: null,
      address: null,
      message: message,
      details: {
        source_page: location.pathname,
        cta_type: 'claim_offer',
        form_id: 'claim',
        zip: a.zip,
        offer: 'diagnostic-14.44',
        claim: { type: a.type, issue: a.issue, equipment: a.equipment, zip: a.zip, day: a.day, window: a.window },
      },
    };
  }

  function send() {
    var lead = buildLead();
    var api = window.FrostFireAttribution;
    var post = api && typeof api.trackLead === 'function' ? api.trackLead(lead) : fetch('/api/v1/public/website/lead', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead),
    }).then(function (r) { if (!r.ok) throw new Error('Lead submit failed (' + r.status + ')'); return r; });
    sending = true;
    render();
    return Promise.resolve(post).then(function () {
      sending = false;
      try { if (api && api.trackEvent) api.trackEvent('form_submit', { lead_channel: 'form', cta_type: 'claim_offer' }); } catch (e) { /* ignore */ }
      go(STEPS.length);
    }, function () {
      sending = false;
      error = 'We hit a temporary issue sending your request. Please call ' + PHONE + ' and we will book it right away.';
      render();
    });
  }

  root.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('button') : null;
    if (!t || t.disabled) return;
    if (t.hasAttribute('data-back')) return go(Math.max(0, step - 1));
    var name = t.getAttribute('data-pick');
    if (!name) return;
    a[name] = t.getAttribute('data-value');
    if (name === 'day') { render(); return; }
    if (name === 'window' && !a.day) a.day = DAYS[0][0];
    go(step + 1);
  });

  root.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'claim-zip') { t.value = t.value.replace(/\D/g, '').slice(0, 5); a.zip = t.value; }
    if (t.id === 'claim-name') a.name = t.value;
    if (t.id === 'claim-phone') a.phone = t.value;
  });

  root.addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending) return;
    error = problem();
    if (error) {
      render();
      var f = root.querySelector('input');
      if (f) f.focus();
      return;
    }
    if (STEPS[step] === 'contact') return send();
    go(step + 1);
  });

  render();
})();
