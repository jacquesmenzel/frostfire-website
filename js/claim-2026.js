/* /claim: book the $14.44 diagnostic, one question per screen.
 * Steps: issue → equipment → when → arrival windows → contact (name, mobile, address, note, text/call).
 * Residential by default; /claim?type=commercial (linked from /commercial) quietly sets Commercial and
 * shows the commercial equipment list. There is no type question.
 * The finished request goes to the CRM through attribution.js (FrostFireAttribution.trackLead), the same
 * call and payload shape as every data-ff-lead form on the site, with a direct POST as fallback.
 * Every control carries data-track / data-step / data-value (inputs: data-field).
 */
(function () {
  'use strict';
  var root = document.getElementById('claim-step');
  if (!root) return;

  var PHONE = '(919) 230-4439';
  var TEL = 'tel:9192304439';
  var STEPS = ['issue', 'equipment', 'urgency', 'windows', 'contact'];
  var QUESTIONS = {
    issue: "What's going on?",
    equipment: 'What equipment, if known?',
    urgency: 'When do you need us?',
    windows: 'Which arrival windows work for you?',
    contact: 'Where should we come?',
  };
  var SLOTS = ['8-12', '12-4', '3-7'];
  var OPTIONS = {
    type: [['residential', 'Residential'], ['commercial', 'Commercial']],
    issue: [['no-cooling', 'No cooling'], ['no-heat', 'No heat'], ['noise-or-leak', 'Noise or leak'],
      ['second-opinion', 'Second opinion on a quote'], ['maintenance', 'Maintenance'], ['other', 'Other']],
    equipment: [['central-ac', 'Central AC'], ['heat-pump', 'Heat pump'], ['gas-furnace', 'Gas furnace'], ['not-sure', 'Not sure']],
    equipmentCommercial: [['rooftop-unit', 'Rooftop unit'], ['walk-in', 'Walk-in cooler or freezer'], ['central-ac', 'Central AC'],
      ['heat-pump', 'Heat pump'], ['gas-furnace', 'Gas furnace'], ['not-sure', 'Not sure']],
    urgency: [['today', 'Today (urgent)'], ['24-hours', 'Within 24 hours'], ['few-days', 'In the next few days'],
      ['2-weeks', 'Within 2 weeks'], ['not-sure', 'Not sure yet']],
    windows: [['8-12', '8 AM – 12 PM'], ['12-4', '12 – 4 PM'], ['3-7', '3 – 7 PM'], ['any', 'Any time / all day']],
    contact_pref: [['text', 'Text'], ['call', 'Call']],
  };
  var CHECK = '<span class="claim-chip__box" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function label(list, value) {
    list = OPTIONS[list] || [];
    for (var i = 0; i < list.length; i++) if (list[i][0] === value) return list[i][1];
    return '';
  }
  var trim = function (v) { return String(v == null ? '' : v).trim(); };
  var isZip = function (v) { return /^\d{5}$/.test(trim(v)); };
  var isMobile = function (v) {
    var d = String(v || '').replace(/\D/g, '');
    return d.length === 10 || (d.length === 11 && d.charAt(0) === '1');
  };

  var commercial = new URLSearchParams(location.search).get('type') === 'commercial';
  var a = { type: commercial ? 'commercial' : 'residential', windows: [], contact_pref: [] };
  var equipmentList = commercial ? 'equipmentCommercial' : 'equipment';
  var step = 0;
  var error = '';
  var errorField = '';
  var sending = false;
  var moved = false;

  function windowsText() {
    var w = a.windows;
    if (SLOTS.every(function (s) { return w.indexOf(s) !== -1; })) {
      return 'Any time (' + SLOTS.map(function (s) { return label('windows', s); }).join(', ') + ')';
    }
    return SLOTS.filter(function (s) { return w.indexOf(s) !== -1; }).map(function (s) { return label('windows', s); }).join(', ');
  }
  function prefText() {
    return a.contact_pref.length ? a.contact_pref.map(function (p) { return label('contact_pref', p); }).join(' or ') : 'No preference';
  }
  function addressText() {
    return [trim(a.street), [trim(a.city), trim(a.zip)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  }

  // Single choice: one tap answers and moves on.
  function choices(name, list, cols) {
    return '<div class="claim-choices' + (cols ? ' claim-choices--' + cols : '') + '">' +
      OPTIONS[list].map(function (o) {
        return '<button type="button" class="claim-choice" aria-pressed="' + (a[name] === o[0]) + '" data-pick="' + name +
          '" data-value="' + esc(o[0]) + '" data-track="claim-option" data-step="' + name + '">' + esc(o[1]) + '</button>';
      }).join('') + '</div>';
  }
  // Multi choice: toggles in place (no re-render, so focus stays put).
  function chips(name, labelledby, cls) {
    return '<div class="claim-chips' + (cls ? ' ' + cls : '') + '" role="group" aria-labelledby="' + labelledby + '">' +
      OPTIONS[name].map(function (o) {
        return '<button type="button" class="claim-chip" aria-pressed="' + chipOn(name, o[0]) + '" data-toggle="' + name +
          '" data-value="' + esc(o[0]) + '" data-track="claim-toggle" data-step="' + (name === 'windows' ? 'windows' : 'contact') + '">' +
          CHECK + '<span>' + esc(o[1]) + '</span></button>';
      }).join('') + '</div>';
  }
  function chipOn(name, value) {
    if (name === 'windows' && value === 'any') return SLOTS.every(function (s) { return a.windows.indexOf(s) !== -1; });
    return a[name].indexOf(value) !== -1;
  }
  function syncChips() {
    var list = root.querySelectorAll('[data-toggle]');
    for (var i = 0; i < list.length; i++) {
      list[i].setAttribute('aria-pressed', String(chipOn(list[i].getAttribute('data-toggle'), list[i].getAttribute('data-value'))));
    }
  }
  function toggle(name, value) {
    var cur = a[name];
    if (name === 'windows' && value === 'any') {
      a.windows = chipOn('windows', 'any') ? [] : SLOTS.slice();
    } else if (cur.indexOf(value) !== -1) {
      a[name] = cur.filter(function (v) { return v !== value; });
    } else {
      a[name] = cur.concat(value);
      if (name === 'windows') a.windows = SLOTS.filter(function (s) { return a.windows.indexOf(s) !== -1; });
    }
  }

  function field(id, name, lbl, value, attrs) {
    var bad = errorField === name;
    return '<div class="claim-f claim-f--' + name + '"><label class="ff-label" for="' + id + '">' + lbl + '</label>' +
      '<input id="' + id + '" name="' + name + '" class="ff-field claim-big" value="' + esc(value) + '" ' + attrs +
      (bad ? ' aria-invalid="true" aria-describedby="claim-error"' : '') + ' data-track="claim-input" data-step="contact" data-field="' + name + '"></div>';
  }

  function render() {
    var key = STEPS[step];
    var html;
    if (!key) {
      var first = trim(a.name).split(/\s+/)[0];
      var rows = [
        ['Offer', '$14.44 HVAC Diagnostic · Normally $99 · 85% OFF · SAVE $84.56'],
        ['Service', label('type', a.type)], ["What's going on", label('issue', a.issue)], ['Equipment', label(equipmentList, a.equipment)],
        ['When', label('urgency', a.urgency)], ['Arrival windows', windowsText()], ['Address', addressText()],
        ['Name', trim(a.name)], ['Mobile number', trim(a.phone)], ['Contact by', prefText()],
      ];
      if (trim(a.note)) rows.push(['Note', trim(a.note)]);
      html = '<div data-clarity-mask="true" data-claim-step="confirmation" data-step-number="' + (STEPS.length + 1) + '" data-step-count="' + STEPS.length + '">' +
        '<p class="ff-eyebrow">Request received</p>' +
        '<h1 id="claim-h" tabindex="-1" class="claim-h">$14.44 offer applied</h1>' +
        '<p class="claim-thanks">Thanks, ' + esc(first) + '. We\'ll reach out to confirm your arrival time.</p>' +
        '<dl class="claim-summary">' + rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>' +
        '<a href="' + TEL + '" class="ff-btn ff-btn-xl ff-btn-flame claim-call" data-track="call" data-location="claim" data-step="confirmation">Call ' + PHONE + '</a></div>';
    } else {
      var body = '';
      if (key === 'issue') body = choices('issue', 'issue', 2);
      if (key === 'equipment') body = choices('equipment', equipmentList, 2);
      if (key === 'urgency') body = choices('urgency', 'urgency');
      if (key === 'windows') {
        body = '<p class="ff-label" id="claim-windows-label">Pick all that work</p>' + chips('windows', 'claim-windows-label', 'claim-chips--w');
      }
      if (key === 'contact') {
        body = '<div class="claim-fields">' +
          field('claim-name', 'name', 'Full name', a.name, 'autocomplete="name" autocapitalize="words" enterkeyhint="next"') +
          field('claim-phone', 'phone', 'Mobile number', a.phone, 'type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(919) 555-0123" enterkeyhint="next"') +
          '<fieldset class="claim-set"><legend class="ff-label">Service address</legend><div class="claim-addr">' +
          field('claim-street', 'street', 'Street', a.street, 'autocomplete="address-line1" enterkeyhint="next"') +
          field('claim-city', 'city', 'City', a.city, 'autocomplete="address-level2" autocapitalize="words" enterkeyhint="next"') +
          field('claim-zip', 'zip', 'ZIP', a.zip, 'inputmode="numeric" pattern="[0-9]*" autocomplete="postal-code" maxlength="5" enterkeyhint="next"') +
          '</div></fieldset>' +
          '<div><label class="ff-label" for="claim-note">Anything we should know? <span class="claim-opt">(optional)</span></label>' +
          '<textarea id="claim-note" name="note" class="ff-field claim-note" rows="3" maxlength="500" data-track="claim-input" data-step="contact" data-field="note">' +
          esc(a.note) + '</textarea></div>' +
          '<div><p class="ff-label" id="claim-pref-label">Best way to reach you</p>' + chips('contact_pref', 'claim-pref-label', 'claim-chips--2') +
          '<p class="claim-hint">Text is usually the fastest way to reach us.</p></div></div>';
      }
      var last = key === 'contact';
      html = '<form id="claim-form" novalidate data-claim-step="' + key + '" data-step-number="' + (step + 1) + '" data-step-count="' + STEPS.length + '">' +
        '<div class="claim-top"><p>Step ' + (step + 1) + ' of ' + STEPS.length + '</p><a href="' + TEL + '" class="ff-link" data-track="call" data-location="claim" data-step="' + key + '">' + PHONE + '</a></div>' +
        '<div class="claim-progress" role="progressbar" aria-label="Booking progress" aria-valuemin="1" aria-valuemax="' + STEPS.length + '" aria-valuenow="' + (step + 1) +
        '"><span style="width:' + ((step + 1) / STEPS.length * 100) + '%"></span></div>' +
        '<h1 id="claim-h" tabindex="-1" class="claim-h">' + esc(QUESTIONS[key]) + '</h1>' +
        '<div class="claim-body">' + body + (error ? '<p id="claim-error" role="alert" class="claim-error">' + esc(error) + '</p>' : '') + '</div>' +
        '<div class="claim-nav"><button type="button" class="ff-btn ff-btn-xl ff-btn-outline" data-back' + (step === 0 ? ' disabled' : '') +
        ' data-track="claim-back" data-step="' + key + '" data-value="back">Back</button>' +
        '<button type="submit" class="ff-btn ff-btn-xl ff-btn-flame"' + (sending ? ' disabled' : '') + ' data-track="' + (last ? 'claim-submit' : 'claim-next') +
        '" data-step="' + key + '" data-value="' + (last ? 'submit' : 'next') + '">' + (last ? (sending ? 'Sending…' : 'Claim Offer Now') : 'Next') + '</button></div></form>';
    }
    root.innerHTML = html;
    if (moved) {
      var h = document.getElementById('claim-h');
      if (h) h.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  function go(n) { moved = true; error = ''; errorField = ''; step = n; render(); }

  // Returns [message, field name] for the first problem on this step, or ['', ''].
  function problem() {
    var key = STEPS[step];
    if (key === 'windows') return a.windows.length ? ['', ''] : ['Choose at least one arrival window.', ''];
    if (key === 'contact') {
      if (!trim(a.name)) return ['Enter your full name.', 'name'];
      if (!isMobile(a.phone)) return ['Enter a 10-digit mobile number.', 'phone'];
      if (!trim(a.street)) return ['Enter the street address.', 'street'];
      if (!trim(a.city)) return ['Enter the city.', 'city'];
      if (!isZip(a.zip)) return ['Enter a 5-digit ZIP code.', 'zip'];
      return ['', ''];
    }
    return a[key] ? ['', ''] : ['Choose one to continue.', ''];
  }

  function buildLead() {
    var api = window.FrostFireAttribution;
    var typeLabel = label('type', a.type);
    var issueLabel = label('issue', a.issue);
    var lines = [
      '$14.44 HVAC diagnostic offer (normally $99) — booked online at /claim',
      'Service type: ' + typeLabel,
      'Issue: ' + issueLabel,
      'Equipment: ' + label(equipmentList, a.equipment),
      'When: ' + label('urgency', a.urgency),
      'Arrival windows: ' + windowsText(),
      'Address: ' + addressText(),
      'Contact preference: ' + prefText(),
    ];
    if (trim(a.note)) lines.push('Note: ' + trim(a.note));
    return {
      context: api && typeof api.getContext === 'function' ? api.getContext() : {
        website: 'frostfire', session_key: sessionStorage.getItem('ff_session_key') || 'manual-session',
        page_url: location.href, page_path: location.pathname, page_title: document.title, page_type: 'claim', user_agent: navigator.userAgent,
      },
      lead_channel: 'form',
      full_name: trim(a.name),
      email: null,
      phone: trim(a.phone),
      service_requested: issueLabel + (commercial ? ' (Commercial)' : ''),
      city: trim(a.city),
      address: trim(a.street),
      message: lines.join('\n'),
      details: {
        source_page: location.pathname,
        cta_type: 'claim_offer',
        form_id: 'claim',
        zip: trim(a.zip),
        offer: 'diagnostic-14.44',
        claim: {
          type: a.type,
          issue: a.issue,
          equipment: a.equipment,
          urgency: a.urgency,
          windows: a.windows.slice(),
          windows_any: chipOn('windows', 'any'),
          address: { street: trim(a.street), city: trim(a.city), zip: trim(a.zip) },
          contact_pref: a.contact_pref.slice(),
          note: trim(a.note),
        },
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
    var multi = t.getAttribute('data-toggle');
    if (multi) {
      toggle(multi, t.getAttribute('data-value'));
      syncChips();
      if (error && multi === 'windows' && a.windows.length) { error = ''; var err = document.getElementById('claim-error'); if (err) err.remove(); }
      return;
    }
    var name = t.getAttribute('data-pick');
    if (!name) return;
    a[name] = t.getAttribute('data-value');
    go(step + 1);
  });

  root.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'claim-zip') t.value = t.value.replace(/\D/g, '').slice(0, 5);
    var f = t.getAttribute && t.getAttribute('data-field');
    if (f) a[f] = t.value;
    // Once the flagged field is edited, drop its stale error.
    if (error && f && f === errorField) {
      error = ''; errorField = '';
      t.removeAttribute('aria-invalid'); t.removeAttribute('aria-describedby');
      var err = document.getElementById('claim-error'); if (err) err.remove();
    }
  });

  // Enter / the keyboard's "next" key moves to the next field instead of submitting half-filled.
  root.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key !== 'Enter' || t.tagName !== 'INPUT' || STEPS[step] !== 'contact') return;
    var order = ['name', 'phone', 'street', 'city', 'zip'];
    var i = order.indexOf(t.getAttribute('data-field'));
    if (i === -1 || i === order.length - 1) return;
    e.preventDefault();
    var next = root.querySelector('[data-field="' + order[i + 1] + '"]');
    if (next) next.focus();
  });

  root.addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending) return;
    var p = problem();
    error = p[0];
    errorField = p[1];
    if (error) {
      render();
      var f = errorField ? root.querySelector('[data-field="' + errorField + '"]') : null;
      if (f) f.focus();
      else { var h = document.getElementById('claim-error'); if (h) h.scrollIntoView({ block: 'nearest' }); }
      return;
    }
    if (STEPS[step] === 'contact') return send();
    go(step + 1);
  });

  render();
})();
