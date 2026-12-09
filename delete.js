const L = require("./_lib");
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST gerekli" });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  if (!process.env.ADMIN_KEY || body.adminKey !== process.env.ADMIN_KEY)
    return res.status(401).json({ error: "Yönetici anahtarı yanlış" });
  try { res.status(200).json({ deleted: await L.removeUrl(String(body.url || "")) }); }
  catch (e) { res.status(500).json({ error: e.message }); }
};
