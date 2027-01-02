const DEFAULT_STORAGE_KEYS = {
  timestamps: "yt_channel_browser_timestamps_v1",
  history: "yt_channel_browser_history_v1",
  channels: "yt_channel_browser_channels_v1",
  folders: "yt_channel_browser_folders_v1"
};

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function normalizeAvatarUrl(url, sizePx = 240) {
  const raw = (url || "").trim();
  if (!raw) return "";
  const httpsUrl = raw.startsWith("http://") ? raw.replace("http://", "https://") : raw;
  if (/yt3\.(ggpht|googleusercontent)\.com/.test(httpsUrl)) {
    if (httpsUrl.includes("=")) {
      return httpsUrl.replace(/=[^/?#]+$/, `=s${sizePx}-c-k-c0x00ffffff-no-rj`);
    }
    return `${httpsUrl}=s${sizePx}-c-k-c0x00ffffff-no-rj`;
  }
  return httpsUrl;
}

export function getBestThumbUrl(videoId, fallbackUrl = "") {
  const clean = (fallbackUrl || "").trim();
  if (clean && !clean.includes("maxresdefault.jpg") && !clean.includes("sddefault.jpg")) {
    return clean;
  }
  if (videoId) {
    return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
  }
  return clean;
}

export function getShortsPlaylistId(channelId) {
  if (!channelId || !channelId.startsWith("UC")) return "";
  return `UUSH${channelId.slice(2)}`;
}

export class YouTubeChannelAPI {
  constructor({
    apiKey,
    storageKeys = DEFAULT_STORAGE_KEYS,
    baseUrl = "https://www.googleapis.com/youtube/v3"
  }) {
    if (!apiKey) throw new Error("YouTubeChannelAPI requires an apiKey");
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.keys = { ...DEFAULT_STORAGE_KEYS, ...storageKeys };
  }

  async request(endpoint, params = {}) {
    const url = new URL(`${this.baseUrl}/${endpoint}`);
    url.searchParams.set("key", this.apiKey);
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    });
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`YouTube API error: ${res.status}`);
    }
    return res.json();
  }

  async searchAll(query, { maxVideos = 20, maxChannels = 6, pageToken = "" } = {}) {
    const clean = (query || "").trim();
    if (!clean) return { videos: [], channels: [], nextPageToken: "" };

    const requests = [
      this.request("search", {
        part: "snippet",
        type: "video",
        maxResults: maxVideos,
        q: clean,
        pageToken
      })
    ];

    if (!pageToken) {
      requests.push(
        this.request("search", {
          part: "snippet",
          type: "channel",
          maxResults: maxChannels,
          q: clean
        })
      );
    }

    const [videoData, channelData] = await Promise.all(requests);

    const videos = (videoData.items || [])
      .filter((item) => item.id?.videoId)
      .map((item) => {
        const videoId = item.id.videoId;
        const fallback =
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          "";
        return {
          id: videoId,
          title: item.snippet?.title || "",
          description: item.snippet?.description || "",
          channelId: item.snippet?.channelId || "",
          channelTitle: item.snippet?.channelTitle || "",
          channelAvatar: "",
          thumb: getBestThumbUrl(videoId, fallback)
        };
      });

    let channels = [];
    if (channelData) {
      const channelIds = (channelData.items || [])
        .map((item) => item.id?.channelId || item.snippet?.channelId)
        .filter(Boolean);
      channels = channelIds.length ? await this.getChannelsByIds(channelIds) : [];
    }

    return {
      videos,
      channels,
      nextPageToken: videoData.nextPageToken || ""
    };
  }

  async searchChannel(query) {
    const clean = (query || "").trim();
    if (!clean) return null;

    let channelId = null;
    const handle = clean.startsWith("@") ? clean.slice(1) : clean;
    if (!handle.includes(" ")) {
      try {
        const handleRes = await this.request("channels", {
          part: "id",
          forHandle: handle
        });
        channelId = handleRes.items?.[0]?.id || null;
      } catch {
        // Fall back to search
      }
    }

    if (!channelId) {
      const searchRes = await this.request("search", {
        part: "snippet",
        type: "channel",
        maxResults: 5,
        q: clean
      });
      const items = searchRes.items || [];
      const exact = items.find(
        (i) => (i.snippet?.title || "").toLowerCase() === clean.toLowerCase()
      );
      const picked = exact || items[0];
      channelId = picked?.id?.channelId || picked?.snippet?.channelId || null;
    }

    if (!channelId) return null;
    const list = await this.getChannelsByIds([channelId]);
    return list[0] || null;
  }

  async getChannelsByIds(ids = []) {
    const cleanIds = ids.filter(Boolean);
    if (!cleanIds.length) return [];
    const chunks = [];
    for (let i = 0; i < cleanIds.length; i += 50) {
      chunks.push(cleanIds.slice(i, i + 50));
    }
    const results = [];
    for (const chunk of chunks) {
      const data = await this.request("channels", {
        part: "snippet,contentDetails",
        id: chunk.join(",")
      });
      (data.items || []).forEach((ch) => {
        const thumbs = ch?.snippet?.thumbnails || {};
        results.push({
          id: ch.id,
          title: ch.snippet?.title || "",
          description: ch.snippet?.description || "",
          avatar: normalizeAvatarUrl(
            thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || "",
            240
          ),
          uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || ""
        });
      });
    }
    return results;
  }

  async getPlaylistPage(playlistId, { pageToken = "", maxResults = 24, channelMeta = {} } = {}) {
    const data = await this.request("playlistItems", {
      part: "snippet,contentDetails",
      playlistId,
      maxResults,
      pageToken
    });

    const items = (data.items || []).map((item) => {
      const videoId = item.contentDetails?.videoId;
      const fallback =
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        "";
      return {
        id: videoId,
        title: item.snippet?.title || "",
        description: item.snippet?.description || "",
        channelId: channelMeta.id || "",
        channelTitle: channelMeta.title || "",
        channelAvatar: normalizeAvatarUrl(channelMeta.avatar || "", 88),
        thumb: getBestThumbUrl(videoId, fallback)
      };
    });

    return {
      items,
      nextPageToken: data.nextPageToken || ""
    };
  }

  async getChannelPlaylists(channelId, maxResults = 30) {
    const data = await this.request("playlists", {
      part: "snippet",
      channelId,
      maxResults
    });
    return (data.items || []).map((pl) => ({
      id: pl.id,
      title: pl.snippet?.title || "",
      description: pl.snippet?.description || "",
      thumb:
        pl.snippet?.thumbnails?.high?.url ||
        pl.snippet?.thumbnails?.medium?.url ||
        pl.snippet?.thumbnails?.default?.url ||
        ""
    }));
  }

  // Folders
  getFolders() {
    return readJson(this.keys.folders, []);
  }

  createFolder(name) {
    const clean = (name || "").trim();
    if (!clean) return this.getFolders();
    const folders = this.getFolders();
    if (!folders.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      folders.push(clean);
      writeJson(this.keys.folders, folders);
    }
    return folders;
  }

  deleteFolder(name) {
    const folders = this.getFolders().filter((f) => f !== name);
    writeJson(this.keys.folders, folders);
    const channels = this.getSavedChannels().map((c) =>
      c.folder === name ? { ...c, folder: "" } : c
    );
    writeJson(this.keys.channels, channels);
  }

  setChannelFolder(channelId, folderName) {
    const next = this.getSavedChannels().map((c) =>
      c.id === channelId ? { ...c, folder: folderName || "" } : c
    );
    writeJson(this.keys.channels, next);
  }

  // Saved channels
  getSavedChannels() {
    return readJson(this.keys.channels, []);
  }

  isChannelSaved(channelId) {
    return this.getSavedChannels().some((c) => c.id === channelId);
  }

  addChannel(channelRecord, folder = "") {
    const list = this.getSavedChannels();
    if (list.some((c) => c.id === channelRecord.id)) return true;
    const next = [{ ...channelRecord, folder: channelRecord.folder || folder || "" }, ...list].slice(
      0,
      500
    );
    writeJson(this.keys.channels, next);
    return true;
  }

  removeChannel(channelId) {
    const next = this.getSavedChannels().filter((c) => c.id !== channelId);
    writeJson(this.keys.channels, next);
    return false;
  }

  // Backup Export / Import
  exportBackup() {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      channels: this.getSavedChannels(),
      folders: this.getFolders(),
      history: this.getHistory(),
      timestamps: readJson(this.keys.timestamps, {})
    };
  }

  importBackup(data) {
    if (Array.isArray(data.folders)) writeJson(this.keys.folders, data.folders);
    if (Array.isArray(data.channels)) writeJson(this.keys.channels, data.channels);
    if (Array.isArray(data.history)) writeJson(this.keys.history, data.history);
    if (data.timestamps && typeof data.timestamps === "object") {
      writeJson(this.keys.timestamps, data.timestamps);
    }
  }

  // Watch history
  getHistory() {
    const list = readJson(this.keys.history, []);
    return list.map((item) => ({
      ...item,
      thumb: getBestThumbUrl(item.id, item.thumb)
    }));
  }

  getTimestamp(videoId) {
    const times = readJson(this.keys.timestamps, {});
    return times[videoId] || 0;
  }

  recordHistory(video, seconds = 0) {
    const times = readJson(this.keys.timestamps, {});
    times[video.id] = Math.max(times[video.id] || 0, Math.floor(seconds));
    writeJson(this.keys.timestamps, times);

    const history = this.getHistory();
    const existing = history.find((h) => h.id === video.id);
    const entry = {
      id: video.id,
      title: video.title,
      description: video.description || "",
      thumb: getBestThumbUrl(video.id, video.thumb),
      channelId: video.channelId || "",
      channelTitle: video.channelTitle || "",
      channelAvatar: normalizeAvatarUrl(video.channelAvatar || "", 88),
      watchedAt: Date.now(),
      seconds: Math.floor(seconds || existing?.seconds || 0)
    };
    writeJson(this.keys.history, [entry, ...history.filter((h) => h.id !== video.id)].slice(0, 200));
  }

  removeHistoryItem(videoId) {
    const history = this.getHistory().filter((h) => h.id !== videoId);
    writeJson(this.keys.history, history);

    const times = readJson(this.keys.timestamps, {});
    if (Object.prototype.hasOwnProperty.call(times, videoId)) {
      delete times[videoId];
      writeJson(this.keys.timestamps, times);
    }
  }
}