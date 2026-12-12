(function () {
  const SUPABASE_URL = window.SUPABASE_URL || 'https://panqwplywroorsdzixpf.supabase.co';
  const SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || 'sb_publishable_vyj2hi6-lUMmN7t6cwStVA_yqDVIHaY';

  const HEARTBEAT_INTERVAL_MS = 5000;
  const IDLE_TIMEOUT_MS = 60000;
  const SESSION_WINDOW_MS = 30 * 60 * 1000;

  let lastUserActivity = Date.now();
  let lastHeartbeatSent = Date.now();
  let totalActiveSeconds = Number(localStorage.getItem('sv_local_seconds') || 0);
  let cachedGeo = null;

  function emitCounterUpdate(serverTotalSeconds) {
    if (typeof serverTotalSeconds === 'number') {
      totalActiveSeconds = serverTotalSeconds;
      localStorage.setItem('sv_local_seconds', String(totalActiveSeconds));
    }
    const mins = String(Math.floor(totalActiveSeconds / 60)).padStart(2, '0');
    const secs = String(totalActiveSeconds % 60).padStart(2, '0');
    const formatted = `${mins}:${secs}`;

    window.dispatchEvent(new CustomEvent('sv:counter', {
      detail: { totalSeconds: totalActiveSeconds, formatted }
    }));

    const el = document.getElementById('active-time-counter');
    if (el) el.textContent = formatted;
  }

  function getDeviceId() {
    let id = localStorage.getItem('sv_device_id');
    if (!id) {
      id = 'dev_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
      localStorage.setItem('sv_device_id', id);
    }
    return id;
  }

  async function getHardwareFingerprint() {
    try {
      const raw = [
        screen.width + 'x' + screen.height,
        screen.colorDepth,
        Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        navigator.language || '',
        navigator.hardwareConcurrency || '',
        navigator.maxTouchPoints || 0
      ].join('|');

      if (crypto && crypto.subtle) {
        const msgBuffer = new TextEncoder().encode(raw);
        const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return 'fp_' + hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
      }
      return 'fp_' + btoa(unescape(encodeURIComponent(raw))).slice(0, 24);
    } catch (_) {
      return 'fp_fallback';
    }
  }

  function detectBot() {
    if (navigator.webdriver) return { isBot: true, reason: 'WebDriver / Автоматизация' };
    if (/HeadlessChrome|PhantomJS|Playwright|Puppeteer|Selenium/i.test(navigator.userAgent)) {
      return { isBot: true, reason: 'Бот-агент' };
    }
    return { isBot: false, reason: null };
  }

  function parseDeviceAndBrowser() {
    const ua = navigator.userAgent;
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    const isTablet = /iPad|Tablet/i.test(ua);
    const device = isTablet ? 'Планшет' : isMobile ? 'Телефон' : 'Компьютер';

    let os = 'Неизвестная ОС';
    if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';

    let browser = 'Браузер';
    if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
    else if (/YaBrowser/i.test(ua)) browser = 'Yandex Browser';
    else if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Chrome\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua)) browser = 'Safari';

    return { device, os_browser: `${os} / ${browser}` };
  }

  function normalizeIpv4(val) {
    if (!val || typeof val !== 'string') return '';
    const clean = val.trim();
    return /^[0-9]{1,3}(\.[0-9]{1,3}){3}$/.test(clean) ? clean : '';
  }

  function normalizeIpv6(val) {
    if (!val || typeof val !== 'string') return '';
    const clean = val.trim().toLowerCase().split('%')[0];
    if (!clean.includes(':')) return '';
    if (!/^[0-9a-f:.]+$/.test(clean)) return '';
    return clean;
  }

  async function fetchWithTimeout(url, ms = 2500) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function getNetworkInfo() {
    if (cachedGeo && (cachedGeo.ipv4 || cachedGeo.ipv6)) return cachedGeo;
    const saved = sessionStorage.getItem('sv_net_cache');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && (parsed.ipv4 || parsed.ipv6)) {
          cachedGeo = {
            ipv4: normalizeIpv4(parsed.ipv4),
            ipv6: normalizeIpv6(parsed.ipv6),
            country: parsed.country || '',
            city: parsed.city || '',
            isp: parsed.isp || ''
          };
          return cachedGeo;
        }
      } catch (_) {}
    }

    let ipv4 = '';
    let ipv6 = '';
    let country = '';
    let city = '';
    let isp = '';

    const [v4Res, v6Res, geoRes] = await Promise.allSettled([
      fetchWithTimeout('https://api.ipify.org?format=json'),
      fetchWithTimeout('https://api64.ipify.org?format=json'),
      fetchWithTimeout('https://ipwho.is/')
    ]);

    if (v4Res.status === 'fulfilled') {
      ipv4 = normalizeIpv4(v4Res.value?.ip);
    }
    if (v6Res.status === 'fulfilled') {
      ipv6 = normalizeIpv6(v6Res.value?.ip);
    }
    if (geoRes.status === 'fulfilled' && geoRes.value?.success !== false) {
      const g = geoRes.value;
      if (!ipv4) ipv4 = normalizeIpv4(g.ip);
      if (!ipv6) ipv6 = normalizeIpv6(g.ip);
      country = g.country || g.country_code || '';
      city = g.city || '';
      isp = g.connection?.isp || g.connection?.org || '';
    }

    cachedGeo = { ipv4, ipv6, country, city, isp };
    sessionStorage.setItem('sv_net_cache', JSON.stringify(cachedGeo));
    return cachedGeo;
  }

  async function sendEvent(action = '', addSeconds = 0) {
    if (!SUPABASE_URL || SUPABASE_URL.includes('ВАШ_ПРОЕКТ')) {
      console.error('[Analytics] Не заполнен SUPABASE_URL в tracker.js');
      return { ok: false, error: 'Не заполнен SUPABASE_URL' };
    }

    try {
      const [fingerprint, net] = await Promise.all([
        getHardwareFingerprint(),
        getNetworkInfo()
      ]);
      const { device, os_browser } = parseDeviceAndBrowser();
      const bot = detectBot();

      const payload = {
        p_device_id: getDeviceId(),
        p_fingerprint: fingerprint,
        p_ipv4: normalizeIpv4(net.ipv4),
        p_ipv6: normalizeIpv6(net.ipv6),
        p_country: net.country || 'Неизвестно',
        p_city: net.city || '',
        p_isp: net.isp || '',
        p_device: device,
        p_os_browser: os_browser,
        p_action: action || '',
        p_add_seconds: Math.round(addSeconds || 0),
        p_is_bot: Boolean(bot.isBot),
        p_bot_reason: bot.reason
      };

      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/track_visitor_event`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`
        },
        body: JSON.stringify(payload)
      });

      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) { data = text; }

      if (!res.ok) {
        console.error('[Analytics] Ошибка Supabase RPC:', res.status, data);
        return { ok: false, status: res.status, error: data };
      }

      if (data && typeof data.total_seconds === 'number') {
        emitCounterUpdate(data.total_seconds);
      }

      window.dispatchEvent(new CustomEvent('sv:synced', { detail: { payload, response: data } }));
      return { ok: true, data };
    } catch (err) {
      console.error('[Analytics] Ошибка сети при отправке в Supabase:', err);
      return { ok: false, error: err.message };
    }
  }

  ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'].forEach((evt) => {
    window.addEventListener(evt, () => {
      lastUserActivity = Date.now();
    }, { passive: true });
  });

  function initPageVisit() {
    emitCounterUpdate(totalActiveSeconds);
    const now = Date.now();
    const lastPageLog = Number(sessionStorage.getItem('sv_last_page_view') || 0);

    if (now - lastPageLog > SESSION_WINDOW_MS) {
      sessionStorage.setItem('sv_last_page_view', String(now));
      sendEvent('Просмотр сайта', 0);
    } else {
      sendEvent('', 0);
    }
  }

  setInterval(() => {
    const now = Date.now();
    const isTabVisible = document.visibilityState === 'visible';
    const isUserActive = now - lastUserActivity < IDLE_TIMEOUT_MS;
    const deltaSec = Math.round((now - lastHeartbeatSent) / 1000);
    lastHeartbeatSent = now;

    if (isTabVisible && isUserActive && deltaSec >= 1 && deltaSec <= 30) {
      totalActiveSeconds += deltaSec;
      emitCounterUpdate(totalActiveSeconds);
      sendEvent('', deltaSec);
    }
  }, HEARTBEAT_INTERVAL_MS);

  window.trackSiteAction = function (actionText) {
    if (!actionText || !String(actionText).trim()) return;
    lastUserActivity = Date.now();
    return sendEvent(String(actionText).trim(), 0);
  };

  window.svForceSync = () => sendEvent('Ручная проверка', 1);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPageVisit);
  } else {
    initPageVisit();
  }
})();
