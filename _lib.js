const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const PLATFORMS = ["tiktok", "youtube", "instagram"];

const extractUrls = (t) => (String(t || "").match(/https?:\/\/[^\s<>"']+/gi) || []).map((u) => u.replace(/[.,);!?]+$/, ""));
const normCreator = (c) => String(c || "").trim().replace(/^@/, "").toLowerCase().slice(0, 64);

function hostOf(u) {
  let h = u.hostname.toLowerCase();
  for (const p of ["www.", "m.", "mobile."]) if (h.startsWith(p)) h = h.slice(p.length);
  return h;
}

function needsResolve(url) {
  try {
    const u = new URL(url), h = hostOf(u);
    if (h === "vm.tiktok.com" || h === "vt.tiktok.com") return true;
    if (h.endsWith("tiktok.com") && u.pathname.startsWith("/t/")) return true;
    if (h.endsWith("instagram.com") && u.pathname.startsWith("/share/")) return true;
  } catch (e) {}
  return false;
}

async function resolveIfShort(url) {
  if (!needsResolve(url)) return url; // sadece sabit kısa link alan adları çözülür
  const r = await fetch(url, { redirect: "follow", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
  const final = r.url;
  try { await r.body?.cancel(); } catch (e) {}
  if (needsResolve(final)) throw new Error("Kısa link çözülemedi");
  return final;
}

function parse(url) {
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  const host = hostOf(u);
  const parts = u.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host.endsWith("youtube.com")) {
    let vid = null;
    if (host === "youtu.be" && parts.length) vid = parts[0];
    else if (parts[0] === "watch") vid = u.searchParams.get("v");
    else if (parts.length >= 2 && ["shorts", "live", "embed", "v"].includes(parts[0])) vid = parts[1];
    if (vid && /^[\w-]{11}$/.test(vid)) return { platform: "youtube", video_id: vid, creator: null, url: `https://www.youtube.com/watch?v=${vid}` };
    return null;
  }
  if (host.endsWith("tiktok.com")) {
    if (parts.length >= 3 && parts[0].startsWith("@") && ["video", "photo"].includes(parts[1]) && /^\d+$/.test(parts[2])) {
      const user = parts[0].slice(1).toLowerCase();
      return { platform: "tiktok", video_id: parts[2], creator: user, url: `https://www.tiktok.com/@${user}/video/${parts[2]}` };
    }
    return null;
  }
  if (host.endsWith("instagram.com")) {
    for (let i = 0; i < parts.length; i++) {
      if (["reel", "reels", "p", "tv"].includes(parts[i]) && i + 1 < parts.length) {
        const vid = parts[i + 1];
        const creator = i === 1 ? parts[0].toLowerCase() : null;
        const kind = parts[i] === "reels" ? "reel" : parts[i];
        return { platform: "instagram", video_id: vid, creator, url: `https://www.instagram.com/${kind}/${vid}/` };
      }
    }
  }
  return null;
}

async function fetchCreator(info) {
  try {
    if (info.platform === "youtube") {
      const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(info.url)}&format=json`,
        { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        const d = await r.json();
        const last = String(d.author_url || "").replace(/\/+$/, "").split("/").pop();
        if (last) return normCreator(decodeURIComponent(last));
      }
    }
  } catch (e) {}
  return null; // Instagram reel: sunucudan güvenilir şekilde bulunamaz
}

async function redis(...cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Veritabanı bağlı değil (Upstash/KV env değişkenleri eksik)");
  const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

async function processUrl(input, name, manualCreator) {
  try {
    const url = await resolveIfShort(input);
    const info = parse(url);
    if (!info) return { status: "unsupported", input };
    if (!info.creator) info.creator = manualCreator || (await fetchCreator(info));

    const rec = { platform: info.platform, video_id: info.video_id, creator: info.creator, url: info.url, user: name, at: new Date().toISOString() };
    const json = JSON.stringify(rec);
    const out = (status, ex) => ({ status, platform: info.platform, creator: info.creator, url: info.url,
      same_video: ex ? ex.video_id === info.video_id : false,
      existing: ex ? { url: ex.url, user: ex.user, at: ex.at } : null });

    const ck = info.creator ? `${info.platform}:${info.creator}` : null;
    if (ck && (await redis("HSETNX", "creators", ck, json)) === 0) {
      return out("same_creator", JSON.parse(await redis("HGET", "creators", ck)));
    }
    const vk = `${info.platform}:${info.video_id}`;
    if ((await redis("HSETNX", "videos", vk, json)) === 0) {
      if (ck) await redis("HDEL", "creators", ck); // az önce yazdığımız üretici kaydını geri al
      return out("same_video", JSON.parse(await redis("HGET", "videos", vk)));
    }
    await redis("LPUSH", `list:${info.platform}`, json);
    await redis("HINCRBY", "counts", info.platform, 1);
    return out("new", null);
  } catch (e) {
    return { status: "error", input, error: e.message };
  }
}

async function removeUrl(input) {
  const info = parse(await resolveIfShort(input));
  if (!info) return false;
  const vk = `${info.platform}:${info.video_id}`;
  const recJson = await redis("HGET", "videos", vk);
  if (!recJson) return false;
  const rec = JSON.parse(recJson);
  await redis("HDEL", "videos", vk);
  if (rec.creator) {
    const ck = `${info.platform}:${rec.creator}`;
    const cur = await redis("HGET", "creators", ck);
    if (cur && JSON.parse(cur).video_id === rec.video_id) await redis("HDEL", "creators", ck);
  }
  await redis("LREM", `list:${info.platform}`, 1, recJson);
  await redis("HINCRBY", "counts", info.platform, -1);
  return true;
}

module.exports = { PLATFORMS, extractUrls, normCreator, parse, processUrl, removeUrl, redis };
