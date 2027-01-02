import { YouTubeChannelAPI } from "./ytApi.js";

const API_KEY = "AIzaSyClYaWwRSbmMQPaZrW4CcCLzeHRG3XnKeo";
const api = new YouTubeChannelAPI({ apiKey: API_KEY });

const searchForm = document.getElementById("search-form");
const channelInput = document.getElementById("channel-input");
const statusEl = document.getElementById("status");

const tabChannels = document.getElementById("tab-channels");
const tabSearch = document.getElementById("tab-search");
const tabSubs = document.getElementById("tab-subs");
const tabHistory = document.getElementById("tab-history");

const channelsView = document.getElementById("channels-view");
const folderPills = document.getElementById("folder-pills");
const newFolderBtn = document.getElementById("new-folder-btn");
const deleteFolderBtn = document.getElementById("delete-folder-btn");
const channelsGrid = document.getElementById("channels-grid");

const searchView = document.getElementById("search-view");
const searchChannelsSection = document.getElementById("search-channels-section");
const searchChannelsGrid = document.getElementById("search-channels-grid");
const searchVideosSection = document.getElementById("search-videos-section");
const searchVideosGrid = document.getElementById("search-videos-grid");

const subsView = document.getElementById("subs-view");
const subsFileInput = document.getElementById("subs-file-input");
const subsGrid = document.getElementById("subs-grid");

const historyView = document.getElementById("history-view");
const videosView = document.getElementById("videos-view");
const videosGrid = document.getElementById("videos-grid");
const playlistsView = document.getElementById("playlists-view");
const playlistsGrid = document.getElementById("playlists-grid");
const playlistBar = document.getElementById("playlist-bar");
const backToPlaylistsBtn = document.getElementById("back-to-playlists");
const activePlaylistTitle = document.getElementById("active-playlist-title");

const channelHeader = document.getElementById("channel-header");
const channelAvatar = document.getElementById("channel-avatar");
const channelName = document.getElementById("channel-name");
const saveChannelBtn = document.getElementById("save-channel-btn");
const tabVideos = document.getElementById("tab-videos");
const tabPlaylists = document.getElementById("tab-playlists");

const playerModal = document.getElementById("player-modal");
const playerAvatar = document.getElementById("player-avatar");
const playerTitle = document.getElementById("player-title");
const nextVideoBtn = document.getElementById("next-video-btn");
const closePlayerBtn = document.getElementById("close-player");

let activeFolderFilter = "ALL"; // "ALL" | "UNGROUPED" | folderName
let activeChannel = null;
let currentQueue = [];
let currentIndex = -1;
let ytPlayer = null;
let progressTimer = null;

function setMainView(viewName) {
  [channelsView, searchView, subsView, historyView, videosView, playlistsView].forEach((el) =>
    el.classList.add("hidden")
  );
  [tabChannels, tabSearch, tabSubs, tabHistory].forEach((btn) => btn.classList.remove("active"));
  channelHeader.classList.add("hidden");

  if (viewName === "channels") {
    channelsView.classList.remove("hidden");
    tabChannels.classList.add("active");
  } else if (viewName === "search") {
    searchView.classList.remove("hidden");
    tabSearch.classList.add("active");
  } else if (viewName === "subs") {
    subsView.classList.remove("hidden");
    tabSubs.classList.add("active");
  } else if (viewName === "history") {
    historyView.classList.remove("hidden");
    tabHistory.classList.add("active");
  } else if (viewName === "videos") {
    channelHeader.classList.remove("hidden");
    videosView.classList.remove("hidden");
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

  const defs = [
    { key: "ALL", label: "All" },
    { key: "UNGROUPED", label: "Ungrouped" },
    ...folders.map((f) => ({ key: f, label: f }))
  ];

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

  const canDelete =
    activeFolderFilter !== "ALL" &&
    activeFolderFilter !== "UNGROUPED" &&
    folders.includes(activeFolderFilter);
  deleteFolderBtn.classList.toggle("hidden", !canDelete);
}

function renderChannelTiles(container, channels, { mode = "external" } = {}) {
  container.innerHTML = "";
  const folders = api.getFolders();

  channels.forEach((ch) => {
    const tile = document.createElement("div");
    tile.className = "channel-tile";
    tile.appendChild(makeAvatarEl(ch, true));

    const name = document.createElement("div");
    name.className = "channel-tile-name";
    name.textContent = ch.title || "Channel";
    tile.appendChild(name);

    tile.addEventListener("click", (e) => {
      if (e.target.closest("button, select")) return;
      openChannel(ch);
    });

    const controls = document.createElement("div");
    controls.className = "tile-controls";

    if (mode === "saved") {
      const select = document.createElement("select");
      select.className = "folder-select";
      select.setAttribute("aria-label", `Folder for ${ch.title}`);

      const optNone = document.createElement("option");
      optNone.value = "";
      optNone.textContent = "No folder";
      select.appendChild(optNone);

      folders.forEach((f) => {
        const opt = document.createElement("option");
        opt.value = f;
        opt.textContent = f;
        select.appendChild(opt);
      });
      select.value = ch.folder || "";

      select.addEventListener("change", (e) => {
        e.stopPropagation();
        api.setChannelFolder(ch.id, select.value);
        renderSavedChannels();
      });
      controls.appendChild(select);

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
    } else {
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
        const folderToUse =
          activeFolderFilter !== "ALL" && activeFolderFilter !== "UNGROUPED"
            ? activeFolderFilter
            : "";
        api.toggleSavedChannel(ch, folderToUse);
        updateBtn();
      });
      controls.appendChild(btn);
    }

    tile.appendChild(controls);
    container.appendChild(tile);
  });
}

function renderVideoCards(container, videos, { allowRemove = false } = {}) {
  container.innerHTML = "";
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
      openPlayer(videos, idx);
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
  const filtered = all.filter((ch) => {
    if (activeFolderFilter === "ALL") return true;
    if (activeFolderFilter === "UNGROUPED") return !ch.folder;
    return ch.folder === activeFolderFilter;
  });

  if (!all.length) {
    statusEl.textContent = 'No channels added yet. Search above or import from Subs.';
  } else if (!filtered.length) {
    statusEl.textContent = `No channels in "${activeFolderFilter}".`;
  } else {
    statusEl.textContent =
      activeFolderFilter === "ALL"
        ? `${filtered.length} saved channels`
        : `${filtered.length} channels in ${activeFolderFilter}`;
  }

  renderChannelTiles(channelsGrid, filtered, { mode: "saved" });
}

function renderHistory() {
  setMainView("history");
  const list = api.getHistory();
  statusEl.textContent = list.length ? "Watch history" : "No watch history yet.";
  renderVideoCards(historyView, list, { allowRemove: true });
}

function renderSubs() {
  setMainView("subs");
  const list = api.getImportedSubs();
  statusEl.textContent = list.length
    ? `${list.length} subscribed channels loaded. Tap + Add to pin any channel to your Channels tab.`
    : "Import your YouTube subscriptions.csv from Google Takeout to browse all your subscribed channels.";
  renderChannelTiles(subsGrid, list, { mode: "external" });
}

async function openChannel(ch) {
  activeChannel = ch;
  if (!ch.uploadsPlaylistId) {
    const full = await api.getChannelsByIds([ch.id]);
    if (full[0]) activeChannel = { ...full[0], folder: ch.folder || "" };
  }
  channelAvatar.src = activeChannel.avatar || "";
  channelName.textContent = activeChannel.title || "";
  saveChannelBtn.textContent = api.isChannelSaved(activeChannel.id) ? "Remove" : "+ Add Channel";
  tabVideos.classList.add("active");
  tabPlaylists.classList.remove("active");
  setMainView("videos");
  statusEl.textContent = `Loading videos for ${activeChannel.title}...`;

  const { items } = await api.getPlaylistPage(activeChannel.uploadsPlaylistId, {
    maxResults: 24,
    channelMeta: activeChannel
  });
  statusEl.textContent = "";
  renderVideoCards(videosGrid, items);
}

async function openPlaylists() {
  if (!activeChannel) return;
  tabVideos.classList.remove("active");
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

function openPlayer(queue, idx) {
  currentQueue = queue;
  currentIndex = idx;
  const video = queue[idx];
  if (!video) return;

  playerModal.classList.remove("hidden");
  playerModal.setAttribute("aria-hidden", "false");
  playerTitle.textContent = video.title || "";
  playerAvatar.src = video.channelAvatar || "";
  api.recordHistory(video, api.getTimestamp(video.id));

  const startSeconds = api.getTimestamp(video.id);
  const loadVideo = () => {
    if (ytPlayer && typeof ytPlayer.loadVideoById === "function") {
      ytPlayer.loadVideoById({ videoId: video.id, startSeconds });
    } else if (window.YT && window.YT.Player) {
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
  };
  loadVideo();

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

newFolderBtn.addEventListener("click", () => {
  const name = window.prompt("Folder name (e.g. Gaming, Metal Gear, Cars):");
  if (!name) return;
  api.createFolder(name);
  activeFolderFilter = name.trim();
  renderSavedChannels();
});

deleteFolderBtn.addEventListener("click", () => {
  if (activeFolderFilter === "ALL" || activeFolderFilter === "UNGROUPED") return;
  const folderName = activeFolderFilter;
  if (!window.confirm(`Delete folder "${folderName}"? Channels inside will move to Ungrouped.`)) return;
  api.deleteFolder(folderName);
  activeFolderFilter = "ALL";
  renderSavedChannels();
});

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

  statusEl.textContent = `Loading ${ids.length} subscribed channels...`;
  const channels = await api.getChannelsByIds(ids);
  api.saveImportedSubs(channels);
  renderSubs();
});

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

  setMainView("search");
  statusEl.textContent = `Searching "${q}"...`;
  const { videos, channels } = await api.searchAll(q, { maxVideos: 20, maxChannels: 6 });

  searchChannelsSection.classList.toggle("hidden", channels.length === 0);
  searchVideosSection.classList.toggle("hidden", videos.length === 0);
  renderChannelTiles(searchChannelsGrid, channels, { mode: "external" });
  renderVideoCards(searchVideosGrid, videos);

  statusEl.textContent =
    videos.length || channels.length
      ? `Results for "${q}"`
      : `No videos or channels found for "${q}".`;
});

tabChannels.addEventListener("click", renderSavedChannels);
tabSearch.addEventListener("click", () => setMainView("search"));
tabSubs.addEventListener("click", renderSubs);
tabHistory.addEventListener("click", renderHistory);
tabVideos.addEventListener("click", () => activeChannel && openChannel(activeChannel));
tabPlaylists.addEventListener("click", openPlaylists);
backToPlaylistsBtn.addEventListener("click", openPlaylists);

saveChannelBtn.addEventListener("click", () => {
  if (!activeChannel) return;
  const saved = api.toggleSavedChannel(activeChannel);
  saveChannelBtn.textContent = saved ? "Remove" : "+ Add Channel";
});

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
