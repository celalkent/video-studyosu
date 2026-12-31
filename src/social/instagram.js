// Instagram'a Reels gönderme (Meta Graph API, Facebook Login yolu: dosya bu bilgisayardan doğrudan gönderilebilir, siteye koymak gerekmez).
// Kullanıcının kendi Meta uygulaması ve profesyonel Instagram hesabıyla çalışır; kendi hesabına yayın için uygulama incelemesi gerekmez.
const fs = require('fs');

const V = 'v27.0', API = `https://graph.facebook.com/${V}`;
const fail = (userMessage, extra = {}) => Object.assign(new Error(userMessage), { userMessage, ...extra });

async function call(f, url, opt = {}, what = 'Instagram isteği') {
  const r = await f(url, { signal: AbortSignal.timeout(60_000), ...opt }), o = await r.json().catch(() => ({}));
  if (r.ok && !o.error) return o;
  const e = o.error || {};
  if (e.code === 190) throw fail('Instagram bağlantısı geçersiz ya da süresi dolmuş. Hesabı yeniden bağlayın.', { baglanti: true });
  if (e.code === 10 || e.code === 200) throw fail('Instagram izni eksik. Anahtarı alırken kurulum sayfasındaki bütün izinleri seçin.', { baglanti: true });
  if (e.code === 9 || e.code === 4) throw fail('Instagram\'ın günlük paylaşım hakkı doldu. Yarın yeniden denenecek.', { yarin: true });
  throw fail(`${what}: ${String(e.error_user_msg || e.message || `HTTP ${r.status}`).slice(0, 200)}`, { gecici: r.status >= 500 || !!e.is_transient });
}

// Graph API Explorer'dan alınan kısa ömürlü anahtar uzun ömürlüye çevrilir; ondan çıkan sayfa anahtarının süresi dolmaz
async function connect({ appId, appSecret, token }, { fetchImpl: f = fetch } = {}) {
  const long = await call(f, `${API}/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: token })}`, {}, 'Anahtar kabul edilmedi');
  const pages = (await call(f, `${API}/me/accounts?${new URLSearchParams({ fields: 'name,access_token,instagram_business_account{id,username}', limit: '100' })}`, { headers: { Authorization: `Bearer ${long.access_token}` } }, 'Sayfalar okunamadı')).data || [];
  const list = pages.filter((p) => p.instagram_business_account && p.access_token).map((p) => ({ id: p.instagram_business_account.id, ad: p.instagram_business_account.username, token: p.access_token }));
  if (!list.length) throw fail(pages.length ? 'Facebook sayfanıza bağlı bir Instagram profesyonel hesabı bulunamadı.' : 'Bu anahtarla hiçbir Facebook sayfası görünmüyor. Anahtarı alırken sayfanızı seçtiğinizden emin olun.');
  return list;
}

async function publish(acc, { file, meta }, { fetchImpl: f = fetch, onProgress = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const auth = { Authorization: `Bearer ${acc.token}` }, json = { ...auth, 'Content-Type': 'application/json' };
  const blob = await fs.openAsBlob(file, { type: 'video/mp4' });
  const c = await call(f, `${API}/${acc.id}/media`, { method: 'POST', headers: json, body: JSON.stringify({ media_type: 'REELS', upload_type: 'resumable', caption: String(meta.aciklama || '').slice(0, 2200), share_to_feed: true, ...(meta.yapay ? { is_ai_generated: true } : {}) }) }, 'Instagram gönderiyi başlatmadı');
  onProgress(10);
  const up = await f(`https://rupload.facebook.com/ig-api-upload/${V}/${c.id}`, { method: 'POST', headers: { Authorization: `OAuth ${acc.token}`, offset: '0', file_size: String(blob.size) }, body: blob, signal: AbortSignal.timeout(30 * 60_000) }), o = await up.json().catch(() => ({}));
  if (!up.ok || !o.success) throw fail(`Video Instagram'a gönderilemedi: ${String(o.debug_info?.message || `HTTP ${up.status}`).slice(0, 200)}`, { gecici: o.debug_info?.retriable !== false });
  onProgress(60);
  for (let i = 0; ; i++) {
    const s = await call(f, `${API}/${c.id}?fields=status_code,status`, { headers: auth }, 'Durum okunamadı');
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw fail(`Instagram videoyu işleyemedi: ${String(s.status || s.status_code).slice(0, 200)}`);
    if (i >= 60) throw fail('Instagram videoyu 10 dakikada işlemedi.', { gecici: true });
    await wait(10_000);
  }
  onProgress(90);
  let m;
  // Buradan sonra gönderi yayına çıkmış olabilir: kendiliğinden yeniden denenmez
  try { m = await call(f, `${API}/${acc.id}/media_publish`, { method: 'POST', headers: json, body: JSON.stringify({ creation_id: c.id }) }, 'Instagram yayınlamadı'); } catch (e) { throw e.yarin || e.baglanti ? e : fail(`${e.userMessage || 'Bağlantı koptu.'} Hesabınıza bakın; gönderi yoksa yeniden deneyin.`, { belirsiz: true }); }
  const link = await call(f, `${API}/${m.id}?fields=permalink`, { headers: auth }).catch(() => ({})); onProgress(100);
  return { id: m.id, url: link.permalink || `https://www.instagram.com/${acc.ad}/` };
}

module.exports = { connect, publish };
