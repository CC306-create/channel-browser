import { YouTubeChannelAPI, normalizeAvatarUrl, getBestThumbUrl } from "./ytApi.js";

const API_KEY = "AIzaSyClYaWwRSbmMQPaZrW4CcCLzeHRG3XnKeo";
const PAGE_SIZE = 24;

const ytApi = new YouTubeChannelAPI({ apiKey: API_KEY });

const searchForm = document.getElementById("search-form");
const channelInput = document.getElementById("channel-input");
const mainNav = document.getElementById("main-nav");
const navChannels = document.getElementById("nav-channels");
const navHistory = document.getElementById("nav-history");

const channelHeader = document.getElementById("channel-header");
const backToMainBtn = document.getElementById("back-to-main");
const saveChannelBtn = document.getElementById("save-channel-btn");
const channelAvatarEl = document.getElementById("channel-avatar");
const channelNameEl = document.getElementById("channel-name");
const tabVideos = document.getElementById("tab-videos");
const tabPlaylists = document.getElementById("tab-playlists");

const statusEl = document.getElementById("status");
const channelsView = document.getElementById("channels-view");
const historyView = document.getElementById("history-view");
const channelView = document.getElementById("channel-view");
const videosView = document.getElementById("videos-view");
const playlistsView = document.getElementById("playlists-view");
const playlistItemsView = document.getElementById("playlist-items-view");
const backToPlaylistsBtn = document.getElementById("back-to-playlists");
const activePlaylistTitleEl = document.getElementById("active-playlist-title");
const playlistVideosGrid = document.getElementById("playlist-videos-grid");

const playerModal = document.getElementById("player-modal");
const playerAvatarEl = document.getElementById("player-avatar");
const playerTitleEl = document.getElementById("player-title");
const nextVideoBtn = document.getElementById("next-video-btn");
const closePlayerBtn = document.getElementById("close-player");

let currentChannelRecord = null;
let currentChannelId = null;
let currentChannelTitle = "";
let currentChannelAvatar = "";
let uploadsPlaylistId = null;
let nextPageToken = "";

let loadedVideos = [];
let activePlaylistVideos = [];
let isLoadingPage = false;
let refreshingAvatars = false;

let player = null;
let activeVideo = null;
let playQueue = [];
let playQueueIndex = -1;
let saveTimer = null;

function attachThumbWithFallback(imgEl, videoId, fallbackUrl = "") {
  const primary = getBestThumbUrl(videoId, fallbackUrl);
  const hq = videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg` : fallbackUrl;
  let stage = 0;

  imgEl.loading = "lazy";
  imgEl.decoding = "async";
  imgEl.alt = "";
  imgEl.src = primary || hq || "";

  imgEl.addEventListener("error", () => {
    stage += 1;
    if (stage === 1 && hq && imgEl.src !== hq) {
      imgEl.src = hq;
    } else if (stage === 2 && fallbackUrl && imgEl.src !== fallbackUrl) {
      imgEl.src = fallbackUrl;
    }
  });
}

function getChannelAvatar(channelId) {
  const saved = ytApi.getSavedChannels().find((c) => c.id === channelId);
  return normalizeAvatarUrl(saved?.avatar || currentChannelAvatar || "", 240);
}

function createAvatarElement(src, title, size = "sm") {
  const isLg = size === "lg";
  const safeSrc = normalizeAvatarUrl(src, isLg ? 240 : 88);
  const initial = (title || "?").trim().charAt(0).toUpperCase() || "?";
  const cls = isLg ? "channel-avatar-lg" : "avatar-sm";

  if (!safeSrc) {
    const span = document.createElement("span");
    span.className = `avatar-fallback avatar-fallback-${isLg ? "lg" : "sm"}`;
    span.textContent = initial;
    return span;
  }

  const img = document.createElement("img");
  img.className = cls;
  img.src = safeSrc;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.addEventListener(
    "error",
    () => {
      const span = document.createElement("span");
      span.className = `avatar-fallback avatar-fallback-${isLg ? "lg" : "sm"}`;
      span.textContent = initial;
      img.replaceWith(span);
    },
    { once: true }
  );
  return img;
}

function updateSaveChannelButton() {
  if (!currentChannelRecord || !saveChannelBtn) return;
  const saved = ytApi.isChannelSaved(currentChannelRecord.id);
  saveChannelBtn.textContent = saved ? "✓ Added" : "+ Add Channel";
  saveChannelBtn.classList.toggle("active", saved);
}

function toggleSaveCurrentChannel() {
  if (!currentChannelRecord) return;
  ytApi.toggleSavedChannel(currentChannelRecord);
  updateSaveChannelButton();
}

async function refreshSavedChannelAvatars() {
  if (refreshingAvatars) return;
  const channels = ytApi.getSavedChannels();
  if (!channels.length) return;

  refreshingAvatars = true;
  try {
    const freshList = await ytApi.getChannelsByIds(channels.map((c) => c.id));
    const map = new Map(freshList.map((ch) => [ch.id, ch]));

    let changed = false;
    const updated = channels.map((ch) => {
      const fresh = map.get(ch.id);
      if (!fresh) return ch;
      if (fresh.avatar && fresh.avatar !== ch.avatar) changed = true;
      return {
        ...ch,
        title: fresh.title || ch.title,
        description: fresh.description ?? ch.description,
        avatar: fresh.avatar || ch.avatar,
        uploadsPlaylistId: fresh.uploadsPlaylistId || ch.uploadsPlaylistId
      };
    });

    if (changed) {
      ytApi.updateSavedChannels(updated);
      if (!channelsView.classList.contains("hidden")) {
        renderMainChannels();
      }
    }
  } catch {
    // Ignore transient network errors
  } finally {
    refreshingAvatars = false;
  }
}

function renderMainChannels() {
  const channels = ytApi.getSavedChannels();
  channelsView.innerHTML = "";
  if (!channels.length) {
    channelsView.innerHTML = `<div class="status">No channels added yet. Search a channel above and tap "+ Add Channel".</div>`;
    return;
  }

  channels.forEach((ch) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "channel-tile";

    const avatarEl = createAvatarElement(ch.avatar, ch.title, "lg");
    const nameEl = document.createElement("span");
    nameEl.className = "channel-tile-name";
    nameEl.textContent = ch.title || "";

    tile.append(avatarEl, nameEl);
    tile.addEventListener("click", () => openChannelById(ch));
    channelsView.appendChild(tile);
  });
}

function renderHistory() {
  const history = ytApi.getHistory();
  historyView.innerHTML = "";
  if (!history.length) {
    historyView.innerHTML = `<div class="status">No watched videos in history yet.</div>`;
    return;
  }

  historyView.className = "history-list grid-4";
  history.forEach((v, idx) => {
    const avatar = v.channelAvatar || getChannelAvatar(v.channelId);
    const card = document.createElement("article");
    card.className = "card";

    const thumb = document.createElement("img");
    thumb.className = "thumb";
    attachThumbWithFallback(thumb, v.id, v.thumb);

    const body = document.createElement("div");
    body.className = "card-body";

    const metaRow = document.createElement("div");
    metaRow.className = "card-meta-row";
    metaRow.appendChild(createAvatarElement(avatar, v.channelTitle || v.title, "sm"));

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = v.title || "";
    metaRow.appendChild(title);

    const desc = document.createElement("p");
    desc.className = "card-desc";
    desc.textContent = v.channelTitle || "";

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-btn";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      ytApi.removeHistoryItem(v.id);
      renderHistory();
    });

    actions.appendChild(removeBtn);
    body.append(metaRow, desc);
    card.append(thumb, body, actions);
    card.addEventListener("click", () => openFullscreenPlayer(v, history, idx));
    historyView.appendChild(card);
  });
}

function showMainTab(tab) {
  channelHeader.classList.add("hidden");
  mainNav.classList.remove("hidden");
  channelView.classList.add("hidden");

  const isChannels = tab === "channels";
  navChannels.classList.toggle("active", isChannels);
  navHistory.classList.toggle("active", !isChannels);
  channelsView.classList.toggle("hidden", !isChannels);
  historyView.classList.toggle("hidden", isChannels);

  if (isChannels) {
    renderMainChannels();
    refreshSavedChannelAvatars();
    statusEl.textContent = "Saved channels";
  } else {
    renderHistory();
    statusEl.textContent = "Watch history";
  }
}

function createVideoCard(v, queueSource, idx) {
  const avatar = v.channelAvatar || currentChannelAvatar || "";
  const card = document.createElement("article");
  card.className = "card";

  const thumb = document.createElement("img");
  thumb.className = "thumb";
  attachThumbWithFallback(thumb, v.id, v.thumb);

  const body = document.createElement("div");
  body.className = "card-body";

  const metaRow = document.createElement("div");
  metaRow.className = "card-meta-row";
  metaRow.appendChild(createAvatarElement(avatar, v.channelTitle || currentChannelTitle || v.title, "sm"));

  const title = document.createElement("h3");
  title.className = "card-title";
  title.textContent = v.title || "";
  metaRow.appendChild(title);

  const desc = document.createElement("p");
  desc.className = "card-desc";
  desc.textContent = v.description || "";

  body.append(metaRow, desc);
  card.append(thumb, body);
  card.addEventListener("click", () => openFullscreenPlayer(v, queueSource, idx));
  return card;
}

function appendVideosToGrid(videos, startIndex) {
  videos.forEach((v, i) => {
    videosView.appendChild(createVideoCard(v, loadedVideos, startIndex + i));
  });
}

async function loadNextVideoPage(channelId) {
  if (!uploadsPlaylistId || isLoadingPage) return [];
  if (loadedVideos.length > 0 && !nextPageToken) return [];

  isLoadingPage = true;
  try {
    const page = await ytApi.getPlaylistPage(uploadsPlaylistId, {
      pageToken: nextPageToken,
      maxResults: PAGE_SIZE,
      channelMeta: {
        id: currentChannelId,
        title: currentChannelTitle,
        avatar: currentChannelAvatar
      }
    });
    if (currentChannelId !== channelId) return [];

    nextPageToken = page.nextPageToken || "";
    const startIndex = loadedVideos.length;
    loadedVideos.push(...page.items);
    appendVideosToGrid(page.items, startIndex);
    statusEl.textContent = currentChannelTitle || "";
    return page.items;
  } finally {
    if (currentChannelId === channelId) {
      isLoadingPage = false;
    }
  }
}

async function openChannelById(channelRecord) {
  currentChannelRecord = {
    ...channelRecord,
    avatar: normalizeAvatarUrl(channelRecord.avatar || "", 240)
  };
  currentChannelId = currentChannelRecord.id;
  currentChannelTitle = currentChannelRecord.title;
  currentChannelAvatar = currentChannelRecord.avatar;
  uploadsPlaylistId = currentChannelRecord.uploadsPlaylistId;
  nextPageToken = "";
  loadedVideos = [];
  activePlaylistVideos = [];
  isLoadingPage = false;
  videosView.innerHTML = "";
  playlistsView.innerHTML = "";
  playlistVideosGrid.innerHTML = "";

  mainNav.classList.add("hidden");
  channelsView.classList.add("hidden");
  historyView.classList.add("hidden");
  channelHeader.classList.remove("hidden");
  channelView.classList.remove("hidden");

  channelNameEl.textContent = currentChannelTitle;
  channelAvatarEl.referrerPolicy = "no-referrer";
  channelAvatarEl.src = currentChannelAvatar;
  updateSaveChannelButton();

  showChannelTab("videos");
  statusEl.textContent = currentChannelTitle || "";
  window.scrollTo(0, 0);

  const channelSnapshot = currentChannelId;
  await loadNextVideoPage(channelSnapshot);
  await loadPlaylists();
}

async function searchChannel(query) {
  statusEl.textContent = "Searching...";
  const channel = await ytApi.searchChannel(query);
  if (!channel) {
    statusEl.textContent = "No channel found.";
    return;
  }
  await openChannelById(channel);
}

async function loadPlaylists() {
  if (!currentChannelId) return;
  const playlists = await ytApi.getChannelPlaylists(currentChannelId, 30);
  playlistsView.innerHTML = "";

  playlists.forEach((pl) => {
    const card = document.createElement("article");
    card.className = "card";

    const thumb = document.createElement("img");
    thumb.className = "thumb";
    thumb.src = pl.thumb;
    thumb.alt = "";
    thumb.loading = "lazy";

    const body = document.createElement("div");
    body.className = "card-body";

    const metaRow = document.createElement("div");
    metaRow.className = "card-meta-row";
    metaRow.appendChild(createAvatarElement(currentChannelAvatar, currentChannelTitle, "sm"));

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = pl.title || "";
    metaRow.appendChild(title);

    const desc = document.createElement("p");
    desc.className = "card-desc";
    desc.textContent = pl.description || "";

    body.append(metaRow, desc);
    card.append(thumb, body);
    card.addEventListener("click", () => openPlaylist(pl.id, pl.title));
    playlistsView.appendChild(card);
  });
}

async function openPlaylist(playlistId, title) {
  statusEl.textContent = title || "";
  const page = await ytApi.getPlaylistPage(playlistId, {
    maxResults: 50,
    channelMeta: {
      id: currentChannelId,
      title: currentChannelTitle,
      avatar: currentChannelAvatar
    }
  });

  activePlaylistVideos = page.items;
  activePlaylistTitleEl.textContent = title;
  playlistsView.classList.add("hidden");
  playlistItemsView.classList.remove("hidden");

  playlistVideosGrid.innerHTML = "";
  activePlaylistVideos.forEach((v, i) => {
    playlistVideosGrid.appendChild(createVideoCard(v, activePlaylistVideos, i));
  });
}

function showChannelTab(tab) {
  const isVideos = tab === "videos";
  tabVideos.classList.toggle("active", isVideos);
  tabPlaylists.classList.toggle("active", !isVideos);
  videosView.classList.toggle("hidden", !isVideos);

  if (isVideos) {
    playlistsView.classList.add("hidden");
    playlistItemsView.classList.add("hidden");
  } else {
    playlistItemsView.classList.add("hidden");
    playlistsView.classList.remove("hidden");
  }
}

function openFullscreenPlayer(video, queue = null, index = -1) {
  activeVideo = video;
  if (Array.isArray(queue) && queue.length > 0) {
    playQueue = queue;
    playQueueIndex = index >= 0 ? index : queue.findIndex((v) => v.id === video.id);
  } else {
    playQueue = [video];
    playQueueIndex = 0;
  }

  playerAvatarEl.referrerPolicy = "no-referrer";
  playerAvatarEl.src = normalizeAvatarUrl(video.channelAvatar || getChannelAvatar(video.channelId), 88);
  playerTitleEl.textContent = video.title;
  playerModal.classList.remove("hidden");

  if (playerModal.requestFullscreen) {
    playerModal.requestFullscreen().catch(() => {});
  } else if (playerModal.webkitRequestFullscreen) {
    playerModal.webkitRequestFullscreen();
  }

  const startSeconds = ytApi.getTimestamp(video.id);
  ytApi.recordHistory(video, startSeconds);

  if (window.YT && window.YT.Player) {
    if (player) {
      player.loadVideoById({ videoId: video.id, startSeconds });
    } else {
      player = new YT.Player("yt-player", {
        host: "https://www.youtube-nocookie.com",
        videoId: video.id,
        playerVars: {
          autoplay: 1,
          fs: 1,
          rel: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          start: startSeconds
        },
        events: {
          onReady: (e) => e.target.playVideo(),
          onStateChange: (e) => {
            if (e.data === YT.PlayerState.PLAYING && activeVideo) {
              ytApi.recordHistory(activeVideo, player.getCurrentTime());
            } else if (e.data === YT.PlayerState.ENDED) {
              playNextInQueue();
            }
          }
        }
      });
    }
  }

  clearInterval(saveTimer);
  saveTimer = setInterval(() => {
    if (player && activeVideo && typeof player.getCurrentTime === "function") {
      ytApi.recordHistory(activeVideo, player.getCurrentTime());
    }
  }, 3000);
}

async function playNextInQueue() {
  if (playQueueIndex + 1 < playQueue.length) {
    const nextVideo = playQueue[playQueueIndex + 1];
    openFullscreenPlayer(nextVideo, playQueue, playQueueIndex + 1);
    return;
  }

  if (playQueue === loadedVideos && nextPageToken && currentChannelId) {
    const added = await loadNextVideoPage(currentChannelId);
    if (added.length > 0) {
      const nextIdx = loadedVideos.length - added.length;
      openFullscreenPlayer(added[0], loadedVideos, nextIdx);
    }
  }
}

function closePlayer() {
  clearInterval(saveTimer);
  if (player && activeVideo && typeof player.getCurrentTime === "function") {
    ytApi.recordHistory(activeVideo, player.getCurrentTime());
    player.stopVideo();
  }
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  playerModal.classList.add("hidden");
}

window.addEventListener(
  "scroll",
  () => {
    if (channelView.classList.contains("hidden") || videosView.classList.contains("hidden")) return;
    if (!nextPageToken || isLoadingPage || !currentChannelId) return;
    const distFromBottom =
      document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
    if (distFromBottom <= 320) {
      loadNextVideoPage(currentChannelId).catch(() => {});
    }
  },
  { passive: true }
);

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = channelInput.value.trim();
  if (q) {
    searchChannel(q).catch((err) => {
      statusEl.textContent = err.message;
    });
  }
});

navChannels.addEventListener("click", () => showMainTab("channels"));
navHistory.addEventListener("click", () => showMainTab("history"));
backToMainBtn.addEventListener("click", () => showMainTab("channels"));
saveChannelBtn.addEventListener("click", toggleSaveCurrentChannel);
tabVideos.addEventListener("click", () => showChannelTab("videos"));
tabPlaylists.addEventListener("click", () => showChannelTab("playlists"));
backToPlaylistsBtn.addEventListener("click", () => showChannelTab("playlists"));
nextVideoBtn.addEventListener("click", () => {
  playNextInQueue();
});
closePlayerBtn.addEventListener("click", closePlayer);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

showMainTab("channels");