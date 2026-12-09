const L = require("./_lib");
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST gerekli" });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  if (process.env.SITE_PASSWORD && body.password !== process.env.SITE_PASSWORD)
    return res.status(401).json({ error: "Şifre gerekli veya yanlış" });
  const urls = [...new Set(L.extractUrls(body.text))].slice(0, 20);
  const name = String(body.name || "Anonim").trim().slice(0, 40) || "Anonim";
  const manual = urls.length === 1 ? L.normCreator(body.creator) : "";
  const results = [];
  for (const u of urls) results.push(await L.processUrl(u, name, manual));
  res.status(200).json({ results });
};
