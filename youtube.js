const youtubeHosts = new Set(["www.youtube.com", "youtube.com", "m.youtube.com", "music.youtube.com"]);
const embedHosts = new Set(["www.youtube-nocookie.com", "youtube-nocookie.com"]);
const videoId = /^[A-Za-z0-9_-]{11}$/;
const privateParameters = new Set([
  "access_token", "refresh_token", "id_token", "token", "authorization", "authuser",
  "api_key", "key", "client_secret", "password", "code", "signature", "sig",
]);

function startSeconds(value) {
  if (value === null) return 0;
  if (!value) return null;
  let seconds;
  if (/^\d+$/.test(value)) {
    seconds = Number(value);
  } else {
    const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(value);
    if (!parts) return null;
    const [, hours = 0, minutes = 0, rest = 0] = parts;
    seconds = Number(hours) * 3600 + Number(minutes) * 60 + Number(rest);
  }
  return Number.isSafeInteger(seconds) ? seconds : null;
}

export function parseYouTubeUrl(input) {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (!text || /[\s\\]/.test(text)) return null;
  const withScheme = /^https?:\/\//i.test(text);
  if (!withScheme && !/^[a-z0-9.-]+\//i.test(text)) return null;
  let link;
  try {
    // Pasted links may omit their scheme. Only the recognized hosts below qualify.
    link = new URL(withScheme ? text : "https://" + text);
  } catch {
    return null;
  }
  if (link.username || link.password || link.port) return null;
  const hashParams = new URLSearchParams(link.hash.slice(1));
  for (const key of [...link.searchParams.keys(), ...hashParams.keys()]) {
    if (privateParameters.has(key.toLowerCase())) return null;
  }

  const path = link.pathname.replace(/\/$/, "");
  let id;
  if (link.hostname === "youtu.be") {
    id = path.slice(1);
  } else if (youtubeHosts.has(link.hostname)) {
    if (path === "/watch") {
      if (link.searchParams.getAll("v").length !== 1) return null;
      id = link.searchParams.get("v");
    } else {
      id = path.match(/^\/(?:shorts|live|embed)\/([^/]+)$/)?.[1];
    }
  } else if (embedHosts.has(link.hostname)) {
    id = path.match(/^\/embed\/([^/]+)$/)?.[1];
  }
  if (!id || !videoId.test(id)) return null;
  const start = startSeconds(link.searchParams.get("t") ?? link.searchParams.get("start") ?? hashParams.get("t"));
  if (start === null) return null;
  const url = "https://www.youtube.com/watch?v=" + id + (start ? "&t=" + start + "s" : "");
  return { id, start, url };
}
