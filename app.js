import { YouTubeChannelAPI, getShortsPlaylistId } from "./ytApi.js";

const API_KEY = "AIzaSyClYaWwRSbmMQPaZrW4CcCLzeHRG3XnKeo";
const api = new YouTubeChannelAPI({ apiKey: API_KEY });

const searchForm = document.getElementById("search-form");
const backFromSearchBtn = document.getElementById("back-from-search");
const channelInput = document.getElementById("channel-input");
const statusEl = document.getElementById("status");

const tabChannels = document.getElementById("tab-channels");
const tabHistory = document.getElementById("tab-history");
const tabSettings = document.getElementById("tab-settings");

const channelsView = document.getElementById("channels-view");
const folderPills = document.getElementById("folder-pills");
const newFolderBtn = document.getElementById("new-folder-btn");
const deleteFolderBtn = document.getElementById("delete-folder-btn");
const channelsGrid = document.getElementById("channels-grid");
const folderAddSection = document.getElementById("folder-add-section");
const folderAvailableGrid = document.getElementById("folder-available-grid");

const searchView = document.getElementById("search-view");
const searchChannelsSection = document.getElementById("search-channels-section");
const searchChannelsGrid = document.getElementById("search-channels-grid");
const searchVideosSection = document.getElementById("search-videos-section");
const searchVideosGrid = document.getElementById("search-videos-grid");
const loadMoreSearchBtn = document.getElementById("load-more-search");

const historyView = document.getElementById("history-view");
const settingsView = document.getElementById("settings-view");
const exportBackupBtn = document.getElementById("export-backup-btn");
const importBackupInput = document.getElementById("import-backup-input");
const subsFileInput = document.getElementById("subs-file-input");

const videosView = document.getElementById("videos-view");
const videosGrid = document.getElementById("videos-grid");
const loadMoreVideosBtn = document.getElementById("load-more-videos");

const shortsView = document.getElementById("shorts-view");
const shortsGrid = document.getElementById("shorts-grid");
const loadMoreShortsBtn = document.getElementById("load-more-shorts");

const playlistsView = document.getElementById("playlists-view");
const playlistsGrid = document.getElementById("playlists-grid");
const playlistBar = document.getElementById("playlist-bar");
const backToPlaylistsBtn = document.getElementById("back-to-playlists");
const activePlaylistTitle = document.getElementById("active-playlist-title");

const channelHeader = document.getElementById("channel-header");
const channelAvatar = document.getElementById("channel-avatar");
const channelName = document.getElementById("channel-name");
const tabVideos = document.getElementById("tab-videos");
const tabShorts = document.getElementById("tab-shorts");
const tabPlaylists = document.getElementById("tab-playlists");

const playerModal = document.getElementById("player-modal");
const playerAvatar = document.getElementById("player-avatar");
const playerTitle = document.getElementById("player-title");
const nextVideoBtn = document.getElementById("next-video-btn");
const closePlayerBtn = document.getElementById("close-player");

let activeFolderFilter = "ALL"; // "ALL" | folderName
let activeChannel = null;

let lastSearchQuery = "";
let activeSearchVideos = [];
let nextSearchPageToken = "";
let isLoadingMoreSearch = false;

let activeVideos = [];
let nextVideosPageToken = "";
let isLoadingMoreVideos = false;

let activeShorts = [];
let nextShortsPageToken = "";
let isLoadingMoreShorts = false;

let currentQueue = [];
let currentIndex = -1;
let ytPlayer = null;
let ytApiReady = false;
let pendingVideo = null;
let progressTimer = null;

window.onYouTubeIframeAPIReady = () => {
  ytApiReady = true;
  if (pendingVideo) {
    mountOrLoadPlayer(pendingVideo.video, pendingVideo.startSeconds);
    pendingVideo = null;
  }
};

function setMainView(viewName) {
  [channelsView, searchView, historyView, settingsView, videosView, shortsView, playlistsView].forEach(
    (el) => el.classList.add("hidden")
  );
  [tabChannels, tabHistory, tabSettings].forEach((btn) => btn.classList.remove("active"));
  channelHeader.classList.add("hidden");
  backFromSearchBtn.classList.toggle("hidden", viewName !== "search");

  if (viewName === "channels") {
    channelsView.classList.remove("hidden");
    tabChannels.classList.add("active");
  } else if (viewName === "search") {
    searchView.classList.remove("hidden");
  } else if (viewName === "history") {
    historyView.classList.remove("hidden");
    tabHistory.classList.add("active");
  } else if (viewName === "settings") {
    settingsView.classList.remove("hidden");
    tabSettings.classList.add("active");
  } else if (viewName === "videos") {
    channelHeader.classList.remove("hidden");
    videosView.classList.remove("hidden");
  } else if (viewName === "shorts") {
    channelHeader.classList.remove("hidden");
    shortsView.classList.remove("hidden");
  } else if (viewName === "playlists") {
    channelHeader.classList.remove("hidden");
    playlistsView.classList.remove("hidden");
  }
}

function attachThumbFallback(img, videoId) {
  img.onload = () => {
    if (img.naturalWidth === 120 && img.naturalHeight === 90 && !img.src.includes("mqdefault.jpg")) {
      img.src = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
    }
  };
  img.onerror = () => {
    if (!img.src.includes("hqdefault.jpg")) {
      img.src = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    }
  };
}

function makeAvatarEl(ch, large = true) {
  if (ch.avatar) {
    const img = document.createElement("img");
    img.src = ch.avatar;
    img.alt = ch.title || "";
    img.className = large ? "channel-avatar-lg" : "avatar-sm";
    return img;
  }
  const span = document.createElement("span");
  span.className = `avatar-fallback ${large ? "avatar-fallback-lg" : "avatar-fallback-sm"}`;
  span.textContent = (ch.title || "?").trim().charAt(0).toUpperCase();
  return span;
}

function renderFolderPills() {
  const folders = api.getFolders();
  folderPills.innerHTML = "";

  const defs = [{ key: "ALL", label: "All" }, ...folders.map((f) => ({ key: f, label: f }))];

  defs.forEach(({ key, label }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `folder-pill ${activeFolderFilter === key ? "active" : ""}`;
    btn.textContent = label;
    btn.addEventListener("click", () => {
      activeFolderFilter = key;
      renderSavedChannels();
    });
    folderPills.appendChild(btn);
  });

  const canDelete = activeFolderFilter !== "ALL" && folders.includes(activeFolderFilter);
  deleteFolderBtn.classList.toggle("hidden", !canDelete);
}

function renderChannelTiles(container, channels, { mode = "all" } = {}) {
  container.innerHTML = "";

  channels.forEach((ch) => {
    const tile = document.createElement("div");
    tile.className = "channel-tile";
    tile.appendChild(makeAvatarEl(ch, true));

    const name = document.createElement("div");
    name.className = "channel-tile-name";
    name.textContent = ch.title || "Channel";
    tile.appendChild(name);

    tile.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      openChannel(ch);
    });

    const controls = document.createElement("div");
    controls.className = "tile-controls";

    if (mode === "all") {
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "remove-btn";
      rm.textContent = "Remove";
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        api.removeChannel(ch.id);
        renderSavedChannels();
      });
      controls.appendChild(rm);
    } else if (mode === "in-folder") {
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "remove-btn";
      rm.textContent = "Remove";
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        api.setChannelFolder(ch.id, "");
        renderSavedChannels();
      });
      controls.appendChild(rm);
    } else if (mode === "add-to-folder") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "add-pill";
      btn.textContent = "+ Add";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        api.setChannelFolder(ch.id, activeFolderFilter);
        renderSavedChannels();
      });
      controls.appendChild(btn);
    } else if (mode === "search") {
      const btn = document.createElement("button");
      btn.type = "button";
      const updateBtn = () => {
        const saved = api.isChannelSaved(ch.id);
        btn.className = `add-pill ${saved ? "added" : ""}`;
        btn.textContent = saved ? "Added" : "+ Add";
      };
      updateBtn();
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const folderToUse = activeFolderFilter !== "ALL" ? activeFolderFilter : "";
        api.addChannel(ch, folderToUse);
        updateBtn();
      });
      controls.appendChild(btn);
    }

    tile.appendChild(controls);
    container.appendChild(tile);
  });
}

function renderVideoCards(container, videos, { allowRemove = false, queue = null, startIndex = 0 } = {}) {
  container.innerHTML = "";
  const playQueue = queue || videos;

  videos.forEach((video, idx) => {
    const card = document.createElement("div");
    card.className = "card";

    const img = document.createElement("img");
    img.className = "thumb";
    img.loading = "lazy";
    img.src = video.thumb || `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
    attachThumbFallback(img, video.id);
    card.appendChild(img);

    const body = document.createElement("div");
    body.className = "card-body";

    const title = document.createElement("h4");
    title.className = "card-title";
    title.textContent = video.title || "";
    body.appendChild(title);

    if (video.channelTitle) {
      const meta = document.createElement("div");
      meta.className = "card-meta-row";
      const desc = document.createElement("p");
      desc.className = "card-desc";
      desc.textContent = video.channelTitle;
      meta.appendChild(desc);
      body.appendChild(meta);
    }

    card.appendChild(body);
    card.addEventListener("click", (e) => {
      if (e.target.closest(".remove-btn")) return;
      openPlayer(playQueue, startIndex + idx);
    });

    if (allowRemove) {
      const actions = document.createElement("div");
      actions.className = "card-actions";
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "remove-btn";
      rm.textContent = "Remove";
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        api.removeHistoryItem(video.id);
        renderHistory();
      });
      actions.appendChild(rm);
      card.appendChild(actions);
    }

    container.appendChild(card);
  });
}

function renderSavedChannels() {
  setMainView("channels");
  renderFolderPills();

  const all = api.getSavedChannels();
  if (activeFolderFilter === "ALL") {
    folderAddSection.classList.add("hidden");
    statusEl.textContent = all.length
      ? `${all.length} saved channels`
      : "No channels added yet. Search above or import from Settings.";
    renderChannelTiles(channelsGrid, all, { mode: "all" });
    return;
  }

  const inFolder = all.filter((ch) => ch.folder === activeFolderFilter);
  const notInFolder = all.filter((ch) => ch.folder !== activeFolderFilter);

  statusEl.textContent = `${inFolder.length} channels in ${activeFolderFilter}`;
  renderChannelTiles(channelsGrid, inFolder, { mode: "in-folder" });

  folderAddSection.classList.toggle("hidden", notInFolder.length === 0);
  renderChannelTiles(folderAvailableGrid, notInFolder, { mode: "add-to-folder" });
}

function renderHistory() {
  setMainView("history");
  const list = api.getHistory();
  statusEl.textContent = list.length ? "Watch history" : "No watch history yet.";
  renderVideoCards(historyView, list, { allowRemove: true });
}

function renderSettings() {
  setMainView("settings");
  statusEl.textContent = "";
}

async function openChannel(ch) {
  activeChannel = ch;
  activeVideos = [];
  nextVideosPageToken = "";
  loadMoreVideosBtn.classList.add("hidden");

  if (!ch.uploadsPlaylistId) {
    const full = await api.getChannelsByIds([ch.id]);
    if (full[0]) activeChannel = { ...full[0], folder: ch.folder || "" };
  }
  channelAvatar.src = activeChannel.avatar || "";
  channelName.textContent = activeChannel.title || "";
  tabVideos.classList.add("active");
  tabShorts.classList.remove("active");
  tabPlaylists.classList.remove("active");
  setMainView("videos");
  statusEl.textContent = `Loading videos for ${activeChannel.title}...`;

  const { items, nextPageToken } = await api.getPlaylistPage(activeChannel.uploadsPlaylistId, {
    maxResults: 24,
    channelMeta: activeChannel
  });
  activeVideos = items;
  nextVideosPageToken = nextPageToken || "";
  statusEl.textContent = "";
  renderVideoCards(videosGrid, activeVideos);
  loadMoreVideosBtn.classList.toggle("hidden", !nextVideosPageToken);
}

async function loadMoreChannelVideos() {
  if (!activeChannel || !nextVideosPageToken || isLoadingMoreVideos) return;
  isLoadingMoreVideos = true;
  loadMoreVideosBtn.textContent = "Loading...";

  try {
    const { items, nextPageToken } = await api.getPlaylistPage(activeChannel.uploadsPlaylistId, {
      maxResults: 24,
      pageToken: nextVideosPageToken,
      channelMeta: activeChannel
    });
    const startIdx = activeVideos.length;
    activeVideos = activeVideos.concat(items);
    nextVideosPageToken = nextPageToken || "";

    const temp = document.createElement("div");
    renderVideoCards(temp, items, { queue: activeVideos, startIndex: startIdx });
    while (temp.firstChild) {
      videosGrid.appendChild(temp.firstChild);
    }
  } finally {
    isLoadingMoreVideos = false;
    loadMoreVideosBtn.textContent = "Load more videos";
    loadMoreVideosBtn.classList.toggle("hidden", !nextVideosPageToken);
  }
}

async function openShorts() {
  if (!activeChannel) return;
  activeShorts = [];
  nextShortsPageToken = "";
  loadMoreShortsBtn.classList.add("hidden");

  tabVideos.classList.remove("active");
  tabShorts.classList.add("active");
  tabPlaylists.classList.remove("active");
  setMainView("shorts");

  const shortsPlaylistId = getShortsPlaylistId(activeChannel.id);
  if (!shortsPlaylistId) {
    shortsGrid.innerHTML = "";
    statusEl.textContent = "No Shorts found for this channel.";
    return;
  }

  statusEl.textContent = `Loading Shorts for ${activeChannel.title}...`;
  try {
    const { items, nextPageToken } = await api.getPlaylistPage(shortsPlaylistId, {
      maxResults: 24,
      channelMeta: activeChannel
    });
    activeShorts = items;
    nextShortsPageToken = nextPageToken || "";
    statusEl.textContent = items.length ? "" : "No Shorts found for this channel.";
    renderVideoCards(shortsGrid, activeShorts);
    loadMoreShortsBtn.classList.toggle("hidden", !nextShortsPageToken);
  } catch {
    shortsGrid.innerHTML = "";
    statusEl.textContent = "No Shorts found for this channel.";
  }
}

async function loadMoreChannelShorts() {
  if (!activeChannel || !nextShortsPageToken || isLoadingMoreShorts) return;
  const shortsPlaylistId = getShortsPlaylistId(activeChannel.id);
  if (!shortsPlaylistId) return;

  isLoadingMoreShorts = true;
  loadMoreShortsBtn.textContent = "Loading...";

  try {
    const { items, nextPageToken } = await api.getPlaylistPage(shortsPlaylistId, {
      maxResults: 24,
      pageToken: nextShortsPageToken,
      channelMeta: activeChannel
    });
    const startIdx = activeShorts.length;
    activeShorts = activeShorts.concat(items);
    nextShortsPageToken = nextPageToken || "";

    const temp = document.createElement("div");
    renderVideoCards(temp, items, { queue: activeShorts, startIndex: startIdx });
    while (temp.firstChild) {
      shortsGrid.appendChild(temp.firstChild);
    }
  } finally {
    isLoadingMoreShorts = false;
    loadMoreShortsBtn.textContent = "Load more shorts";
    loadMoreShortsBtn.classList.toggle("hidden", !nextShortsPageToken);
  }
}

async function openPlaylists() {
  if (!activeChannel) return;
  tabVideos.classList.remove("active");
  tabShorts.classList.remove("active");
  tabPlaylists.classList.add("active");
  playlistBar.classList.add("hidden");
  setMainView("playlists");
  statusEl.textContent = `Loading playlists for ${activeChannel.title}...`;
  const lists = await api.getChannelPlaylists(activeChannel.id);
  statusEl.textContent = lists.length ? "" : "No playlists found.";
  playlistsGrid.innerHTML = "";

  lists.forEach((pl) => {
    const card = document.createElement("div");
    card.className = "card";
    if (pl.thumb) {
      const img = document.createElement("img");
      img.className = "thumb";
      img.src = pl.thumb;
      card.appendChild(img);
    }
    const body = document.createElement("div");
    body.className = "card-body";
    const t = document.createElement("h4");
    t.className = "card-title";
    t.textContent = pl.title;
    body.appendChild(t);
    card.appendChild(body);
    card.addEventListener("click", async () => {
      activePlaylistTitle.textContent = pl.title;
      playlistBar.classList.remove("hidden");
      const { items } = await api.getPlaylistPage(pl.id, {
        maxResults: 24,
        channelMeta: activeChannel
      });
      renderVideoCards(playlistsGrid, items);
    });
    playlistsGrid.appendChild(card);
  });
}

function mountOrLoadPlayer(video, startSeconds) {
  if (ytPlayer && typeof ytPlayer.loadVideoById === "function") {
    ytPlayer.loadVideoById({ videoId: video.id, startSeconds });
    return;
  }
  ytPlayer = new window.YT.Player("yt-player", {
    videoId: video.id,
    playerVars: { autoplay: 1, playsinline: 1, start: startSeconds, rel: 0 },
    events: {
      onStateChange: (e) => {
        if (e.data === window.YT.PlayerState.ENDED && currentIndex + 1 < currentQueue.length) {
          openPlayer(currentQueue, currentIndex + 1);
        }
      }
    }
  });
}

function openPlayer(queue, idx) {
  currentQueue = queue;
  currentIndex = idx;
  const video = queue[idx];
  if (!video || !video.id) return;

  playerModal.classList.remove("hidden");
  playerModal.setAttribute("aria-hidden", "false");
  playerTitle.textContent = video.title || "";
  playerAvatar.src = video.channelAvatar || "";
  api.recordHistory(video, api.getTimestamp(video.id));

  const startSeconds = api.getTimestamp(video.id);
  if (ytApiReady || (window.YT && window.YT.Player)) {
    ytApiReady = true;
    mountOrLoadPlayer(video, startSeconds);
  } else {
    pendingVideo = { video, startSeconds };
  }

  clearInterval(progressTimer);
  progressTimer = setInterval(() => {
    if (ytPlayer && typeof ytPlayer.getCurrentTime === "function") {
      api.recordHistory(video, ytPlayer.getCurrentTime());
    }
  }, 5000);
}

function closePlayer() {
  clearInterval(progressTimer);
  if (ytPlayer && typeof ytPlayer.stopVideo === "function") {
    ytPlayer.stopVideo();
  }
  playerModal.classList.add("hidden");
  playerModal.setAttribute("aria-hidden", "true");
}

// Folder events
newFolderBtn.addEventListener("click", () => {
  const name = window.prompt("Folder name (e.g. Gaming, Metal Gear, Cars):");
  if (!name) return;
  api.createFolder(name);
  activeFolderFilter = name.trim();
  renderSavedChannels();
});

deleteFolderBtn.addEventListener("click", () => {
  if (activeFolderFilter === "ALL") return;
  const folderName = activeFolderFilter;
  if (!window.confirm(`Delete folder "${folderName}"?`)) return;
  api.deleteFolder(folderName);
  activeFolderFilter = "ALL";
  renderSavedChannels();
});

// Settings: Export backup
exportBackupBtn.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(api.exportBackup(), null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "channel-browser-backup.json";
  a.click();
  URL.revokeObjectURL(url);
  statusEl.textContent = "Backup exported.";
});

// Settings: Import backup
importBackupInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    api.importBackup(data);
    statusEl.textContent = "Backup imported successfully.";
  } catch {
    statusEl.textContent = "Invalid backup JSON file.";
  }
});

// Settings: Import YouTube subscriptions.csv directly into saved channels
subsFileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const lines = text.split(/\r?\n/).slice(1).filter(Boolean);
  const ids = lines
    .map((line) => line.split(",")[0].replace(/^"|"$/g, "").trim())
    .filter((id) => id.startsWith("UC"));

  if (!ids.length) {
    statusEl.textContent = "Could not find channel IDs in that CSV.";
    return;
  }

  statusEl.textContent = `Importing ${ids.length} channels...`;
  const channels = await api.getChannelsByIds(ids);
  channels.forEach((ch) => api.addChannel(ch));
  statusEl.textContent = `Imported ${channels.length} channels into your Channels tab.`;
});

// Search
searchForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = channelInput.value.trim();
  if (!q) return;

  if (q.startsWith("@")) {
    statusEl.textContent = `Finding channel ${q}...`;
    const ch = await api.searchChannel(q);
    if (!ch) {
      statusEl.textContent = "No channel found.";
      return;
    }
    await openChannel(ch);
    return;
  }

  lastSearchQuery = q;
  activeSearchVideos = [];
  nextSearchPageToken = "";
  loadMoreSearchBtn.classList.add("hidden");

  setMainView("search");
  statusEl.textContent = `Searching "${q}"...`;
  const { videos, channels, nextPageToken } = await api.searchAll(q, {
    maxVideos: 20,
    maxChannels: 6
  });

  activeSearchVideos = videos;
  nextSearchPageToken = nextPageToken || "";

  searchChannelsSection.classList.toggle("hidden", channels.length === 0);
  searchVideosSection.classList.toggle("hidden", videos.length === 0);
  renderChannelTiles(searchChannelsGrid, channels, { mode: "search" });
  renderVideoCards(searchVideosGrid, activeSearchVideos);
  loadMoreSearchBtn.classList.toggle("hidden", !nextSearchPageToken);

  statusEl.textContent =
    videos.length || channels.length
      ? `Results for "${q}"`
      : `No videos or channels found for "${q}".`;
});

async function loadMoreSearchVideos() {
  if (!lastSearchQuery || !nextSearchPageToken || isLoadingMoreSearch) return;
  isLoadingMoreSearch = true;
  loadMoreSearchBtn.textContent = "Loading...";

  try {
    const { videos, nextPageToken } = await api.searchAll(lastSearchQuery, {
      maxVideos: 20,
      pageToken: nextSearchPageToken
    });
    const startIdx = activeSearchVideos.length;
    activeSearchVideos = activeSearchVideos.concat(videos);
    nextSearchPageToken = nextPageToken || "";

    const temp = document.createElement("div");
    renderVideoCards(temp, videos, { queue: activeSearchVideos, startIndex: startIdx });
    while (temp.firstChild) {
      searchVideosGrid.appendChild(temp.firstChild);
    }
  } finally {
    isLoadingMoreSearch = false;
    loadMoreSearchBtn.textContent = "Load more videos";
    loadMoreSearchBtn.classList.toggle("hidden", !nextSearchPageToken);
  }
}

loadMoreSearchBtn.addEventListener("click", loadMoreSearchVideos);

backFromSearchBtn.addEventListener("click", () => {
  channelInput.value = "";
  renderSavedChannels();
});

loadMoreVideosBtn.addEventListener("click", loadMoreChannelVideos);
loadMoreShortsBtn.addEventListener("click", loadMoreChannelShorts);

window.addEventListener(
  "scroll",
  () => {
    const nearBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 400;
    if (!nearBottom) return;
    if (!videosView.classList.contains("hidden") && nextVideosPageToken) {
      loadMoreChannelVideos();
    } else if (!shortsView.classList.contains("hidden") && nextShortsPageToken) {
      loadMoreChannelShorts();
    } else if (!searchView.classList.contains("hidden") && nextSearchPageToken) {
      loadMoreSearchVideos();
    }
  },
  { passive: true }
);

tabChannels.addEventListener("click", renderSavedChannels);
tabHistory.addEventListener("click", renderHistory);
tabSettings.addEventListener("click", renderSettings);
tabVideos.addEventListener("click", () => activeChannel && openChannel(activeChannel));
tabShorts.addEventListener("click", openShorts);
tabPlaylists.addEventListener("click", openPlaylists);
backToPlaylistsBtn.addEventListener("click", openPlaylists);

nextVideoBtn.addEventListener("click", () => {
  if (currentIndex + 1 < currentQueue.length) {
    openPlayer(currentQueue, currentIndex + 1);
  }
});
closePlayerBtn.addEventListener("click", closePlayer);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

renderSavedChannels();