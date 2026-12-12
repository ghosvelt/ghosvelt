/**
 * Умный трекер аналитики с защитой от накрутки (F5, боты, фоновые вкладки)
 * Собирает IPv4 + IPv6, склеивает браузеры одного устройства и считает только активное время.
 */

(function () {
  // === НАСТРОЙКИ SUPABASE (вставьте свои данные проекта) ===
  const SUPABASE_URL = 'https://ВАШ_ПРОЕКТ.supabase.co';
  const SUPABASE_ANON_KEY = 'ВАШ_PUBLIC_ANON_KEY';

  const HEARTBEAT_INTERVAL_MS = 10000; // Пинг каждые 10 секунд
  const IDLE_TIMEOUT_MS = 30000;       // Считаем неактивным, если нет действий 30 сек
  const SESSION_WINDOW_MS = 30 * 60 * 1000; // 30 минут окна сессии (защита от F5)

  let lastUserActivity = Date.now();
  let lastHeartbeatSent = Date.now();
  let cachedGeo = null;

  // 1. Генерация/получение device_id (сохраняется в localStorage)
  function getDeviceId() {
    let id = localStorage.getItem('sv_device_id');
    if (!id) {
      id = 'dev_' + crypto.randomUUID();
      localStorage.setItem('sv_device_id', id);
    }
    return id;
  }

  // 2. Устойчивый отпечаток железа/экрана (одинаковый для Chrome и Samsung Internet на одном телефоне)
  async function getHardwareFingerprint() {
    const raw = [
      screen.width + 'x' + screen.height,
      screen.colorDepth,
      Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      navigator.language || '',
      navigator.hardwareConcurrency || '',
      navigator.maxTouchPoints || 0
    ].join('|');

    const msgBuffer = new TextEncoder().encode(raw);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return 'fp_' + hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  }

  // 3. Проверка на ботов и headless-браузеры
  function detectBot() {
    if (navigator.webdriver) return { isBot: true, reason: 'WebDriver / Автоматизация' };
    if (!navigator.languages || navigator.languages.length === 0) return { isBot: true, reason: 'Headless-браузер' };
    if (/HeadlessChrome|PhantomJS|Playwright|Puppeteer|Selenium/i.test(navigator.userAgent)) {
      return { isBot: true, reason: 'Бот-агент' };
    }
    return { isBot: false, reason: null };
  }

  // 4. Определение устройства, ОС и браузера на понятном русском языке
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

    return {
      device,
      os_browser: `${os} / ${browser}`
    };
  }

  // 5. Получение IPv4 (строго цифры) + IPv6 + Гео/Провайдер
  async function getNetworkInfo() {
    if (cachedGeo) return cachedGeo;

    // Проверяем кэш в sessionStorage, чтобы не дёргать API при каждом F5
    const saved = sessionStorage.getItem('sv_net_cache');
    if (saved) {
      try {
        cachedGeo = JSON.parse(saved);
        return cachedGeo;
      } catch (_) {}
    }

    let ipv4 = '';
    let ipv6 = '';
    let country = '';
    let city = '';
    let isp = '';

    // Параллельно запрашиваем чистый IPv4 и IPv6 + геоданные
    const [v4Res, v6Res, geoRes] = await Promise.allSettled([
      fetch('https://api.ipify.org?format=json').then((r) => r.json()),
      fetch('https://api64.ipify.org?format=json').then((r) => r.json()),
      fetch('https://ipwho.is/').then((r) => r.json())
    ]);

    if (v4Res.status === 'fulfilled' && v4Res.value?.ip && !v4Res.value.ip.includes(':')) {
      ipv4 = v4Res.value.ip;
    }
    if (v6Res.status === 'fulfilled' && v6Res.value?.ip && v6Res.value.ip.includes(':')) {
      ipv6 = v6Res.value.ip;
    }
    if (geoRes.status === 'fulfilled' && geoRes.value?.success !== false) {
      const g = geoRes.value;
      if (!ipv4 && g.ip && !g.ip.includes(':')) ipv4 = g.ip;
      if (!ipv6 && g.ip && g.ip.includes(':')) ipv6 = g.ip;
      country = g.country || g.country_code || '';
      city = g.city || '';
      isp = g.connection?.isp || g.connection?.org || '';
    }

    cachedGeo = { ipv4, ipv6, country, city, isp };
    sessionStorage.setItem('sv_net_cache', JSON.stringify(cachedGeo));
    return cachedGeo;
  }

  // 6. Отправка события в Supabase RPC (track_visitor_event)
  async function sendEvent(action = '', addSeconds = 0) {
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
        p_ipv4: net.ipv4,
        p_ipv6: net.ipv6,
        p_country: net.country,
        p_city: net.city,
        p_isp: net.isp,
        p_device: device,
        p_os_browser: os_browser,
        p_action: action,
        p_add_seconds: Math.round(addSeconds),
        p_is_bot: bot.isBot,
        p_bot_reason: bot.reason
      };

      await fetch(`${SUPABASE_URL}/rest/v1/rpc/track_visitor_event`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`
        },
        body: JSON.stringify(payload),
        keepalive: true
      });
    } catch (err) {
      console.warn('[Analytics] Ошибка отправки события:', err);
    }
  }

  // 7. Отслеживание реальной активности пользователя (анти-накрутка времени)
  ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'].forEach((evt) => {
    window.addEventListener(
      evt,
      () => {
        lastUserActivity = Date.now();
      },
      { passive: true }
    );
  });

  // 8. Первый вход на страницу (защита от спама при F5)
  function initPageVisit() {
    const now = Date.now();
    const lastPageLog = Number(sessionStorage.getItem('sv_last_page_view') || 0);

    // Если страницу обновили (F5) быстрее чем через 30 минут, не дублируем "Просмотр сайта"
    if (now - lastPageLog > SESSION_WINDOW_MS) {
      sessionStorage.setItem('sv_last_page_view', String(now));
      sendEvent('Просмотр сайта', 0);
    } else {
      // Просто обновляем время последней активности без дубля действия
      sendEvent('', 0);
    }
  }

  // 9. Честный таймер активного времени (работает только когда вкладка открыта и пользователь активен)
  setInterval(() => {
    const now = Date.now();
    const isTabVisible = document.visibilityState === 'visible';
    const isUserActive = now - lastUserActivity < IDLE_TIMEOUT_MS;

    if (isTabVisible && isUserActive) {
      const deltaSec = Math.round((now - lastHeartbeatSent) / 1000);
      if (deltaSec >= 5 && deltaSec <= 30) {
        sendEvent('', deltaSec);
      }
    }
    lastHeartbeatSent = now;
  }, HEARTBEAT_INTERVAL_MS);

  // 10. Публичный метод для логирования любых действий на сайте (клики, ввод текста и т.д.)
  // Пример вызова на сайте: window.trackSiteAction('Текст: Криворожанин');
  window.trackSiteAction = function (actionText) {
    if (!actionText || !String(actionText).trim()) return;
    lastUserActivity = Date.now();
    sendEvent(String(actionText).trim(), 0);
  };

  // Запуск при загрузке страницы
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPageVisit);
  } else {
    initPageVisit();
  }
})();
