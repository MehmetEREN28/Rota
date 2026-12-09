const L = require("./_lib");
module.exports = async (req, res) => {
  try {
    if (process.env.SITE_PASSWORD && req.headers["x-password"] !== process.env.SITE_PASSWORD)
      return res.status(401).json({ error: "Şifre gerekli veya yanlış" });
    const flat = (await L.redis("HGETALL", "counts")) || [];
    const counts = Object.fromEntries(L.PLATFORMS.map((p) => [p, 0]));
    for (let i = 0; i < flat.length; i += 2) counts[flat[i]] = Number(flat[i + 1]);
    const p = String(req.query.platform || "");
    let rows = [];
    if (L.PLATFORMS.includes(p)) rows = ((await L.redis("LRANGE", `list:${p}`, 0, 99)) || []).map((x) => JSON.parse(x));
    res.status(200).json({ counts, rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
};
