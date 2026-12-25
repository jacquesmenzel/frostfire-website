(function() {
  const scriptBase = (document.currentScript && document.currentScript.src) || '';
  const resolveSibling = function (relativePath) {
    return scriptBase.includes('/')
      ? scriptBase.replace(/chat-widget\.js(?:\?.*)?$/, relativePath)
      : relativePath;
  };
  const loadScript = function (src, onDone, async) {
    const existing = Array.from(document.getElementsByTagName('script')).find(function (tag) {
      return tag.src === src;
    });
    if (existing) {
      if (onDone) onDone();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = async !== false;
    script.onload = function () {
      if (onDone) onDone();
    };
    script.onerror = function () {
      if (onDone) onDone();
    };
    document.head.appendChild(script);
  };

  if (!window.FrostFireAttribution) {
    const attrSrc = resolveSibling('js/attribution.js');
    const configSrc = resolveSibling('js/analytics-config.js');
    loadScript(configSrc, function () {
      loadScript(attrSrc, null, false);
    }, false);
  }

  // Phones get a light touch: no review toast, and a small "Hi!! Need help?" tag instead of the big greeting card.
  const IS_PHONE = window.matchMedia('(max-width: 768px), (hover: none) and (pointer: coarse)').matches;

  // Google Reviews social-proof toast (async; does not block chat). Desktop only.
  if (!IS_PHONE && !window.FF_REVIEWS_TOAST_LOADED && !(window.FF_REVIEWS_TOAST && window.FF_REVIEWS_TOAST.enabled === false)) {
    window.FF_REVIEWS_TOAST_LOADED = true;
    loadScript(resolveSibling('js/google-reviews-toast.js'), null, true);
  }

  const CONFIG = {
    // Use same-origin endpoints (Cloudflare Pages worker proxies to Fly.io).
    // This avoids cross-origin/CORS failures and enables history polling for human takeover.
    apiUrl: '/api/v1/website-chat/message',
    historyUrl: '/api/v1/website-chat/history',
    streamUrl: '/api/v1/website-chat/stream',
    website: 'frostfire',
    brandName: 'Frost Fire Heating And Cooling',
    brandColor: '#1e40af',
    brandColorLight: '#3b82f6',
    proactiveMessage: "Hey! 👋 This is Sarah. Thanks for checking out our website! I'm a live rep and I'm actually online right now. If you have any questions or would like to schedule an appointment, I'm here to help!",
    // Resolve next to chat-widget.js so pages in subfolders (/services/, /lp/...) get the avatar too.
    avatarUrl: resolveSibling('images/sarah-avatar.jpg'),
    proactiveDelay: 30000,
    phoneNudgeDelay: 15000,
    phoneNudgeText: 'Hi!! 👋 Need help?',
    // Slow fallback poll — primary updates come via SSE when available.
    // Never re-render the thread unless message content actually changed (avoids 2s flash).
    pollIntervalMs: 12000,
  };

  let sessionId = localStorage.getItem('chat_session_' + CONFIG.website) || null;
  let isOpen = false;
  let hasProactiveShown = false;
  let unreadCount = 0;
  let serverThread = [];
  let pollHandle = null;
  let eventSource = null;
  let lastThreadFingerprint = null;

  function getAttributionApi() {
    return window.FrostFireAttribution && typeof window.FrostFireAttribution.getContext === 'function'
      ? window.FrostFireAttribution
      : null;
  }

  // --- Styles ---
  const style = document.createElement('style');
  style.textContent = `
    #cw-container * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    #cw-bubble {
      position: fixed; bottom: 24px; right: 24px; width: 64px; height: 64px;
      background: ${CONFIG.brandColor}; border-radius: 50%; cursor: pointer;
      box-shadow: 0 4px 24px rgba(0,0,0,0.25); display: flex; align-items: center;
      justify-content: center; z-index: 99999; transition: transform 0.3s ease, box-shadow 0.3s ease;
    }
    #cw-bubble:hover { transform: scale(1.08); box-shadow: 0 6px 32px rgba(0,0,0,0.35); }
    #cw-bubble svg { width: 30px; height: 30px; fill: white; }
    #cw-badge {
      position: absolute; top: -4px; right: -4px; background: #ef4444; color: white;
      font-size: 12px; font-weight: 700; width: 22px; height: 22px; border-radius: 50%;
      display: none; align-items: center; justify-content: center; border: 2px solid white;
    }
    #cw-window {
      position: fixed; bottom: 100px; right: 24px; width: 380px; max-height: 520px;
      background: white; border-radius: 16px; box-shadow: 0 12px 48px rgba(0,0,0,0.2);
      z-index: 99999; display: flex; flex-direction: column; overflow: hidden;
      transform: scale(0) translateY(20px); opacity: 0; transform-origin: bottom right;
      transition: transform 0.35s cubic-bezier(0.34,1.56,0.64,1), opacity 0.25s ease;
    }
    #cw-window.open { transform: scale(1) translateY(0); opacity: 1; }
    #cw-header {
      background: linear-gradient(135deg, ${CONFIG.brandColor}, ${CONFIG.brandColorLight});
      color: white; padding: 16px 20px; display: flex; align-items: center; gap: 12px; flex-shrink: 0;
    }
    #cw-header-avatar { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; border: 2px solid rgba(255,255,255,0.4); }
    #cw-header-info h3 { font-size: 15px; font-weight: 600; }
    #cw-header-info span { font-size: 12px; opacity: 0.85; display: flex; align-items: center; gap: 4px; }
    #cw-header-info span::before { content: ''; width: 7px; height: 7px; background: #4ade80; border-radius: 50%; display: inline-block; }
    #cw-close { margin-left: auto; background: none; border: none; color: white; cursor: pointer; font-size: 22px; opacity: 0.8; transition: opacity 0.2s; padding: 4px; }
    #cw-close:hover { opacity: 1; }
    #cw-messages {
      flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px;
      min-height: 280px; max-height: 340px; background: #f8fafc;
    }
    #cw-container .cw-msg { display: flex; gap: 8px; max-width: 85%; animation: cwFadeIn 0.3s ease; }
    #cw-container .cw-msg.user { align-self: flex-end; flex-direction: row-reverse; }
    #cw-container .cw-msg-avatar { width: 28px; height: 28px; border-radius: 50%; object-fit: cover; flex-shrink: 0; margin-top: 2px; }
    #cw-container .cw-msg-bubble {
      padding: 10px 14px; border-radius: 16px; font-size: 14px; line-height: 1.45;
      word-wrap: break-word; white-space: pre-wrap;
    }
    #cw-container .cw-msg.assistant .cw-msg-bubble { background: white; color: #1e293b; border: 1px solid #e2e8f0; border-bottom-left-radius: 4px; }
    #cw-container .cw-msg.user .cw-msg-bubble { background: ${CONFIG.brandColor}; color: white; border-bottom-right-radius: 4px; }
    #cw-container .cw-typing { display: flex; gap: 8px; align-items: center; padding: 4px 0; }
    #cw-container .cw-typing-dots { display: flex; gap: 4px; background: white; border: 1px solid #e2e8f0; padding: 10px 14px; border-radius: 16px; border-bottom-left-radius: 4px; }
    #cw-container .cw-typing-dots span { width: 7px; height: 7px; background: #94a3b8; border-radius: 50%; animation: cwBounce 1.4s infinite; }
    #cw-container .cw-typing-dots span:nth-child(2) { animation-delay: 0.2s; }
    #cw-container .cw-typing-dots span:nth-child(3) { animation-delay: 0.4s; }
    #cw-input-area {
      padding: 12px 16px; border-top: 1px solid #e2e8f0; display: flex; gap: 8px; background: white; flex-shrink: 0;
    }
    #cw-input {
      flex: 1; border: 1px solid #d1d5db; border-radius: 24px; padding: 10px 16px;
      font-size: 14px; outline: none; transition: border-color 0.2s; resize: none;
      max-height: 80px; line-height: 1.4;
    }
    #cw-input:focus { border-color: ${CONFIG.brandColor}; }
    #cw-send {
      width: 40px; height: 40px; background: ${CONFIG.brandColor}; border: none; border-radius: 50%;
      cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background 0.2s; flex-shrink: 0;
    }
    #cw-send:hover { background: ${CONFIG.brandColorLight}; }
    #cw-send svg { width: 18px; height: 18px; fill: white; }
    #cw-powered { text-align: center; padding: 6px; font-size: 11px; color: #64748b; background: white; flex-shrink: 0; }
    #cw-proactive {
      position: fixed; bottom: 96px; right: 24px; background: white; border-radius: 16px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.18); padding: 16px; max-width: 320px;
      z-index: 99998; display: flex; gap: 12px; align-items: flex-start;
      transform: scale(0) translateY(10px); opacity: 0; transform-origin: bottom right;
      transition: transform 0.4s cubic-bezier(0.34,1.56,0.64,1), opacity 0.3s ease;
    }
    #cw-proactive.show { transform: scale(1) translateY(0); opacity: 1; }
    #cw-proactive img { width: 44px; height: 44px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
    #cw-proactive p { font-size: 13.5px; line-height: 1.5; color: #334155; }
    #cw-proactive-close {
      position: absolute; top: 8px; right: 10px; background: none; border: none;
      color: #94a3b8; cursor: pointer; font-size: 16px;
    }
    #cw-nudge {
      position: fixed; bottom: 30px; right: 82px; z-index: 99998;
      background: white; color: #1e293b; font-size: 14px; font-weight: 600;
      padding: 9px 14px; border-radius: 18px 18px 4px 18px; white-space: nowrap;
      box-shadow: 0 6px 20px rgba(0,0,0,0.18); cursor: pointer;
      transform: translateY(8px) scale(0.85); transform-origin: bottom right; opacity: 0; pointer-events: none;
      transition: transform 0.35s cubic-bezier(0.34,1.56,0.64,1), opacity 0.25s ease;
    }
    #cw-nudge.show { transform: none; opacity: 1; pointer-events: auto; }
    #cw-bubble.cw-shake { animation: cwShake 0.9s ease-in-out 2; }
    @keyframes cwShake {
      0%, 100% { transform: rotate(0); }
      15% { transform: rotate(-14deg) scale(1.06); }
      30% { transform: rotate(12deg) scale(1.06); }
      45% { transform: rotate(-9deg); }
      60% { transform: rotate(6deg); }
      75% { transform: rotate(-3deg); }
    }
    @media (prefers-reduced-motion: reduce) { #cw-bubble.cw-shake { animation: none; } }
    @keyframes cwFadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes cwBounce { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-6px); } }
    @media (max-width: 480px) {
      #cw-window { width: calc(100vw - 16px); right: 8px; bottom: 80px; max-height: 70vh; }
      #cw-proactive { right: 8px; max-width: calc(100vw - 80px); }
      #cw-bubble { bottom: 16px; right: 16px; width: 56px; height: 56px; }
      #cw-nudge { bottom: 82px; right: 12px; border-radius: 18px 18px 4px 18px; }
    }
    @media (prefers-color-scheme: dark) {
      #cw-window { background: #1e293b; }
      #cw-messages { background: #0f172a; }
      .cw-msg.assistant .cw-msg-bubble { background: #334155; color: #e2e8f0; border-color: #475569; }
      #cw-input-area { background: #1e293b; border-color: #334155; }
      #cw-input { background: #0f172a; border-color: #475569; color: #e2e8f0; }
      #cw-powered { background: #1e293b; color: #64748b; }
      #cw-proactive { background: #1e293b; }
      #cw-proactive p { color: #cbd5e1; }
      .cw-typing-dots { background: #334155; border-color: #475569; }
      .cw-typing-dots span { background: #64748b; }
    }
  `;
  document.head.appendChild(style);

  // --- DOM ---
  const container = document.createElement('div');
  container.id = 'cw-container';
  container.setAttribute('role', 'complementary');
  container.setAttribute('aria-label', 'Chat');
  container.innerHTML = `
    <div id="cw-proactive">
      <img src="${CONFIG.avatarUrl}" alt="Sarah" fetchpriority="low">
      <div>
        <p>${CONFIG.proactiveMessage}</p>
      </div>
      <button id="cw-proactive-close" aria-label="Dismiss">&times;</button>
    </div>
    <div id="cw-nudge" role="button" tabindex="0">${CONFIG.phoneNudgeText}</div>
    <div id="cw-bubble" role="button" tabindex="0" aria-label="Open chat">
      <svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.2L4 17.2V4h16v12z"/><path d="M7 9h2v2H7zm4 0h2v2h-2zm4 0h2v2h-2z"/></svg>
      <div id="cw-badge">1</div>
    </div>
    <div id="cw-window">
      <div id="cw-header">
        <img id="cw-header-avatar" src="${CONFIG.avatarUrl}" alt="Sarah" fetchpriority="low">
        <div id="cw-header-info">
          <h3>Sarah</h3>
          <span>Online now</span>
        </div>
        <button id="cw-close" aria-label="Close chat">&times;</button>
      </div>
      <div id="cw-messages" data-clarity-mask="true"></div>
      <div id="cw-input-area">
        <input id="cw-input" type="text" placeholder="Type a message..." aria-label="Type a message" autocomplete="off">
        <button id="cw-send" aria-label="Send message"><svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg></button>
      </div>
      <div id="cw-powered">Powered by ${CONFIG.brandName}</div>
    </div>
  `;
  document.body.appendChild(container);

  const bubble = document.getElementById('cw-bubble');
  const badge = document.getElementById('cw-badge');
  const win = document.getElementById('cw-window');
  const msgArea = document.getElementById('cw-messages');
  const input = document.getElementById('cw-input');
  const sendBtn = document.getElementById('cw-send');
  const closeBtn = document.getElementById('cw-close');
  const proactive = document.getElementById('cw-proactive');
  const proactiveClose = document.getElementById('cw-proactive-close');

  function toggleChat() {
    isOpen = !isOpen;
    if (isOpen) {
      win.classList.add('open');
      proactive.classList.remove('show');
      unreadCount = 0;
      badge.style.display = 'none';
      renderThread(true); // show proactive message immediately
      fetchHistoryAndRender();
      startLiveUpdates();
      const attributionApi = getAttributionApi();
      if (attributionApi && typeof attributionApi.trackEvent === 'function') {
        attributionApi.trackEvent('chat_open', { lead_channel: 'chat', cta_type: 'chat_bubble' });
      }
      setTimeout(() => input.focus(), 350);
    } else {
      win.classList.remove('open');
      stopLiveUpdates();
    }
  }

  function clearThreadUI() {
    while (msgArea.firstChild) msgArea.removeChild(msgArea.firstChild);
  }

  function threadFingerprint(messages) {
    const items = Array.isArray(messages) ? messages : [];
    return items.map(function (m) {
      return [
        String(m.id || ''),
        String(m.author_type || ''),
        String(m.body || '').trim(),
      ].join('|');
    }).join('\n');
  }

  function renderThread(force) {
    const fp = threadFingerprint(serverThread);
    // Skip DOM rebuild when nothing changed — 2s polling was wiping+repainting the
    // whole thread and causing a visible flash.
    if (!force && lastThreadFingerprint !== null && fp === lastThreadFingerprint) {
      return;
    }
    lastThreadFingerprint = fp;
    clearThreadUI();
    const items = Array.isArray(serverThread) ? serverThread : [];

    if (items.length === 0) {
      // Client-only intro message; not stored server-side.
      addMessage('assistant', CONFIG.proactiveMessage);
      return;
    }

    for (const m of items) {
      const author = String(m.author_type || '').toLowerCase();
      const body = String(m.body || '').trim();
      if (!body) continue;
      addMessage(author === 'visitor' ? 'user' : 'assistant', body);
    }
  }

  function addMessage(role, text) {
    const div = document.createElement('div');
    div.className = 'cw-msg ' + role;
    div.innerHTML = role === 'assistant'
      ? `<img class="cw-msg-avatar" src="${CONFIG.avatarUrl}" alt="Sarah"><div class="cw-msg-bubble">${escHtml(text)}</div>`
      : `<div class="cw-msg-bubble">${escHtml(text)}</div>`;
    msgArea.appendChild(div);
    msgArea.scrollTop = msgArea.scrollHeight;
  }

  async function fetchHistoryAndRender() {
    if (!sessionId) return;
    try {
      const qs = `?session_id=${encodeURIComponent(sessionId)}&website=${encodeURIComponent(CONFIG.website)}&limit=200`;
      const res = await fetch(CONFIG.historyUrl + qs, { method: 'GET' });
      if (!res.ok) return;
      const data = await res.json();
      serverThread = Array.isArray(data.messages) ? data.messages : [];
      renderThread();
    } catch (e) {
      // Silent: widget should keep working even if history polling fails.
    }
  }

  function startLiveUpdates() {
    stopLiveUpdates();
    if (sessionId && typeof EventSource !== 'undefined') {
      try {
        const qs = `?session_id=${encodeURIComponent(sessionId)}&website=${encodeURIComponent(CONFIG.website)}`;
        eventSource = new EventSource(CONFIG.streamUrl + qs);
        const refresh = function () { fetchHistoryAndRender(); };
        eventSource.addEventListener('message', refresh);
        eventSource.addEventListener('mode_change', refresh);
      } catch (e) {
        eventSource = null;
      }
    }
    // Slow backup poll for human takeover / missed SSE events.
    pollHandle = setInterval(fetchHistoryAndRender, CONFIG.pollIntervalMs);
  }

  function stopLiveUpdates() {
    if (pollHandle) clearInterval(pollHandle);
    pollHandle = null;
    if (eventSource) {
      try { eventSource.close(); } catch (e) { /* ignore */ }
      eventSource = null;
    }
  }

  function showTyping() {
    const div = document.createElement('div');
    div.className = 'cw-typing';
    div.id = 'cw-typing';
    div.innerHTML = `<img class="cw-msg-avatar" src="${CONFIG.avatarUrl}" alt="Sarah"><div class="cw-typing-dots"><span></span><span></span><span></span></div>`;
    msgArea.appendChild(div);
    msgArea.scrollTop = msgArea.scrollHeight;
  }

  function hideTyping() {
    const t = document.getElementById('cw-typing');
    if (t) t.remove();
  }

  function escHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  async function sendMessage() {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    addMessage('user', text);
    showTyping();

    try {
      const attributionApi = getAttributionApi();
      const attribution = attributionApi && typeof attributionApi.getContext === 'function'
        ? {
            ...attributionApi.getContext(),
            landing_page_url: attributionApi.getStored && attributionApi.getStored().landing_page_url,
            landing_page_path: attributionApi.getStored && attributionApi.getStored().landing_page_path,
          }
        : null;
      if (attributionApi && typeof attributionApi.trackEvent === 'function') {
        attributionApi.trackEvent('chat_message_sent', { lead_channel: 'chat' });
      }
      const res = await fetch(CONFIG.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, session_id: sessionId, website: CONFIG.website, attribution }),
      });
      const data = await res.json();
      sessionId = data.session_id;
      localStorage.setItem('chat_session_' + CONFIG.website, sessionId);
      // Connect SSE once we have a session (first message creates it).
      if (isOpen) startLiveUpdates();
      // Simulate human typing delay
      const respText = String(data.response || '');
      const delay = Math.min(800 + respText.length * 15, 3000);
      setTimeout(() => {
        hideTyping();
        // Prefer server history (also includes human takeover replies).
        fetchHistoryAndRender().then(() => {
          // If history fetch failed for any reason, fall back to the immediate response.
          const last = Array.isArray(serverThread) && serverThread.length ? serverThread[serverThread.length - 1] : null;
          const lastBody = last ? String(last.body || '').trim() : '';
          const lastAuthor = last ? String(last.author_type || '').toLowerCase() : '';
          const hasResponseInHistory = lastAuthor !== 'visitor' && lastBody && lastBody === respText.trim();
          if (!hasResponseInHistory && respText) {
            addMessage('assistant', respText);
            // Local-only append: invalidate fingerprint so next poll can reconcile cleanly.
            lastThreadFingerprint = null;
          }
        });
        if (!isOpen) {
          unreadCount++;
          badge.textContent = unreadCount;
          badge.style.display = 'flex';
        }
      }, delay);
    } catch (e) {
      hideTyping();
      addMessage('assistant', "Sorry, I'm having a little trouble connecting. Try again in a moment! 😊");
    }
  }

  // Events
  bubble.addEventListener('click', toggleChat);
  bubble.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bubble.click(); } });
  closeBtn.addEventListener('click', toggleChat);
  sendBtn.addEventListener('click', sendMessage);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } });
  proactiveClose.addEventListener('click', (e) => { e.stopPropagation(); proactive.classList.remove('show'); });
  proactive.addEventListener('click', () => { proactive.classList.remove('show'); toggleChat(); });

  // Proactive greeting after a delay: the full card on desktop, a small dismissible tag on phones.
  const nudge = document.getElementById('cw-nudge');
  function hideNudge() {
    nudge.classList.remove('show');
    document.removeEventListener('pointerdown', onOutsideTap, true);
  }
  function onOutsideTap(e) {
    if (nudge.contains(e.target) || bubble.contains(e.target)) return;
    hideNudge();
  }
  nudge.addEventListener('click', () => { hideNudge(); if (!isOpen) toggleChat(); });
  bubble.addEventListener('click', hideNudge);

  function seenThisVisit() {
    try { return sessionStorage.getItem('cw_nudged') === '1'; } catch (e) { return false; }
  }
  function markSeen() {
    try { sessionStorage.setItem('cw_nudged', '1'); } catch (e) {}
  }

  if (IS_PHONE) {
    setTimeout(() => {
      if (isOpen || hasProactiveShown || seenThisVisit()) return;
      hasProactiveShown = true;
      markSeen();
      nudge.classList.add('show');
      bubble.classList.add('cw-shake');
      bubble.addEventListener('animationend', () => bubble.classList.remove('cw-shake'), { once: true });
      setTimeout(() => document.addEventListener('pointerdown', onOutsideTap, true), 0);
    }, CONFIG.phoneNudgeDelay);
  } else {
    setTimeout(() => {
      if (!isOpen && !hasProactiveShown) {
        hasProactiveShown = true;
        proactive.classList.add('show');
        unreadCount = 1;
        badge.textContent = '1';
        badge.style.display = 'flex';
      }
    }, CONFIG.proactiveDelay);
  }
})();
