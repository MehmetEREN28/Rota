# Video Link Kontrol (Vercel, ücretsiz)

Linki olan herkes kullanır. TikTok/YouTube/Instagram linki yapıştırılır; aynı içerik üreticinin
daha önce kayıtlı videosu varsa uyarır ve kaydetmez.

## Kurulum (Vercel)
1. Bu klasörü GitHub'a yükle (veya klasörde `npx vercel` çalıştır).
2. vercel.com > Add New > Project > repoyu seç > Deploy.
3. Projede **Storage** sekmesi > **Upstash for Redis** (ücretsiz plan) oluştur ve projeye bağla.
   Settings > Environment Variables'ta `KV_REST_API_URL` ve `KV_REST_API_TOKEN`
   (veya `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) görünmeli.
4. Deployments > son deploy > **Redeploy** (değişkenlerin geçerli olması için).
5. Verilen `https://....vercel.app` linkini paylaş.

## İsteğe bağlı ayarlar (Environment Variables)
- `SITE_PASSWORD`: koyarsan siteyi kullanmak için şifre gerekir.
- `ADMIN_KEY`: kaydı silmek için (POST /api/delete {url, adminKey}).
