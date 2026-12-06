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
const socialGrid = $("#social-grid"), toastElement = $("#toast");
const mobileMenuToggle = $("#mobile-menu-toggle"), mobileNav = $("#mobile-nav");

let activeFilter = "all", selectedAlbumTitle = null, currentTrack = null, isSeeking = false, toastTimer = null;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function showToast(message) {
  if (!toastElement) return;
  toastElement.textContent = message;
  toastElement.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElement.classList.remove("visible"), 2800);
}

function initializeSiteConfig() {
  $("#hero-description").textContent = SITE_CONFIG.description;
  $("#current-year").textContent = new Date().getFullYear();
  const releaseCount = TRACKS_DATA.filter(track => track.releaseType === "single").length + getAlbums().length;
  trackCount.textContent = String(releaseCount).padStart(2, "0");
}

function createTrackCard(track) {
  const title = escapeHTML(track.title), tag = escapeHTML(track.tag);
  const cover = escapeHTML(track.cover), meta = escapeHTML(track.meta);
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
        <button class="track-action" type="button" data-action="lyrics" data-tag="${tag}">≡ Текст</button>
        <button class="track-action" type="button" data-action="download" data-tag="${tag}">↓ MP3</button>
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
  if (!track?.audioUrl) return showToast("Аудиофайл пока не добавлен");
  if (currentTrack?.tag === track.tag) {
    if (audio.paused) {
      try { await audio.play(); } catch { showToast("Не удалось воспроизвести аудио"); }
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
    if (error.name === "NotAllowedError") showToast("Нажмите кнопку воспроизведения ещё раз");
    else showToast("Не удалось загрузить");
  }
}

function togglePlayback() {
  if (!currentTrack) return;
  if (audio.paused) audio.play().catch(() => showToast("Не удалось воспроизвести аудио."));
  else audio.pause();
}
audio.addEventListener("play", () => { playerPlay.textContent = "Ⅱ"; playerPlay.setAttribute("aria-label","Приостановить воспроизведение"); });
audio.addEventListener("pause", () => { playerPlay.textContent = "▶"; playerPlay.setAttribute("aria-label","Воспроизвести"); });
audio.addEventListener("loadedmetadata", () => { playerDuration.textContent = formatTime(audio.duration); });
audio.addEventListener("timeupdate", () => {
  if (!isSeeking) playerSeek.value = audio.duration ? audio.currentTime / audio.duration * 100 : 0;
  playerCurrent.textContent = formatTime(audio.currentTime);
});
audio.addEventListener("ended", () => {
  const index = TRACKS_DATA.findIndex(track => track.tag === currentTrack?.tag);
  if (TRACKS_DATA[index + 1]) playTrack(TRACKS_DATA[index + 1]);
  else audio.currentTime = 0;
});
audio.addEventListener("error", () => { if (currentTrack) showToast("Ошибка загрузки аудио. Проверьте наличие MP3-файла."); });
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
});

function openLyrics(track) {
  if (!track) return;
  lyricsTitle.textContent = track.title;
  lyricsMeta.textContent = track.meta;
  lyricsContent.textContent = track.lyrics || "Текст песни скоро появится";
  if (!lyricsModal.open) lyricsModal.showModal();
  lyricsContent.scrollTop = 0;
}
function closeLyrics() { if (lyricsModal.open) lyricsModal.close(); }
$("#modal-close").addEventListener("click", closeLyrics);
lyricsModal.addEventListener("click", event => { if (event.target === lyricsModal) closeLyrics(); });

function downloadTrack(track) {
  const url = safeURL(track?.downloadUrl);
  if (!url) return showToast("Ссылка на скачивание пока не добавлена.");
  const link = document.createElement("a");
  link.href = url; link.download = `${track.tag}.mp3`; link.rel = "noopener";
  document.body.appendChild(link); link.click(); link.remove();
  showToast(`Подготовка скачивания: ${track.title}`);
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

function renderSocials() {
  socialGrid.innerHTML = SITE_CONFIG.socials.map(social => {
    const url = safeURL(social.url);
    const title = escapeHTML(social.title);
    return url
      ? `<a class="social-card" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer" aria-label="${title} GHOSVELT"><strong>${title}</strong><span aria-hidden="true">↗</span></a>`
      : `<div class="social-card" aria-label="${title} — ссылка скоро появится"><strong>${title}</strong><span aria-hidden="true">↗</span></div>`;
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
  showToast(enabled ? "Гирлянда включена" : "Гирлянда выключена");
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
  console.info(`[GHOSVELT] Website initialized. Tracks: ${TRACKS_DATA.length}`);
}
initializeApp();
