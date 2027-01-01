const DEFAULT_STORAGE_KEYS = {
  timestamps: "yt_channel_browser_timestamps_v1",
  history: "yt_channel_browser_history_v1",
  channels: "yt_channel_browser_channels_v1"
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
  if (videoId) {
    return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/maxresdefault.jpg`;
  }
  return fallbackUrl || "";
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
        // Fall back to search endpoint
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

    const channelRes = await this.request("channels", {
      part: "snippet,contentDetails",
      id: channelId
    });

    const ch = channelRes.items?.[0];
    if (!ch) return null;

    const thumbs = ch?.snippet?.thumbnails || {};
    const avatar = normalizeAvatarUrl(
      thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || "",
      240
    );

    return {
      id: ch.id,
      title: ch?.snippet?.title || clean,
      description: ch?.snippet?.description || "",
      avatar,
      uploadsPlaylistId: ch?.contentDetails?.relatedPlaylists?.uploads || ""
    };
  }

  async getChannelsByIds(ids = []) {
    const cleanIds = ids.filter(Boolean);
    if (!cleanIds.length) return [];
    const data = await this.request("channels", {
      part: "snippet,contentDetails",
      id: cleanIds.join(",")
    });
    return (data.items || []).map((ch) => {
      const thumbs = ch?.snippet?.thumbnails || {};
      return {
        id: ch.id,
        title: ch.snippet?.title || "",
        description: ch.snippet?.description || "",
        avatar: normalizeAvatarUrl(
          thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || "",
          240
        ),
        uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || ""
      };
    });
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
        item.snippet?.thumbnails?.maxres?.url ||
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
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
        pl.snippet?.thumbnails?.maxres?.url ||
        pl.snippet?.thumbnails?.high?.url ||
        pl.snippet?.thumbnails?.medium?.url ||
        ""
    }));
  }

  getSavedChannels() {
    return readJson(this.keys.channels, []);
  }

  isChannelSaved(channelId) {
    return this.getSavedChannels().some((c) => c.id === channelId);
  }

  toggleSavedChannel(channelRecord) {
    const list = this.getSavedChannels();
    const exists = list.some((c) => c.id === channelRecord.id);
    const next = exists
      ? list.filter((c) => c.id !== channelRecord.id)
      : [channelRecord, ...list].slice(0, 50);
    writeJson(this.keys.channels, next);
    return !exists;
  }

  updateSavedChannels(nextList) {
    writeJson(this.keys.channels, nextList.slice(0, 50));
  }

  getHistory() {
    return readJson(this.keys.history, []);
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
      thumb: video.thumb || getBestThumbUrl(video.id),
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