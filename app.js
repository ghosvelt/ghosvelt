import { SITE_CONFIG, TRACKS_DATA } from "./tracks.js";
import { LYRICS_DATA } from "./lyrics.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./stats-config.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
}[char]));
const safeURL = value => {
  if (!value || value === "#") return null;
  try {
    const url = new URL(value, location.href);
    return ["http:","https:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
};

const trackGrid = $("#track-grid"), trackCount = $("#track-count"), trackSearch = $("#track-search");
const audio = $("#audio-player"), playerBar = $("#player-bar");
const playerTitle = $("#player-title"), playerMeta = $("#player-meta"), playerCover = $("#player-cover");
const playerPlay = $("#player-play"), playerClose = $("#player-close");
const playerSeek = $("#player-seek"), playerCurrent = $("#player-current"), playerDuration = $("#player-duration");
const lyricsModal = $("#lyrics-modal"), lyricsTitle = $("#lyrics-title"), lyricsMeta = $("#lyrics-meta"), lyricsContent = $("#lyrics-content");
const snowCanvas = $("#snow-canvas"), snowToggle = $("#snow-toggle"), vibeToggle = $("#vibe-toggle"), garland = $("#garland");
const socialGrid = $("#social-grid");
const mobileMenuToggle = $("#mobile-menu-toggle"), mobileNav = $("#mobile-nav");

let activeFilter = "all", selectedAlbumTitle = null, currentTrack = null, isSeeking = false;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Supabase visitor analytics & separate visit/action loggers */
const STATS_ENABLED = Boolean(
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("YOUR_PROJECT") &&
  !SUPABASE_ANON_KEY.includes("YOUR_ANON")
);

let publicStats = {
  visits: 0,
  tracks: {}
};

let visitorGeo = {
  ip: "не определён",
  country: "не определена",
  city: "не определён"
};

let visitorDevice = "не определено";
let cachedVisitorHash = null;
let sessionStartIso = new Date().toISOString();
let sessionKey = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
let sessionSeconds = 0;
let lastPingTimestamp = Date.now();

function detectVisitorDevice() {
  try {
    const ua = navigator.userAgent || "";
    const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
    const isMobile = !isTablet && /Mobi|Android|iPhone|iPod/i.test(ua);
    const type = isTablet ? "Планшет" : (isMobile ? "Телефон" : "ПК / Ноутбук");

    let os = "Неизвестная ОС";
    if (/iPhone/.test(ua)) os = "iPhone (iOS)";
    else if (/iPad/.test(ua)) os = "iPad (iPadOS)";
    else if (/Android/.test(ua)) {
      const match = ua.match(/Android\s([0-9.]+)(?:;\s([^;)]+))?/);
      const ver = match?.[1] ? ` ${match[1]}` : "";
      const model = match?.[2] && !/wv|Build/i.test(match[2]) ? ` (${match[2].trim()})` : "";
      os = `Android${ver}${model}`;
    } else if (/Windows NT 10\.0/.test(ua)) os = "Windows 10/11";
    else if (/Windows/.test(ua)) os = "Windows";
    else if (/Mac OS X/.test(ua)) os = "macOS";
    else if (/Linux/.test(ua)) os = "Linux";

    let browser = "Браузер";
    if (/Telegram/i.test(ua)) browser = "Telegram WebView";
    else if (/Instagram/i.test(ua)) browser = "Instagram Browser";
    else if (/TikTok/i.test(ua)) browser = "TikTok Browser";
    else if (/Edg\//.test(ua)) browser = "Edge";
    else if (/OPR\/|Opera/.test(ua)) browser = "Opera";
    else if (/YaBrowser/.test(ua)) browser = "Яндекс Браузер";
    else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) browser = "Chrome";
    else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = "Safari";
    else if (/Firefox\//.test(ua)) browser = "Firefox";

    return `${type} • ${os} • ${browser}`;
  } catch {
    return "не определено";
  }
}

function formatDateTimeRu(isoString) {
  try {
    const d = new Date(isoString);
    return d.toLocaleString("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  } catch {
    return isoString;
  }
}

function buildVisitLogLine() {
  const endIso = new Date().toISOString();
  return `[Начало: ${formatDateTimeRu(sessionStartIso)} | Конец: ${formatDateTimeRu(endIso)} | Длительность: ${sessionSeconds} сек.] IP: ${visitorGeo.ip} | Страна: ${visitorGeo.country} | Город: ${visitorGeo.city} | Устройство: ${visitorDevice}`;
}

function buildActionLogLine(actionLabel, trackTitle) {
  const nowIso = new Date().toISOString();
  return `[Время: ${formatDateTimeRu(nowIso)}] Действие: ${actionLabel} «${trackTitle}» | IP: ${visitorGeo.ip} | Страна: ${visitorGeo.country} | Город: ${visitorGeo.city} | Устройство: ${visitorDevice}`;
}

async function syncVisitLog() {
  if (!STATS_ENABLED || !cachedVisitorHash) return;
  const logLine = buildVisitLogLine();
  await callSupabaseRpc("log_visit_entry", {
    p_session_key: sessionKey,
    p_visitor_hash: cachedVisitorHash,
    p_ip: visitorGeo.ip,
    p_country: visitorGeo.country,
    p_city: visitorGeo.city,
    p_device: visitorDevice,
    p_session_start: sessionStartIso,
    p_duration_seconds: sessionSeconds,
    p_log_line: logLine
  });
}

async function syncActionLog(actionType, trackTitle) {
  if (!STATS_ENABLED || !cachedVisitorHash) return;
  const actionLabel = actionType === "download" ? "Скачивание трека" : "Просмотр текста";
  const logLine = buildActionLogLine(actionLabel, trackTitle);
  await callSupabaseRpc("log_action_entry", {
    p_session_key: sessionKey,
    p_visitor_hash: cachedVisitorHash,
    p_action_type: actionType,
    p_track_title: trackTitle,
    p_ip: visitorGeo.ip,
    p_country: visitorGeo.country,
    p_city: visitorGeo.city,
    p_device: visitorDevice,
    p_log_line: logLine
  });
}

function getTrackStats(tag) {
  const item = publicStats.tracks?.[tag] || {};
  return {
    downloads: Number(item.downloads) || 0,
    lyrics: Number(item.lyrics) || 0
  };
}

function getOrCreateVisitorSeed() {
  const key = "ghosvelt-visitor-seed";
  try {
    let seed = localStorage.getItem(key);
    if (!seed) {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      seed = [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(key, seed);
    }
    return seed;
  } catch {
    return `${navigator.userAgent}|${screen.width}x${screen.height}|${Intl.DateTimeFormat().resolvedOptions().timeZone || "utc"}`;
  }
}

async function getVisitorHash() {
  if (cachedVisitorHash) return cachedVisitorHash;
  const raw = `ghosvelt-v1:${getOrCreateVisitorSeed()}`;
  const data = new TextEncoder().encode(raw);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  cachedVisitorHash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  return cachedVisitorHash;
}

async function detectVisitorGeo() {
  const fallback = { ip: "не определён", country: "не определена", city: "не определён" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch("https://ipwho.is/", {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    if (!response.ok) return;
    const data = await response.json();
    if (data?.success !== true) return;
    visitorGeo = {
      ip: typeof data.ip === "string" ? data.ip.slice(0, 64) : fallback.ip,
      country: typeof data.country === "string" ? data.country.slice(0, 100) : fallback.country,
      city: typeof data.city === "string" ? data.city.slice(0, 100) : fallback.city
    };
  } catch {
    visitorGeo = fallback;
  } finally {
    clearTimeout(timer);
  }
}

async function callSupabaseRpc(fnName, payload = {}) {
  if (!STATS_ENABLED) return null;
  try {
    const response = await fetch(`${SUPABASE_URL.replace(/\\/$/, "")}/rest/v1/rpc/${encodeURIComponent(fnName)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify(payload),
      keepalive: true
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.warn(`[GHOSVELT] RPC ${fnName}: ${response.status}`, detail.slice(0, 300));
      return null;
    }
    // PostgREST returns an empty body for RETURNS void. Never JSON.parse an empty response.
    const body = await response.text();
    if (!body.trim()) return true;
    try { return JSON.parse(body); }
    catch {
      console.warn(`[GHOSVELT] Некорректный ответ RPC ${fnName}`);
      return null;
    }
  } catch (error) {
    console.warn(`[GHOSVELT] RPC ${fnName} недоступна`, error);
    return null;
  }
}

function updateStatsUI() {
  const visitsEl = $("#site-visits-count");
  if (visitsEl) visitsEl.textContent = String(publicStats.visits || 0);

  $$(".track-card", trackGrid).forEach(card => {
    const tag = card.dataset.trackTag;
    if (!tag) return;
    const stats = getTrackStats(tag);
    const lyricsCountEl = card.querySelector("[data-stat='lyrics']");
    const downloadCountEl = card.querySelector("[data-stat='download']");
    if (lyricsCountEl) lyricsCountEl.textContent = String(stats.lyrics);
    if (downloadCountEl) downloadCountEl.textContent = String(stats.downloads);
  });
}

function ensureVisitsBadge() {
  if ($("#site-visits-badge")) return;

  const badge = document.createElement("div");
  badge.id = "site-visits-badge";
  badge.className = "site-visits-badge";
  badge.setAttribute("aria-label", "Счётчик посещений сайта");
  badge.setAttribute("role", "status");
  badge.setAttribute("aria-live", "polite");
  badge.innerHTML = `<span class="visits-dot" aria-hidden="true"></span><span>ПОСЕЩЕНИЙ САЙТА:</span> <strong id="site-visits-count">${publicStats.visits || 0}</strong>`;

  // Размещаем плашку в Hero-блоке сразу под метаданными (или в .hero-content)
  const heroMeta = $(".hero-meta");
  const heroContent = $(".hero-content");
  if (heroMeta && heroContent) {
    const wrap = document.createElement("div");
    wrap.className = "hero-stats-row";
    wrap.appendChild(badge);
    heroMeta.insertAdjacentElement("afterend", wrap);
    return;
  }

  const footerLegal = $(".footer-legal") || $(".footer-inner");
  if (footerLegal) {
    const wrap = document.createElement("div");
    wrap.className = "footer-stats-row";
    wrap.appendChild(badge);
    footerLegal.appendChild(wrap);
  }
}

async function loadPublicStats() {
  const data = await callSupabaseRpc("get_public_stats");
  if (data && typeof data === "object") {
    publicStats = {
      visits: Number(data.visits) || 0,
      tracks: data.tracks && typeof data.tracks === "object" ? data.tracks : {}
    };
    updateStatsUI();
  }
}

let durationFlushInProgress = false;
let pendingDurationSeconds = 0;

async function flushVisitDuration() {
  if (durationFlushInProgress) return;
  const now = Date.now();
  const elapsed = Math.floor((now - lastPingTimestamp) / 1000);
  lastPingTimestamp = now;
  if (document.visibilityState !== "visible" && elapsed <= 0) return;

  const chunk = Math.max(0, Math.min(elapsed, 300));
  if (chunk > 0) {
    sessionSeconds += chunk;
    pendingDurationSeconds += chunk;
  }
  if (!pendingDurationSeconds && document.visibilityState !== "hidden") return;

  durationFlushInProgress = true;
  try {
    if (STATS_ENABLED && cachedVisitorHash && pendingDurationSeconds > 0) {
      const sendSeconds = Math.min(pendingDurationSeconds, 300);
      const result = await callSupabaseRpc("update_visit_duration", {
        p_visitor_hash: cachedVisitorHash,
        p_add_seconds: sendSeconds
      });
      if (result !== null) pendingDurationSeconds -= sendSeconds;
    }
    await syncVisitLog();
  } finally {
    durationFlushInProgress = false;
  }
}

function startDurationTracker() {
  lastPingTimestamp = Date.now();
  setInterval(() => {
    if (document.visibilityState === "visible") void flushVisitDuration();
  }, 15000);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void flushVisitDuration();
    } else {
      lastPingTimestamp = Date.now();
    }
  });

  window.addEventListener("pagehide", () => {
    void flushVisitDuration();
  });
}

async function trackSiteVisit() {
  try {
    sessionStartIso = new Date().toISOString();
    visitorDevice = detectVisitorDevice();
    await detectVisitorGeo();

    if (!globalThis.crypto?.subtle) return;
    const hash = await getVisitorHash();
    await callSupabaseRpc("record_site_visit", {
      p_visitor_hash: hash,
      p_ip: visitorGeo.ip,
      p_country: visitorGeo.country,
      p_city: visitorGeo.city,
      p_device_info: visitorDevice
    });
    await syncVisitLog();
    startDurationTracker();
    await loadPublicStats();
  } catch {}
}

async function trackAction(trackId, actionType) {
  if (!trackId || !["download", "lyrics"].includes(actionType)) return;
  const trackObj = TRACKS_DATA.find(t => t.tag === trackId);
  const trackName = trackObj ? trackObj.title : trackId;

  try {
    if (!globalThis.crypto?.subtle) return;
    const hash = await getVisitorHash();
    await syncActionLog(actionType, trackName);

    const inserted = await callSupabaseRpc("record_track_action", {
      p_track_id: trackId,
      p_action_type: actionType,
      p_visitor_hash: hash,
      p_ip: visitorGeo.ip,
      p_country: visitorGeo.country,
      p_city: visitorGeo.city,
      p_device_info: visitorDevice
    });
    if (inserted === true) {
      if (!publicStats.tracks[trackId]) {
        publicStats.tracks[trackId] = { downloads: 0, lyrics: 0 };
      }
      if (actionType === "download") {
        publicStats.tracks[trackId].downloads = (Number(publicStats.tracks[trackId].downloads) || 0) + 1;
      } else {
        publicStats.tracks[trackId].lyrics = (Number(publicStats.tracks[trackId].lyrics) || 0) + 1;
      }
      updateStatsUI();
    }
  } catch {}
}

function initializeSiteConfig() {
  const heroDesc = $("#hero-description");
  if (heroDesc) heroDesc.textContent = SITE_CONFIG.description;
  const editionEl = $("#edition-label");
  if (editionEl) editionEl.textContent = SITE_CONFIG.edition === "NEW YEAR EDITION" ? "НОВОГОДНЕЕ ИЗДАНИЕ" : SITE_CONFIG.edition;
  const currentYear = new Date().getFullYear();
  const yearEl = $("#current-year");
  if (yearEl) yearEl.textContent = currentYear;
  const heroYearEl = $("#hero-year");
  if (heroYearEl) heroYearEl.textContent = currentYear;
  const songCount = TRACKS_DATA.length;
  if (trackCount) trackCount.textContent = String(songCount).padStart(2, "0");
  const countLabel = $("#track-count-label");
  if (countLabel) countLabel.textContent = "ТРЕКОВ";
}

function createTrackCard(track) {
  const title = escapeHTML(track.title), tag = escapeHTML(track.tag);
  const cover = escapeHTML(track.cover), meta = escapeHTML(track.meta);
  const stats = getTrackStats(track.tag);
  return `<article class="track-card" data-track-tag="${tag}">
    <div class="track-cover-wrap">
      <img class="track-cover" src="${cover}" alt="Обложка трека ${title}" loading="lazy" decoding="async">
      <div class="cover-fallback" aria-hidden="true">G</div>
      <span class="track-type">${track.releaseType === "album" ? "TRACK" : "SINGLE"}</span>
      <button class="track-play-overlay" type="button" data-action="play" data-tag="${tag}" aria-label="Воспроизвести ${title}">▶</button>
    </div>
    <div class="track-info">
      <h3 class="track-title">${title}</h3>
      <p class="track-meta">${meta}</p>
      <div class="track-card-actions">
        <button class="track-action" type="button" data-action="lyrics" data-tag="${tag}">
          <span>≡ Текст</span>
          <span class="action-count" data-stat="lyrics">${stats.lyrics}</span>
        </button>
        <button class="track-action" type="button" data-action="download" data-tag="${tag}">
          <span>↓ Скачать</span>
          <span class="action-count" data-stat="download">${stats.downloads}</span>
        </button>
      </div>
    </div>
  </article>`;
}

function getAlbums() {
  const albums = new Map();
  TRACKS_DATA.filter(track => track.releaseType === "album").forEach(track => {
    const title = track.albumTitle || track.meta.match(/Альбом «(.+?)»/)?.[1] || "Альбом";
    if (!albums.has(title)) {
      albums.set(title, {
        title,
        cover: track.cover,
        meta: track.meta,
        tracks: []
      });
    }
    albums.get(title).tracks.push(track);
  });
  return [...albums.values()];
}

function createAlbumCard(album) {
  const title = escapeHTML(album.title);
  const cover = escapeHTML(album.cover);
  const count = album.tracks.length;
  return `<article class="album-release-card">
    <div class="album-release-cover">
      <img src="${cover}" alt="Обложка альбома ${title}" loading="lazy" decoding="async">
      <span class="album-release-type">ALBUM</span>
    </div>
    <div class="album-release-info">
      <p class="album-release-kicker">GHOSVELT / ${count} ТРЕКОВ</p>
      <h3>${title}</h3>
      <button class="album-open-btn" type="button" data-action="open-album" data-album="${title}">Открыть альбом <span aria-hidden="true">↗</span></button>
    </div>
  </article>`;
}

function renderTracks() {
  if (!trackGrid) return;
  const query = (trackSearch?.value || "").trim().toLocaleLowerCase("ru");

  if (activeFilter === "albums") {
    const albums = getAlbums().filter(album => album.title.toLocaleLowerCase("ru").includes(query));
    trackGrid.innerHTML = albums.length
      ? albums.map(createAlbumCard).join("")
      : '<div class="empty-state">АЛЬБОМЫ ПО ЭТОМУ ЗАПРОСУ НЕ НАЙДЕНЫ</div>';
    $$(".album-release-cover img", trackGrid).forEach(image => {
      image.addEventListener("error", () => image.closest(".album-release-cover")?.classList.add("image-error"), { once: true });
      if (image.complete && image.naturalWidth === 0) image.closest(".album-release-cover")?.classList.add("image-error");
    });
    return;
  }

  const filtered = TRACKS_DATA.filter(track => {
    const typeMatch = activeFilter === "all" ||
      (activeFilter === "single" && track.releaseType === "single") ||
      (activeFilter === "album-tracks" && track.releaseType === "album" && (track.albumTitle === selectedAlbumTitle || track.meta.includes(`«${selectedAlbumTitle}»`)));
    const queryMatch = track.title.toLocaleLowerCase("ru").includes(query) || track.meta.toLocaleLowerCase("ru").includes(query);
    return typeMatch && queryMatch;
  });

  const backHeader = activeFilter === "album-tracks"
    ? `<div class="album-track-heading"><button class="album-back-btn" type="button" data-action="back-albums">← Все альбомы</button><span>АЛЬБОМ</span><h3>${escapeHTML(selectedAlbumTitle || "")}</h3></div>`
    : "";

  trackGrid.innerHTML = filtered.length
    ? `${backHeader}${filtered.map(createTrackCard).join("")}`
    : `${backHeader}<div class="empty-state">ПО ЭТОМУ ЗАПРОСУ НИЧЕГО НЕ НАЙДЕНО</div>`;

  $$(".track-cover", trackGrid).forEach(image => {
    const onError = () => image.closest(".track-cover-wrap")?.classList.add("image-error");
    image.addEventListener("error", onError, { once: true });
    if (image.complete && image.naturalWidth === 0) onError();
  });
  syncTrackPlayButtons();
  updateStatsUI();
}

function initializeFilters() {
  $$(".filter-btn").forEach(button => button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    selectedAlbumTitle = null;
    $$(".filter-btn").forEach(item => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    renderTracks();
  }));
  trackSearch?.addEventListener("input", renderTracks);
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function updatePlayerCover(track) {
  if (!playerCover) return;
  playerCover.innerHTML = "<span>G</span>";
  const image = new Image();
  image.alt = "";
  image.onload = () => {
    if (currentTrack?.tag === track.tag) playerCover.replaceChildren(image);
  };
  image.src = track.cover;
}

async function playTrack(track) {
  if (!audio || !playerBar) return;
  if (!track?.audioUrl) return console.warn("[GHOSVELT]", "Аудиофайл пока не добавлен");
  if (currentTrack?.tag === track.tag) {
    if (audio.paused) {
      try { await audio.play(); } catch { console.warn("[GHOSVELT]", "Не удалось воспроизвести аудио"); }
    } else audio.pause();
    return;
  }
  currentTrack = track;
  audio.pause();
  const audioUrl = safeURL(track.audioUrl);
  if (!audioUrl) return console.warn("[GHOSVELT]", "Некорректная ссылка на аудиофайл");
  audio.src = audioUrl;
  if (playerTitle) playerTitle.textContent = track.title;
  if (playerMeta) playerMeta.textContent = track.meta;
  updatePlayerCover(track);
  playerBar.hidden = false;
  document.body.classList.add("has-player");
  if (playerSeek) playerSeek.value = 0;
  if (playerCurrent) playerCurrent.textContent = "0:00";
  if (playerDuration) playerDuration.textContent = "0:00";
  try { await audio.play(); }
  catch (error) {
    if (error.name === "NotAllowedError") console.warn("[GHOSVELT]", "Нажмите кнопку воспроизведения ещё раз");
    else console.warn("[GHOSVELT]", "Не удалось загрузить");
  }
}

function togglePlayback() {
  if (!currentTrack || !audio) return;
  if (audio.paused) audio.play().catch(() => console.warn("[GHOSVELT]", "Не удалось воспроизвести аудио."));
  else audio.pause();
}

function syncTrackPlayButtons() {
  if (!trackGrid) return;
  const isPlaying = Boolean(currentTrack && audio && !audio.paused && !audio.ended);
  $$('.track-play-overlay', trackGrid).forEach(button => {
    const active = isPlaying && button.dataset.tag === currentTrack.tag;
    button.textContent = active ? "Ⅱ" : "▶";
    button.setAttribute("aria-label", active ? `Приостановить ${currentTrack.title}` : `Воспроизвести ${TRACKS_DATA.find(track => track.tag === button.dataset.tag)?.title || "трек"}`);
    button.setAttribute("aria-pressed", String(active));
    button.classList.toggle("is-playing", active);
  });
}

if (audio) {
  audio.addEventListener("play", () => {
    if (playerPlay) {
      playerPlay.textContent = "Ⅱ";
      playerPlay.setAttribute("aria-label", "Приостановить воспроизведение");
    }
    syncTrackPlayButtons();
  });
  audio.addEventListener("pause", () => {
    if (playerPlay) {
      playerPlay.textContent = "▶";
      playerPlay.setAttribute("aria-label", "Воспроизвести");
    }
    syncTrackPlayButtons();
  });
  audio.addEventListener("loadedmetadata", () => {
    if (playerDuration) playerDuration.textContent = formatTime(audio.duration);
  });
  audio.addEventListener("timeupdate", () => {
    if (!isSeeking && playerSeek) playerSeek.value = audio.duration ? audio.currentTime / audio.duration * 100 : 0;
    if (playerCurrent) playerCurrent.textContent = formatTime(audio.currentTime);
  });
  audio.addEventListener("ended", () => {
    syncTrackPlayButtons();
    const index = TRACKS_DATA.findIndex(track => track.tag === currentTrack?.tag);
    if (TRACKS_DATA[index + 1]) playTrack(TRACKS_DATA[index + 1]);
    else audio.currentTime = 0;
  });
  audio.addEventListener("error", () => {
    if (currentTrack) console.warn("[GHOSVELT]", "Ошибка загрузки аудио. Проверьте наличие MP3-файла.");
  });
}

playerPlay?.addEventListener("click", togglePlayback);
playerSeek?.addEventListener("input", () => {
  isSeeking = true;
  if (audio?.duration && playerCurrent) playerCurrent.textContent = formatTime(Number(playerSeek.value) / 100 * audio.duration);
});
playerSeek?.addEventListener("change", () => {
  if (audio?.duration && playerSeek) audio.currentTime = Number(playerSeek.value) / 100 * audio.duration;
  isSeeking = false;
});
playerSeek?.addEventListener("blur", () => { isSeeking = false; });
playerClose?.addEventListener("click", () => {
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  currentTrack = null;
  if (playerBar) playerBar.hidden = true;
  document.body.classList.remove("has-player");
  syncTrackPlayButtons();
});

function openLyrics(track) {
  if (!track || !lyricsModal) return;
  if (lyricsTitle) lyricsTitle.textContent = track.title;
  if (lyricsMeta) lyricsMeta.textContent = track.meta;
  const text = track.lyrics || LYRICS_DATA[track.tag] || "Текст песни скоро появится";
  if (lyricsContent) lyricsContent.textContent = text;
  if (!lyricsModal.open) lyricsModal.showModal();
  if (lyricsContent) lyricsContent.scrollTop = 0;
  trackAction(track.tag, "lyrics");
}
function closeLyrics() { if (lyricsModal?.open) lyricsModal.close(); }
$("#modal-close")?.addEventListener("click", closeLyrics);
lyricsModal?.addEventListener("click", event => { if (event.target === lyricsModal) closeLyrics(); });

function downloadTrack(track) {
  const url = safeURL(track?.downloadUrl);
  if (!url) return console.warn("[GHOSVELT]", "Ссылка на скачивание пока не добавлена.");
  const link = document.createElement("a");
  link.href = url; link.download = `${track.tag}.mp3`; link.rel = "noopener";
  document.body.appendChild(link); link.click(); link.remove();
  trackAction(track.tag, "download");
}

trackGrid?.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  if (button.dataset.action === "open-album") {
    selectedAlbumTitle = button.dataset.album;
    activeFilter = "album-tracks";
    $$(".filter-btn").forEach(item => {
      const active = item.dataset.filter === "albums";
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    renderTracks();
    trackGrid.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (button.dataset.action === "back-albums") {
    activeFilter = "albums";
    selectedAlbumTitle = null;
    renderTracks();
    return;
  }
  const track = TRACKS_DATA.find(item => item.tag === button.dataset.tag);
  if (!track) return;
  if (button.dataset.action === "play") playTrack(track);
  if (button.dataset.action === "lyrics") openLyrics(track);
  if (button.dataset.action === "download") downloadTrack(track);
});

const BRAND_ICONS = {
  instagram: `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="7" width="34" height="34" rx="10"/><circle cx="24" cy="24" r="8"/><circle cx="34.5" cy="13.8" r="2" class="icon-fill"/></svg>`,
  telegram: `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="icon-fill" d="M40.5 9.2 34.4 38c-.45 2.03-1.65 2.52-3.34 1.57l-9.23-6.8-4.45 4.28c-.49.49-.9.9-1.84.9l.66-9.4 17.1-15.45c.74-.66-.16-1.03-1.14-.37L10.99 26.1l-9.08-2.84c-1.98-.62-2.02-1.98.42-2.94L37.8 6.4c1.63-.6 3.06.4 2.7 2.8Z"/></svg>`,
  tiktok: `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="icon-fill" d="M33.6 13.7A8.3 8.3 0 0 1 28.4 7h-5.3v23.4a4.9 4.9 0 1 1-3.5-4.7v-5.4a10.2 10.2 0 1 0 8.8 10.1V18.3a13.5 13.5 0 0 0 7.9 2.5v-5.3c-1 0-1.9-.6-2.7-1.8Z"/></svg>`,
  apple: `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="icon-fill" d="M31.8 8.2c1.8-2.1 1.6-4.2 1.6-4.2s-2.7.2-4.7 2.4c-1.8 2-1.8 4-1.8 4s2.8.2 4.9-2.2ZM36.2 25.5c0-5.3 4.3-7.9 4.5-8-2.5-3.7-6.4-4.2-7.8-4.2-3.3-.3-6.4 1.9-8.1 1.9-1.8 0-4.4-1.8-7.2-1.7-3.7.1-7.1 2.2-9 5.5-3.9 6.8-1 16.8 2.8 22.3 1.8 2.7 3.9 5.7 6.7 5.6 2.7-.1 3.7-1.8 7-1.8s4.2 1.8 7.1 1.7c2.9-.1 4.7-2.7 6.5-5.4 2.1-3.1 2.9-6.1 2.9-6.3-.1 0-5.4-2.1-5.4-9.6Z"/></svg>`,
  "youtube-music": `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="19"/><path class="icon-fill" d="m20 15 14 9-14 9z"/><circle cx="24" cy="24" r="22" class="icon-ring"/></svg>`,
  spotify: `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="currentColor" stroke="none"/><path d="M12 18.5c9-2.5 18-.8 25 2.8M14 25c7.5-1.8 15-.4 21 2.7M16 31.2c5.8-1.2 11-.1 15.5 2.3" fill="none" stroke="#101114" stroke-width="3.1" stroke-linecap="round"/></svg>`,
  deezer: `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="icon-fill" d="M4 29h8v8H4zm11-6h8v14h-8zm11-7h8v21h-8zm11-8h8v29h-8z"/></svg>`,
};

function renderSocials() {
  if (socialGrid) socialGrid.innerHTML = (SITE_CONFIG.socials || []).map(social => {
    const url = safeURL(social.url);
    const title = escapeHTML(social.title);
    const handle = escapeHTML(social.handle || "@ghosvelt");
    const icon = BRAND_ICONS[social.id] || "";
    return url ? `<a class="social-card" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer" aria-label="${title} ${handle}">
      <span class="brand-icon brand-${escapeHTML(social.id)}">${icon}</span>
      <span class="social-card-copy"><strong>${title}</strong><small>${handle}</small></span><span class="social-arrow" aria-hidden="true">↗</span>
    </a>` : "";
  }).join("");

  const platformGrid = $("#platform-grid");
  if (platformGrid) platformGrid.innerHTML = (SITE_CONFIG.platforms || []).map(platform => {
    const url = safeURL(platform.url);
    if (!url) return "";
    const title = escapeHTML(platform.title);
    const icon = BRAND_ICONS[platform.id] || "";
    return `<a class="platform-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer" aria-label="Открыть GHOSVELT на ${title}" title="${title}">
      <span class="platform-icon brand-${escapeHTML(platform.id)}">${icon}</span><span>${title}</span><i aria-hidden="true">↗</i>
    </a>`;
  }).join("");
}

/* Canvas snowfall */
const snowContext = snowCanvas?.getContext("2d", { alpha: true });
let snowEnabled = false, snowParticles = [], animationFrame = null;
let canvasWidth = 0, canvasHeight = 0, lastFrameTime = 0;
const FRAME_INTERVAL = 1000 / 60;

function getStoredBoolean(key, fallback) {
  try { const value = localStorage.getItem(key); return value === null ? fallback : value === "true"; }
  catch { return fallback; }
}
function storeBoolean(key, value) {
  try { localStorage.setItem(key, String(value)); } catch {}
}
function createSnowParticle(initial = false) {
  const red = Math.random() < 0.075;
  return {
    x: Math.random() * canvasWidth,
    y: initial ? Math.random() * canvasHeight : -10,
    radius: Math.random() * 2.2 + .7,
    speed: Math.random() * .65 + .3,
    wind: (Math.random() - .5) * .45,
    phase: Math.random() * Math.PI * 2,
    swing: Math.random() * .6 + .2,
    alpha: Math.random() * .45 + .25,
    color: red ? "229,25,55" : "255,255,255"
  };
}
function resizeSnowCanvas() {
  if (!snowCanvas || !snowContext) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvasWidth = innerWidth; canvasHeight = innerHeight;
  snowCanvas.width = Math.floor(canvasWidth * ratio);
  snowCanvas.height = Math.floor(canvasHeight * ratio);
  snowCanvas.style.width = `${canvasWidth}px`;
  snowCanvas.style.height = `${canvasHeight}px`;
  snowContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  const count = Math.min(100, Math.floor(canvasWidth * canvasHeight / 14500));
  snowParticles = Array.from({ length: count }, () => createSnowParticle(true));
}
function drawSnow(timestamp) {
  if (!snowEnabled || !snowContext) return;
  if (timestamp - lastFrameTime < FRAME_INTERVAL) {
    animationFrame = requestAnimationFrame(drawSnow); return;
  }
  lastFrameTime = timestamp;
  snowContext.clearRect(0, 0, canvasWidth, canvasHeight);
  snowParticles.forEach(p => {
    p.y += p.speed;
    p.x += p.wind + Math.sin(timestamp * .0007 + p.phase) * p.swing * .25;
    if (p.y > canvasHeight + 10) { p.y = -10; p.x = Math.random() * canvasWidth; }
    if (p.x > canvasWidth + 10) p.x = -10;
    if (p.x < -10) p.x = canvasWidth + 10;
    snowContext.beginPath();
    snowContext.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    snowContext.fillStyle = `rgba(${p.color},${p.alpha})`;
    snowContext.fill();
  });
  animationFrame = requestAnimationFrame(drawSnow);
}
function startSnow() {
  if (!snowContext || animationFrame !== null) return;
  snowEnabled = true; snowCanvas.style.display = "block";
  resizeSnowCanvas(); lastFrameTime = 0;
  animationFrame = requestAnimationFrame(drawSnow);
}
function stopSnow() {
  snowEnabled = false;
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  snowContext?.clearRect(0, 0, canvasWidth, canvasHeight);
  if (snowCanvas) snowCanvas.style.display = "none";
}
function updateSnowButton() {
  if (!snowToggle) return;
  snowToggle.setAttribute("aria-pressed", String(snowEnabled));
  snowToggle.classList.toggle("is-on", snowEnabled);
  snowToggle.innerHTML = `<span class="toggle-icon" aria-hidden="true">❄️</span><span class="toggle-label">Снег</span><span class="toggle-state ${snowEnabled ? "state-on" : "state-off"}" aria-hidden="true">${snowEnabled ? "✅" : "❌"}</span>`;
  snowToggle.setAttribute("aria-label", `Снег: ${snowEnabled ? "включён" : "выключен"}`);
  snowToggle.title = `Снег: ${snowEnabled ? "ВКЛ" : "ВЫКЛ"}`;
}
function initializeSnow() {
  const saved = getStoredBoolean("ghosvelt-snow", !reducedMotion);
  if (saved && snowContext) startSnow(); else stopSnow();
  updateSnowButton();
}
snowToggle?.addEventListener("click", () => {
  if (snowEnabled) stopSnow(); else startSnow();
  storeBoolean("ghosvelt-snow", snowEnabled);
  updateSnowButton();
});
window.addEventListener("resize", () => { if (snowEnabled) resizeSnowCanvas(); }, { passive: true });
document.addEventListener("visibilitychange", () => {
  if (!snowEnabled) return;
  if (document.hidden && animationFrame !== null) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  } else if (!document.hidden && animationFrame === null) {
    lastFrameTime = 0;
    animationFrame = requestAnimationFrame(drawSnow);
  }
});

/* Garland */
function createGarland() {
  if (!garland) return;
  garland.innerHTML = "";
  for (let i = 0; i < 32; i++) {
    const bulb = document.createElement("span");
    bulb.className = "garland-bulb";
    bulb.style.left = `${i / 31 * 100}%`;
    bulb.style.animationDelay = `${Math.random() * 1.5}s`;
    garland.appendChild(bulb);
  }
}
function setGarland(enabled) {
  if (!garland || !vibeToggle) return;
  garland.classList.toggle("active", enabled);
  vibeToggle.setAttribute("aria-pressed", String(enabled));
  vibeToggle.classList.toggle("is-on", enabled);
  vibeToggle.innerHTML = `<span class="toggle-icon" aria-hidden="true">💡</span><span class="toggle-label">Гирлянда</span><span class="toggle-state ${enabled ? "state-on" : "state-off"}" aria-hidden="true">${enabled ? "✅" : "❌"}</span>`;
  vibeToggle.setAttribute("aria-label", `Гирлянда: ${enabled ? "включена" : "выключена"}`);
  vibeToggle.title = `Гирлянда: ${enabled ? "ВКЛ" : "ВЫКЛ"}`;
  storeBoolean("ghosvelt-vibe", enabled);
}
function initializeGarland() {
  createGarland();
  setGarland(getStoredBoolean("ghosvelt-vibe", false));
}
vibeToggle?.addEventListener("click", () => {
  const enabled = !garland?.classList.contains("active");
  setGarland(enabled);
});

/* Mobile navigation */
function initializeMobileMenu() {
  if (!mobileMenuToggle || !mobileNav) return;
  mobileMenuToggle.addEventListener("click", () => {
    const open = mobileNav.classList.toggle("open");
    mobileMenuToggle.setAttribute("aria-expanded", String(open));
    mobileMenuToggle.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
  });
  $$(".mobile-nav a").forEach(link => link.addEventListener("click", () => {
    mobileNav.classList.remove("open");
    mobileMenuToggle.setAttribute("aria-expanded", "false");
  }));
}
document.addEventListener("keydown", event => { if (event.key === "Escape") closeLyrics(); });

function initializeApp() {
  initializeSiteConfig();
  renderTracks();
  initializeFilters();
  renderSocials();
  initializeSnow();
  initializeGarland();
  initializeMobileMenu();
  ensureVisitsBadge();
  trackSiteVisit();
  console.info(`[GHOSVELT] Website initialized. Tracks: ${TRACKS_DATA.length}`);
}
initializeApp();
