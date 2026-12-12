import { SITE_CONFIG, TRACKS_DATA } from "./tracks.js";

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
  $("#current-year").textContent = new Date().getFullYear();
  const songCount = TRACKS_DATA.length;
  trackCount.textContent = String(songCount).padStart(2, "0");
  const countLabel = $("#track-count-label");
  if (countLabel) countLabel.textContent = "ТРЕКОВ";
}

function createTrackCard(track) {
  const title = escapeHTML(track.title), tag = escapeHTML(track.tag);
  const cover = escapeHTML(track.cover), meta = escapeHTML(track.meta);
  return `<article class="track-card" data-track-tag="${tag}">
    <div class="track-cover-wrap">
      <img class="track-cover" src="${cover}" alt="Обложка трека ${title}" loading="lazy" decoding="async">
      <div class="cover-fallback" aria-hidden="true">G</div>
      <span class="track-type">${track.releaseType === "album" ? "ALBUM" : "SINGLE"}</span>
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
      try { await audio.play(); recordAction("Слушал", track.title); } catch { console.warn("[GHOSVELT]", "Не удалось воспроизвести аудио"); }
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
  try { await audio.play(); recordAction("Слушал", track.title); }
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
  recordAction("Текст", track.title);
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
  if (url && track) recordAction("Скачал", track.title);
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
  // Respect the device motion preference on first load, while keeping manual toggle available.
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

document.addEventListener("click", event => {
  const link = event.target.closest("#social-grid a, #platform-grid a");
  if (!link) return;
  const label = link.querySelector("strong")?.textContent || link.querySelector("span:last-of-type")?.textContent || link.getAttribute("aria-label") || "ссылку";
  recordAction("Переход", label.replace(/^Открыть GHOSVELT на /, ""));
});


/* GHOSVELT Analytics v2 — Hardware Device ID + Cloudflare Pages /api/analytics + Supabase RPC fallback */
import { SUPABASE_URL, SUPABASE_ANON_KEY, SITE_HOSTNAME } from "./analytics-config.js";

const analyticsConsent = $("#analytics-consent");
const visitorCounter = $("#visitor-counter");
const visitorCount = $("#visitor-count");

const CF_ANALYTICS_ENDPOINT = "/api/analytics";
const SUPABASE_RPC_ENDPOINT = `${SUPABASE_URL}/rest/v1/rpc/record_visitor_v2`;
const SUPABASE_COUNT_ENDPOINT = `${SUPABASE_URL}/rest/v1/rpc/get_public_visitor_count_v2`;

const ANALYTICS_ENABLED = Boolean(
  typeof SUPABASE_URL === "string" &&
  SUPABASE_URL.startsWith("https://") &&
  SUPABASE_URL.includes(".supabase.co") &&
  typeof SUPABASE_ANON_KEY === "string" &&
  SUPABASE_ANON_KEY.startsWith("sb_publishable_")
);

let analyticsDeviceId = null;
let analyticsStartedAt = 0;
let analyticsLastSentAt = 0;
let analyticsHeartbeat = null;
let analyticsIsNewVisit = false;
let analyticsQueue = Promise.resolve();
const recentAnalyticsActions = new Map();

function getWebGLRenderer() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl) return "no-webgl";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (ext) {
      return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "unknown-gpu");
    }
    return String(gl.getParameter(gl.RENDERER) || "generic-gpu");
  } catch {
    return "error-webgl";
  }
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  if (crypto?.subtle?.digest) {
    const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(hashBuffer)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  // Fallback deterministic 64-char hex if WebCrypto is unavailable (e.g. non-HTTPS local preview)
  let h1 = 0x811c9dc5, h2 = 0x1b873593, h3 = 0x85ebca6b, h4 = 0xc2b2ae35;
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x1b873593);
    h3 = Math.imul(h3 ^ c, 0x85ebca6b);
    h4 = Math.imul(h4 ^ c, 0xc2b2ae35);
  }
  return [h1, h2, h3, h4, h1 ^ h3, h2 ^ h4, h1 ^ h2, h3 ^ h4]
    .map(n => (n >>> 0).toString(16).padStart(8, "0"))
    .join("");
}

/**
 * Computes a hardware-based SHA-256 device identifier that remains identical
 * across different browsers (Chrome, Safari, Telegram, Opera, Samsung Internet)
 * and network switches (Wi-Fi / Mobile Data) on the same physical device.
 */
async function getHardwareDeviceId() {
  const w = Math.min(screen.width || 0, screen.height || 0);
  const h = Math.max(screen.width || 0, screen.height || 0);
  const dpr = Number(window.devicePixelRatio || 1).toFixed(2);
  const cores = navigator.hardwareConcurrency || 0;
  const memory = navigator.deviceMemory || 0;
  const touch = navigator.maxTouchPoints || 0;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const platform = navigator.userAgentData?.platform || navigator.platform || "unknown";
  const gpu = getWebGLRenderer();

  const rawSignature = [
    `gpu:${gpu}`,
    `res:${w}x${h}`,
    `dpr:${dpr}`,
    `cpu:${cores}`,
    `ram:${memory}`,
    `touch:${touch}`,
    `tz:${tz}`,
    `plat:${platform}`
  ].join("|");

  return await sha256Hex(rawSignature);
}

function getDeviceInfo() {
  const ua = navigator.userAgent || "";
  const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const isMobile = !isTablet && /Mobi|Android|iPhone|iPod|Windows Phone/i.test(ua);
  const device = isTablet ? "Планшет" : (isMobile ? "Телефон" : "Компьютер");

  let os = "Неизвестная ОС";
  if (/Windows NT 10|Windows NT 11/.test(ua)) os = "Windows";
  else if (/Windows/.test(ua)) os = "Windows";
  else if (/Android/.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/.test(ua)) os = "iOS";
  else if (/Mac OS X/.test(ua)) os = "macOS";
  else if (/Linux/.test(ua)) os = "Linux";

  let browser = "Браузер";
  if (/Telegram/i.test(ua)) browser = "Telegram";
  else if (/SamsungBrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/YaBrowser/i.test(ua)) browser = "Yandex";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Firefox\/|FxiOS/i.test(ua)) browser = "Firefox";
  else if (/CriOS|Chrome\//.test(ua) && !/Edg\/|OPR\/|YaBrowser|SamsungBrowser/.test(ua)) browser = "Chrome";
  else if (/Safari\//.test(ua) && !/Chrome\/|CriOS/.test(ua)) browser = "Safari";

  return {
    device,
    os_browser: `${os} / ${browser}`
  };
}

function formatVisitorCount(target) {
  if (!visitorCount) return;
  const start = Number(visitorCount.textContent?.replace(/\D/g, "")) || 0;
  const duration = reducedMotion ? 0 : 850;
  const started = performance.now();
  function frame(now) {
    const progress = duration ? Math.min(1, (now - started) / duration) : 1;
    const eased = 1 - Math.pow(1 - progress, 3);
    visitorCount.textContent = Math.round(start + (target - start) * eased).toLocaleString("ru-RU");
    if (progress < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

async function loadVisitorCount() {
  if (!ANALYTICS_ENABLED) return;
  try {
    const response = await fetch(SUPABASE_COUNT_ENDPOINT, {
      method: "POST",
      headers: {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json"
      },
      body: "{}"
    });
    if (!response.ok) throw new Error(`Count HTTP ${response.status}`);
    const count = await response.json();
    if (visitorCounter) visitorCounter.hidden = false;
    formatVisitorCount(Number(count) || 0);
  } catch (error) {
    console.warn("[GHOSVELT analytics] Счётчик временно недоступен:", error);
  }
}

async function postToCloudflareOrSupabase(bodyObj) {
  // 1. Primary path: Cloudflare Pages Function (/api/analytics) to capture real CF-Connecting-IP & CF-IPCountry
  try {
    const cfRes = await fetch(CF_ANALYTICS_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyObj),
      keepalive: true
    });
    if (cfRes.ok) return;
    console.warn(`[GHOSVELT analytics] /api/analytics вернул ${cfRes.status}, переключаюсь на прямой RPC`);
  } catch (err) {
    console.warn("[GHOSVELT analytics] /api/analytics недоступен, переключаюсь на прямой RPC");
  }

  // 2. Fallback path: Direct Supabase RPC call if /api/analytics is unavailable
  const rpcPayload = {
    p_device_id: bodyObj.device_id,
    p_ip_address: "Не определён",
    p_country: "—",
    p_device: bodyObj.device,
    p_os_browser: bodyObj.os_browser,
    p_elapsed_seconds: bodyObj.elapsed_seconds,
    p_action_text: bodyObj.action_text,
    p_is_new_visit: bodyObj.is_new_visit
  };
  const sbRes = await fetch(SUPABASE_RPC_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": SUPABASE_ANON_KEY,
      "Authorization": `Bearer ${SUPABASE_ANON_KEY}`
    },
    body: JSON.stringify(rpcPayload),
    keepalive: true
  });
  if (!sbRes.ok) {
    throw new Error(`Supabase RPC ${sbRes.status}: ${await sbRes.text()}`);
  }
}

async function sendAnalytics(actionText = null, elapsedSeconds = 0, isNewVisit = false) {
  if (!ANALYTICS_ENABLED || !analyticsDeviceId) return;
  const info = getDeviceInfo();
  const bodyObj = {
    device_id: analyticsDeviceId,
    device: info.device,
    os_browser: info.os_browser,
    elapsed_seconds: Math.max(0, Math.min(60, Math.floor(elapsedSeconds))),
    action_text: actionText ? String(actionText).slice(0, 160) : null,
    is_new_visit: Boolean(isNewVisit)
  };

  analyticsQueue = analyticsQueue
    .then(() => postToCloudflareOrSupabase(bodyObj))
    .catch(error => console.warn("[GHOSVELT analytics] Ошибка отправки:", error));
  return analyticsQueue;
}

function recordAction(type, title = "") {
  if (!analyticsStartedAt) return;
  const formatted = title ? `${type}: ${title}` : type;
  const now = Date.now();
  if (now - (recentAnalyticsActions.get(formatted) || 0) < 4000) return;
  recentAnalyticsActions.set(formatted, now);
  sendAnalytics(formatted, 0, false);
}

function startAnalyticsSession() {
  analyticsStartedAt = Date.now();
  analyticsLastSentAt = Date.now();

  // Count 1 visit per browser tab session
  const sessionFlagKey = "ghosvelt-visit-counted-v2";
  let isNewVisit = false;
  try {
    if (!sessionStorage.getItem(sessionFlagKey)) {
      sessionStorage.setItem(sessionFlagKey, "1");
      isNewVisit = true;
    }
  } catch {
    isNewVisit = !analyticsIsNewVisit;
  }
  analyticsIsNewVisit = true;

  sendAnalytics("Просмотр сайта", 0, isNewVisit).then(() => loadVisitorCount());

  clearInterval(analyticsHeartbeat);
  analyticsHeartbeat = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    const elapsed = Math.floor((now - analyticsLastSentAt) / 1000);
    if (elapsed > 0) {
      analyticsLastSentAt = now;
      sendAnalytics(null, Math.min(elapsed, 30), false);
    }
  }, 15000);
}

function flushAnalytics() {
  if (!analyticsStartedAt || !analyticsDeviceId) return;
  const elapsed = Math.max(0, Math.min(30, Math.floor((Date.now() - analyticsLastSentAt) / 1000)));
  analyticsLastSentAt = Date.now();
  if (elapsed > 0) {
    sendAnalytics(null, elapsed, false);
  }
}

async function initializeAnalytics() {
  if (!ANALYTICS_ENABLED) {
    console.warn("[GHOSVELT analytics] Проверьте SUPABASE_URL и SUPABASE_ANON_KEY в analytics-config.js");
    return;
  }

  // Always load & show public visitor count in Hero regardless of consent state
  await loadVisitorCount();

  const consentKey = "ghosvelt-analytics-consent-v2";
  const consent = localStorage.getItem(consentKey);
  if (!consent && analyticsConsent) analyticsConsent.hidden = false;

  const begin = async () => {
    if (analyticsConsent) analyticsConsent.hidden = true;
    analyticsDeviceId = await getHardwareDeviceId();
    startAnalyticsSession();
  };

  $("#analytics-accept")?.addEventListener("click", () => {
    localStorage.setItem(consentKey, "yes");
    begin();
  });

  $("#analytics-decline")?.addEventListener("click", () => {
    localStorage.setItem(consentKey, "no");
    if (analyticsConsent) analyticsConsent.hidden = true;
  });

  if (consent === "yes") {
    await begin();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushAnalytics();
    } else if (analyticsStartedAt) {
      analyticsLastSentAt = Date.now();
    }
  });

  window.addEventListener("pagehide", flushAnalytics);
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
