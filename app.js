import { SITE_CONFIG, TRACKS_DATA } from "./tracks.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY, SITE_HOSTNAME } from "./analytics-config.js";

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

function initializeSiteConfig() {
  $("#hero-description").textContent = SITE_CONFIG.description;
  const yearEl = $("#current-year"); if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  const songCount = TRACKS_DATA.length;
  trackCount.textContent = String(songCount).padStart(2, "0");
  const countLabel = $("#track-count-label");
  if (countLabel) countLabel.textContent = "ТРЕКОВ";
}

function createTrackCard(track) {
  const title = escapeHTML(track.title), tag = escapeHTML(track.tag);
  const cover = escapeHTML(track.cover), meta = escapeHTML(track.meta);
  const isNew = Boolean(track.isNew);
  return `<article class="track-card${isNew ? " is-new" : ""}" data-track-tag="${tag}">
    <div class="track-cover-wrap">
      <img class="track-cover" src="${cover}" alt="Обложка трека ${title}" loading="lazy" decoding="async">
      <div class="cover-fallback" aria-hidden="true">G</div>
      <span class="track-type">${track.releaseType === "album" ? "ALBUM" : "SINGLE"}</span>
      ${isNew ? `<span class="track-new-badge" aria-label="Новый релиз"><span class="track-new-dot" aria-hidden="true"></span>NEW</span>` : ""}
      <button class="track-play-overlay" type="button" data-action="play" data-tag="${tag}" aria-label="Воспроизвести ${title}">▶</button>
    </div>
    <div class="track-info">
      <h3 class="track-title">${title}</h3>
      <p class="track-meta">${meta}</p>
      <div class="track-card-actions">
        <button class="track-action" type="button" data-action="lyrics" data-tag="${tag}">≡ Текст</button>
        <button class="track-action" type="button" data-action="download" data-tag="${tag}">↓ Скачать</button>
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
      (activeFilter === "album-tracks" && track.releaseType === "album" && track.meta.includes(`«${selectedAlbumTitle}»`));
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
  if (!Number.isFinite(seconds)) return "0:00";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function updatePlayerCover(track) {
  playerCover.innerHTML = "<span>G</span>";
  const image = new Image();
  image.alt = "";
  image.onload = () => {
    if (currentTrack?.tag === track.tag) playerCover.replaceChildren(image);
  };
  image.src = track.cover;
}

async function playTrack(track) {
  if (!track?.audioUrl) return console.warn("[GHOSVELT]", "Аудиофайл пока не добавлен");
  if (currentTrack?.tag === track.tag) {
    if (audio.paused) {
      try { await audio.play(); } catch { console.warn("[GHOSVELT]", "Не удалось воспроизвести аудио"); }
    } else audio.pause();
    return;
  }
  currentTrack = track;
  audio.pause();
  audio.src = track.audioUrl;
  playerTitle.textContent = track.title;
  playerMeta.textContent = track.meta;
  updatePlayerCover(track);
  playerBar.hidden = false;
  playerSeek.value = 0;
  playerCurrent.textContent = "0:00";
  playerDuration.textContent = "0:00";
  try { await audio.play(); }
  catch (error) {
    if (error.name === "NotAllowedError") console.warn("[GHOSVELT]", "Нажмите кнопку воспроизведения ещё раз");
    else console.warn("[GHOSVELT]", "Не удалось загрузить");
  }
}

function togglePlayback() {
  if (!currentTrack) return;
  if (audio.paused) audio.play().catch(() => console.warn("[GHOSVELT]", "Не удалось воспроизвести аудио."));
  else audio.pause();
}
function syncTrackPlayButtons() {
  if (!trackGrid) return;
  const isPlaying = Boolean(currentTrack && !audio.paused && !audio.ended);
  $$('.track-play-overlay', trackGrid).forEach(button => {
    const active = isPlaying && button.dataset.tag === currentTrack.tag;
    button.textContent = active ? "Ⅱ" : "▶";
    button.setAttribute("aria-label", active ? `Приостановить ${currentTrack.title}` : `Воспроизвести ${TRACKS_DATA.find(track => track.tag === button.dataset.tag)?.title || "трек"}`);
    button.setAttribute("aria-pressed", String(active));
    button.classList.toggle("is-playing", active);
  });
}

audio.addEventListener("play", () => {
  playerPlay.textContent = "Ⅱ";
  playerPlay.setAttribute("aria-label", "Приостановить воспроизведение");
  syncTrackPlayButtons();
});
audio.addEventListener("pause", () => {
  playerPlay.textContent = "▶";
  playerPlay.setAttribute("aria-label", "Воспроизвести");
  syncTrackPlayButtons();
});
audio.addEventListener("loadedmetadata", () => { playerDuration.textContent = formatTime(audio.duration); });
audio.addEventListener("timeupdate", () => {
  if (!isSeeking) playerSeek.value = audio.duration ? audio.currentTime / audio.duration * 100 : 0;
  playerCurrent.textContent = formatTime(audio.currentTime);
});
audio.addEventListener("ended", () => {
  syncTrackPlayButtons();
  const index = TRACKS_DATA.findIndex(track => track.tag === currentTrack?.tag);
  if (TRACKS_DATA[index + 1]) playTrack(TRACKS_DATA[index + 1]);
  else audio.currentTime = 0;
});
audio.addEventListener("error", () => { if (currentTrack) console.warn("[GHOSVELT]", "Ошибка загрузки аудио. Проверьте наличие MP3-файла."); });
playerPlay.addEventListener("click", togglePlayback);
playerSeek.addEventListener("input", () => {
  isSeeking = true;
  if (audio.duration) playerCurrent.textContent = formatTime(Number(playerSeek.value) / 100 * audio.duration);
});
playerSeek.addEventListener("change", () => {
  if (audio.duration) audio.currentTime = Number(playerSeek.value) / 100 * audio.duration;
  isSeeking = false;
});
playerSeek.addEventListener("blur", () => { isSeeking = false; });
playerClose.addEventListener("click", () => {
  audio.pause(); audio.removeAttribute("src"); audio.load(); currentTrack = null; playerBar.hidden = true;
  syncTrackPlayButtons();
});

let lyricsScrollPosition = 0;
let lyricsBodyStyles = null;

function lockPageBehindLyrics() {
  if (lyricsBodyStyles) return;
  lyricsScrollPosition = window.scrollY;
  lyricsBodyStyles = {
    position: document.body.style.position,
    top: document.body.style.top,
    left: document.body.style.left,
    right: document.body.style.right,
    width: document.body.style.width,
    overflow: document.body.style.overflow
  };
  document.body.style.position = "fixed";
  document.body.style.top = `-${lyricsScrollPosition}px`;
  document.body.style.left = "0";
  document.body.style.right = "0";
  document.body.style.width = "100%";
  document.body.style.overflow = "hidden";
}

function unlockPageBehindLyrics() {
  if (!lyricsBodyStyles) return;
  Object.assign(document.body.style, lyricsBodyStyles);
  lyricsBodyStyles = null;
  window.scrollTo(0, lyricsScrollPosition);
}

function openLyrics(track) {
  if (!track) return;
  recordAction("Зашёл в текст", track.title);
  lyricsTitle.textContent = track.title;
  lyricsMeta.textContent = track.meta;
  lyricsContent.textContent = track.lyrics || "Текст песни скоро появится";
  lyricsContent.scrollTop = 0;
  if (!lyricsModal.open) {
    lockPageBehindLyrics();
    lyricsModal.showModal();
  }
}
function closeLyrics() { if (lyricsModal.open) lyricsModal.close(); }
lyricsModal.addEventListener("close", unlockPageBehindLyrics);
$("#modal-close").addEventListener("click", closeLyrics);
lyricsModal.addEventListener("click", event => { if (event.target === lyricsModal) closeLyrics(); });

function downloadTrack(track) {
  const url = safeURL(track?.downloadUrl);
  if (url && track) recordAction("Скачал трек", track.title);
  if (!url) return console.warn("[GHOSVELT]", "Ссылка на скачивание пока не добавлена.");
  const link = document.createElement("a");
  link.href = url; link.download = `${track.tag}.mp3`; link.rel = "noopener";
  document.body.appendChild(link); link.click(); link.remove();
  console.warn("[GHOSVELT]", `Подготовка скачивания: ${track.title}`);
}

trackGrid.addEventListener("click", event => {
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
  tiktok: `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="icon-fill" d="M29.2 5h7.1c.5 4.3 2.9 7.6 7.2 8.8v7.1c-3.1-.1-6.1-1.1-8.8-2.9v13.1c0 8-5.8 13.2-13.2 13.2A12.6 12.6 0 0 1 8.7 31.7c0-7.5 6.2-13.2 13.7-12.5v7.2c-3.5-.8-6.5 1.5-6.5 5.1a5.5 5.5 0 0 0 5.5 5.5c3.4 0 5.2-2.3 5.2-6.1V5Z"/></svg>`,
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
  snowToggle.innerHTML = `<span class="toggle-icon" aria-hidden="true">❄️</span>`;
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
  vibeToggle.innerHTML = `<span class="toggle-icon" aria-hidden="true">💡</span>`;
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

document.addEventListener("click", event => {
  const link = event.target.closest("#social-grid a, #platform-grid a");
  if (!link) return;
  const label = link.querySelector("strong")?.textContent || link.querySelector("span:last-of-type")?.textContent || link.getAttribute("aria-label") || "ссылку";
  recordAction("Перешёл в", label.replace(/^Открыть GHOSVELT на /, ""));
});

const analyticsConsent = $("#analytics-consent");
const visitorCounter = $("#visitor-counter");
const visitorCount = $("#visitor-count");
const ANALYTICS_ENDPOINT = `${SUPABASE_URL}/rest/v1/rpc/record_site_analytics`;
const ANALYTICS_ENABLED = Boolean(
  typeof SUPABASE_URL === "string" &&
  SUPABASE_URL.startsWith("https://") &&
  typeof SUPABASE_ANON_KEY === "string" &&
  SUPABASE_ANON_KEY.startsWith("sb_publishable_") &&
  location.hostname === SITE_HOSTNAME
);

let analyticsDeviceId = null;
let analyticsSessionId = null;
let analyticsStartedAt = 0;
let analyticsLastSentAt = 0;
let analyticsHeartbeat = null;
let analyticsHasTargetAction = false;
let analyticsQueue = Promise.resolve();
const recentAnalyticsActions = new Map();

function randomId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(4)).join("-")}`;
}
async function getPersistentDeviceId() {
  const key = "ghosvelt-device-id-v1";
  let id = null;

  try {
    id = localStorage.getItem(key);
  } catch (error) {
    console.warn("[GHOSVELT analytics] localStorage недоступен", error);
  }

  if (!id) {
    try {
      const FingerprintJS = await import("https://openfpcdn.io/fingerprintjs/v4");
      const agent = await FingerprintJS.load();
      const result = await agent.get();
      id = `fpjs_${result.visitorId}`;
    } catch (error) {
      console.warn("[GHOSVELT analytics] FingerprintJS недоступен, использую локальный ID", error);
      id = randomId();
    }

    try {
      localStorage.setItem(key, id);
    } catch (error) {
      console.warn("[GHOSVELT analytics] Не удалось сохранить ID в localStorage", error);
    }
  }

  try {
    if ("indexedDB" in window) {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("ghosvelt-analytics", 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains("identity")) {
            request.result.createObjectStore("identity");
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("IndexedDB blocked"));
      });

      await new Promise((resolve, reject) => {
        const tx = db.transaction("identity", "readwrite");
        tx.objectStore("identity").put(id, key);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
      });
      db.close();
    }
  } catch (error) {
    console.warn("[GHOSVELT analytics] IndexedDB недоступна, продолжаю без резервной копии", error);
  }

  if (!id) {
    try {
      id = sessionStorage.getItem(key);
      if (!id) {
        id = randomId();
        sessionStorage.setItem(key, id);
      }
    } catch {
      id = randomId();
    }
  }
  return id;
}

function detectBrowserName(ua = navigator.userAgent || "") {
  if (/Edg\//i.test(ua)) return "Edge";
  if (/SamsungBrowser/i.test(ua)) return "Samsung Browser";
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return "Opera";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return "Safari";
  return "Unknown browser";
}

function buildIpv6Prefix(ipv6) {
  if (!ipv6 || !ipv6.includes(":")) return null;
  const clean = ipv6.split("%")[0].trim();
  const parts = clean.split(":").filter(Boolean);
  if (parts.length < 2) return null;
  return `${parts.slice(0, Math.min(3, parts.length)).join(":")}::/48`;
}

async function fetchIpJson(url, timeoutMs = 3500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getNetworkAndBrowserInfo() {
  const ua = navigator.userAgent || "";
  const deviceType = /iPad|Tablet/i.test(ua) ? "Tablet" :
    /Mobi|Android|iPhone/i.test(ua) ? "Mobile" : "Desktop";
  const browser = detectBrowserName(ua);

  let ipv4 = null;
  let ipv6 = null;

  const [v4Res, v6Res] = await Promise.all([
    fetchIpJson("https://api4.ipify.org?format=json"),
    fetchIpJson("https://api6.ipify.org?format=json")
  ]);

  if (v4Res && typeof v4Res.ip === "string" && v4Res.ip.includes(".")) {
    ipv4 = v4Res.ip.trim();
  }
  if (v6Res && typeof v6Res.ip === "string" && v6Res.ip.includes(":")) {
    ipv6 = v6Res.ip.trim();
  }
  if (!ipv6) {
    const v64Res = await fetchIpJson("https://api64.ipify.org?format=json");
    if (v64Res && typeof v64Res.ip === "string" && v64Res.ip.includes(":")) {
      ipv6 = v64Res.ip.trim();
    }
  }
  if (!ipv4) {
    const v4Fallback = await fetchIpJson("https://api.ipify.org?format=json");
    if (v4Fallback && typeof v4Fallback.ip === "string" && v4Fallback.ip.includes(".")) {
      ipv4 = v4Fallback.ip.trim();
    }
  }

  return {
    device_type: deviceType,
    browser,
    ipv4,
    ipv6,
    ipv6_prefix: buildIpv6Prefix(ipv6)
  };
}

function formatVisitorCount(target) {
  const start = Number(visitorCount?.textContent?.replace(/\D/g, "")) || 0;
  const duration = reducedMotion ? 0 : 850;
  const started = performance.now();
  function frame(now) {
    const progress = duration ? Math.min(1, (now - started) / duration) : 1;
    const eased = 1 - Math.pow(1 - progress, 3);
    if (visitorCount) visitorCount.textContent = Math.round(start + (target - start) * eased).toLocaleString("ru-RU");
    if (progress < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
async function loadVisitorCount() {
  if (!ANALYTICS_ENABLED) return;
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_public_visitor_count`, {
      method: "POST",
      headers: { "apikey": SUPABASE_ANON_KEY, "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json" },
      body: "{}"
    });
    if (!response.ok) throw new Error("Count unavailable");
    const count = await response.json();
    if (visitorCounter) visitorCounter.hidden = false;
    formatVisitorCount(Number(count) || 0);
  } catch (error) { console.warn("[GHOSVELT analytics] Counter unavailable", error); }
}
async function sendAnalytics(action = null, elapsedSeconds = 0) {
  if (!ANALYTICS_ENABLED || !analyticsDeviceId) return;
  const info = await getNetworkAndBrowserInfo();
  const payload = {
    p_fingerprint: analyticsDeviceId,
    p_device_type: info.device_type,
    p_browser: info.browser,
    p_ipv4: info.ipv4,
    p_ipv6: info.ipv6,
    p_ipv6_prefix: info.ipv6_prefix,
    p_session_id: analyticsSessionId,
    p_event_id: randomId(),
    p_elapsed: Math.max(0, Math.min(15, Math.floor(elapsedSeconds))),
    p_action: action ? { type: action.type, title: String(action.title || "").slice(0, 140), at: new Date().toISOString() } : null
  };
  const send = async () => {
    const response = await fetch(ANALYTICS_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify(payload), keepalive: true
    });
    if (!response.ok) throw new Error(`Analytics ${response.status}: ${await response.text()}`);
  };
  analyticsQueue = analyticsQueue.then(send).catch(error => console.warn("[GHOSVELT analytics]", error));
  return analyticsQueue;
}
function recordAction(type, title = "") {
  if (!analyticsStartedAt) return;
  const key = `${type}:${title}`;
  const now = Date.now();
  if (now - (recentAnalyticsActions.get(key) || 0) < 5000) return;
  recentAnalyticsActions.set(key, now);
  analyticsHasTargetAction = true;
  sendAnalytics({ type, title }, 0);
}
function startAnalyticsSession() {
  analyticsSessionId = randomId();
  analyticsStartedAt = Date.now();
  analyticsLastSentAt = Date.now();
  sendAnalytics(analyticsHasTargetAction ? null : { type: "Просмотр" }, 0);
  clearInterval(analyticsHeartbeat);
  analyticsHeartbeat = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    const elapsed = Math.floor((now - analyticsLastSentAt) / 1000);
    if (elapsed > 0) {
      analyticsLastSentAt = now;
      sendAnalytics(null, Math.min(elapsed, 15));
    }
  }, 15000);
}
function flushAnalytics() {
  if (!analyticsStartedAt || !analyticsDeviceId) return;
  const elapsed = Math.max(0, Math.min(15, Math.floor((Date.now() - analyticsLastSentAt) / 1000)));
  analyticsLastSentAt = Date.now();
  sendAnalytics(null, elapsed);
}
async function initializeAnalytics() {
  if (!ANALYTICS_ENABLED) {
    console.error("[GHOSVELT analytics] Аналитика не запущена. Проверьте SUPABASE_URL, SITE_HOSTNAME и публичный sb_publishable_ ключ в analytics-config.js. Секретный sb_secret_ ключ использовать нельзя.");
    return;
  }
  const consentKey = "ghosvelt-analytics-consent-v1";
  const consent = localStorage.getItem(consentKey);
  await loadVisitorCount();
  if (!consent && analyticsConsent) analyticsConsent.hidden = false;
  const begin = async () => {
    analyticsConsent.hidden = true;
    analyticsDeviceId = await getPersistentDeviceId();
    startAnalyticsSession();
    await loadVisitorCount();
  };
  $("#analytics-accept")?.addEventListener("click", () => {
    localStorage.setItem(consentKey, "yes"); begin();
  });
  $("#analytics-decline")?.addEventListener("click", () => {
    localStorage.setItem(consentKey, "no");
    analyticsConsent.hidden = true;
  });
  if (consent === "yes") await begin();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAnalytics();
    else if (analyticsStartedAt) {
      analyticsLastSentAt = Date.now();
      sendAnalytics(null, 0);
    }
  });
  window.addEventListener("pagehide", flushAnalytics);
  window.addEventListener("pageshow", event => {
    if (event.persisted && localStorage.getItem(consentKey) === "yes") startAnalyticsSession();
  });
  setInterval(loadVisitorCount, 30000);
}

function initializeApp() {
  initializeSiteConfig();
  renderTracks();
  initializeFilters();
  renderSocials();
  initializeSnow();
  initializeGarland();
  initializeMobileMenu();
  initializeAnalytics();
  console.info(`[GHOSVELT] Website initialized. Tracks: ${TRACKS_DATA.length}`);
}
initializeApp();


// --- Мульти-объявления в бегущей строке (сейчас 2, легко расширить до 7+) ---
(() => {
  const MARQUEE_ANNOUNCEMENTS = [
    "✨ Всех с наступающими новогодними праздниками • NEW YEAR EDITION • NEON 2026",
    "🔥 Все треки и альбомы уже доступны в дискографии — слушай и читай тексты"
    // Добавляйте следующие объявления сюда (до 7 и более):
    // "🎧 Новый сингл уже на всех музыкальных площадках",
    // "⚡ Подписывайся на Telegram и TikTok GHOSVELT — бэкстейдж и релизы первым",
    // "💿 Полные альбомы и треки — удобный поиск по каталогу ниже",
    // "❄️ Включай снег и гирлянду в шапке сайта для праздничного вайба",
    // "🖤 Независимый звук и честная лирика без компромиссов"
  ];
  const MARQUEE_SEPARATOR = "⚡";

  const trackEl = document.getElementById("marquee-track");
  if (!trackEl || !Array.isArray(MARQUEE_ANNOUNCEMENTS) || MARQUEE_ANNOUNCEMENTS.length === 0) return;

  const cleanItems = MARQUEE_ANNOUNCEMENTS.map((t) => String(t).trim()).filter(Boolean);
  if (!cleanItems.length) return;

  const buildCycleFragment = (isDuplicate) => {
    const frag = document.createDocumentFragment();
    cleanItems.forEach((msg, idx) => {
      const span = document.createElement("span");
      span.className = "marquee-item";
      span.textContent = msg;
      if (isDuplicate) span.setAttribute("aria-hidden", "true");
      frag.appendChild(span);

      const sep = document.createElement("span");
      sep.className = "marquee-sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = MARQUEE_SEPARATOR;
      frag.appendChild(sep);
    });
    return frag;
  };

  trackEl.innerHTML = "";
  trackEl.appendChild(buildCycleFragment(false));
  trackEl.appendChild(buildCycleFragment(true));

  const totalChars = cleanItems.join(" ").length;
  const durationSec = Math.max(14, Math.min(48, Math.round(totalChars * 0.14 + cleanItems.length * 2)));
  trackEl.style.setProperty("--marquee-duration", `${durationSec}s`);
})();

// --- Эффект салюта только при нажатии на GHOSVELT на главном экране ---
(() => {
  const fwCanvas = document.getElementById("fireworks-canvas");
  const fwCtx = fwCanvas ? fwCanvas.getContext("2d") : null;
  const particles = [];
  const sparks = [];
  let fwRaf = 0;

  function resizeFwCanvas() {
    if (!fwCanvas || !fwCtx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = document.documentElement.clientWidth || window.innerWidth;
    const h = window.innerHeight;
    fwCanvas.width = Math.floor(w * dpr);
    fwCanvas.height = Math.floor(h * dpr);
    fwCanvas.style.width = `${w}px`;
    fwCanvas.style.height = `${h}px`;
    fwCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resizeFwCanvas();
  window.addEventListener("resize", resizeFwCanvas, { passive: true });

  const palette = ["#ff1e42", "#ff5470", "#ffffff", "#ffd166", "#25f4ee", "#ff8ea0"];

  function spawnBurst(cx, cy, count = 48) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 2.2 + Math.random() * 6.2;
      const color = palette[Math.floor(Math.random() * palette.length)];
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.1,
        alpha: 1,
        decay: 0.015 + Math.random() * 0.016,
        size: 2 + Math.random() * 2.6,
        color,
        trail: []
      });
    }
    for (let j = 0; j < 14; j++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 3.5;
      sparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 1,
        color: "#ffffff"
      });
    }
    if (!fwRaf) {
      fwRaf = requestAnimationFrame(stepFireworks);
    }
  }

  function triggerFireworks(clientX, clientY) {
    if (!fwCanvas || !fwCtx) return;
    const w = document.documentElement.clientWidth || window.innerWidth;
    const h = window.innerHeight;
    const x0 = typeof clientX === "number" && clientX > 0 ? clientX : w * 0.5;
    const y0 = typeof clientY === "number" && clientY > 0 ? clientY : h * 0.34;

    spawnBurst(x0, y0, 54);
    setTimeout(() => spawnBurst(Math.min(w * 0.85, Math.max(w * 0.15, x0 + (Math.random() - 0.5) * 220)), Math.min(h * 0.7, Math.max(h * 0.16, y0 - 70)), 40), 140);
    setTimeout(() => spawnBurst(Math.min(w * 0.85, Math.max(w * 0.15, x0 + (Math.random() - 0.5) * 240)), Math.min(h * 0.72, Math.max(h * 0.18, y0 - 40)), 40), 280);
  }

  function stepFireworks() {
    if (!fwCtx || !fwCanvas) return;
    const w = document.documentElement.clientWidth || window.innerWidth;
    const h = window.innerHeight;
    fwCtx.clearRect(0, 0, w, h);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.trail.push({ x: p.x, y: p.y, a: p.alpha });
      if (p.trail.length > 6) p.trail.shift();

      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.085;
      p.vx *= 0.985;
      p.alpha -= p.decay;

      if (p.alpha <= 0) {
        particles.splice(i, 1);
        continue;
      }

      for (let t = 0; t < p.trail.length; t++) {
        const tr = p.trail[t];
        fwCtx.save();
        fwCtx.globalAlpha = Math.max(0, tr.a * ((t + 1) / p.trail.length) * 0.45);
        fwCtx.fillStyle = p.color;
        fwCtx.beginPath();
        fwCtx.arc(tr.x, tr.y, p.size * 0.65, 0, Math.PI * 2);
        fwCtx.fill();
        fwCtx.restore();
      }

      fwCtx.save();
      fwCtx.globalAlpha = Math.max(0, p.alpha);
      fwCtx.fillStyle = p.color;
      fwCtx.shadowColor = p.color;
      fwCtx.shadowBlur = 14;
      fwCtx.beginPath();
      fwCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      fwCtx.fill();
      fwCtx.restore();
    }

    for (let j = sparks.length - 1; j >= 0; j--) {
      const s = sparks[j];
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.05;
      s.life -= 0.032;
      if (s.life <= 0) {
        sparks.splice(j, 1);
        continue;
      }
      fwCtx.save();
      fwCtx.globalAlpha = Math.max(0, s.life);
      fwCtx.fillStyle = s.color;
      fwCtx.beginPath();
      fwCtx.arc(s.x, s.y, 1.6, 0, Math.PI * 2);
      fwCtx.fill();
      fwCtx.restore();
    }

    if (particles.length > 0 || sparks.length > 0) {
      fwRaf = requestAnimationFrame(stepFireworks);
    } else {
      fwCtx.clearRect(0, 0, w, h);
      fwRaf = 0;
    }
  }

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest("#lyrics-modal, .lyrics-modal, .modal-inner, [data-no-firework]")) return;

    const ghosveltTrigger = target.closest(".hero-title, .logo, #footer-ghosvelt-btn, [data-ghosvelt-firework]");
    if (!ghosveltTrigger) return;

    triggerFireworks(event.clientX, event.clientY);
  });
})();

// --- Блокировка масштабирования без блокировки вертикальной прокрутки ---
(() => {
  document.addEventListener("wheel", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.cancelable) {
      e.preventDefault();
    }
  }, { passive: false });

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === "+" || e.key === "-" || e.key === "=" || e.key === "0")) {
      e.preventDefault();
    }
  });

  ["gesturestart", "gesturechange", "gestureend"].forEach((evName) => {
    document.addEventListener(evName, (e) => {
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
  });

  document.addEventListener("touchstart", (e) => {
    if (e.touches && e.touches.length > 1 && e.cancelable) {
      e.preventDefault();
    }
  }, { passive: false });

  document.addEventListener("touchmove", (e) => {
    if (e.touches && e.touches.length > 1 && e.cancelable) {
      e.preventDefault();
    }
  }, { passive: false });

  let lastTouchEnd = 0;
  document.addEventListener("touchend", (e) => {
    if (!e.touches || e.touches.length > 0) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target && target.closest("input, textarea, select, button, a, .lyrics-content")) return;
    const now = Date.now();
    if (now - lastTouchEnd <= 260 && e.cancelable) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  }, { passive: false });
})();
