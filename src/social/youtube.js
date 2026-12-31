// YouTube'a yükleme (YouTube Data API v3). Kullanıcının kendi Google Cloud projesindeki "Masaüstü uygulaması" kimliğiyle çalışır.
// Ücretsizdir: projede günde 100 yükleme hakkı vardır. Yarıda kesilen yükleme aynı oturumdan sürdürülür, video iki kez yüklenmez.
const fs = require('fs');
const crypto = require('crypto');

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth', TOKEN = 'https://oauth2.googleapis.com/token', API = 'https://www.googleapis.com/youtube/v3', UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos';
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly';
const EGITIM = '27'; // YouTube kategori numarası: Eğitim

const fail = (userMessage, extra = {}) => Object.assign(new Error(userMessage), { userMessage, ...extra });
const REASONS = {
  quotaExceeded: 'YouTube\'un günlük yükleme hakkı doldu. Yarın yeniden denenecek.',
  uploadLimitExceeded: 'Kanalınız bugün yükleyebileceği video sayısına ulaştı. Yarın yeniden denenecek.',
  youtubeSignupRequired: 'Bu Google hesabında YouTube kanalı yok. Önce youtube.com\'da bir kanal oluşturun.',
  accessNotConfigured: 'Google projenizde YouTube Data API açık değil. Kurulum sayfasındaki 2. adımı tamamlayın.',
  forbidden: 'YouTube bu yüklemeye izin vermedi. Hesabı yeniden bağlayın.',
};
async function reason(r) {
  const o = await r.json().catch(() => ({})), code = o.error?.errors?.[0]?.reason || (typeof o.error === 'string' ? o.error : ''), text = o.error?.message || o.error_description || '';
  return { code, text: String(text).replace(/<[^>]+>/g, '').slice(0, 200) };
}
async function check(r, what) {
  if (r.ok) return r;
  const { code, text } = await reason(r);
  if (code === 'invalid_grant' || r.status === 401) throw fail('YouTube bağlantısının süresi dolmuş. Hesabı yeniden bağlayın.', { baglanti: true });
  throw fail(REASONS[code] || `${what}: ${text || `HTTP ${r.status}`}`, { yarin: /quotaExceeded|uploadLimitExceeded/.test(code), gecici: r.status >= 500 || r.status === 429 });
}

function pkce() { const verifier = crypto.randomBytes(48).toString('base64url'); return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') }; }
const authUrl = ({ clientId, redirect, state, challenge }) => `${AUTH}?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256' })}`;

const token = async (f, body) => (await check(await f(TOKEN, { method: 'POST', body: new URLSearchParams(body), signal: AbortSignal.timeout(30_000) }), 'Google girişi tamamlanamadı')).json();
async function connect({ clientId, clientSecret, code, verifier, redirect }, { fetchImpl: f = fetch } = {}) {
  const t = await token(f, { client_id: clientId, client_secret: clientSecret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect });
  if (!t.refresh_token) throw fail('Google kalıcı izin vermedi. Yeniden deneyip bütün kutuları işaretleyin.');
  if (t.scope && !t.scope.includes('youtube.upload')) throw fail('Video yükleme izni verilmedi. Yeniden bağlanıp izin ekranındaki bütün kutuları işaretleyin.');
  const r = await check(await f(`${API}/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(30_000) }), 'Kanal okunamadı'), ch = (await r.json()).items?.[0];
  if (!ch) throw fail(REASONS.youtubeSignupRequired);
  return { clientId, clientSecret, refresh: t.refresh_token, ad: ch.snippet.title, kanal: ch.id };
}

const cleanText = (s, max) => String(s || '').replace(/[<>]/g, '').slice(0, max).trim(); // YouTube < ve > kabul etmez
// Açıklama sınırı 5000 bayttır; Türkçe harf iki bayt tutar
function cutBytes(s, max) { let t = s; while (Buffer.byteLength(t) > max) t = t.slice(0, -20); return t.trim(); }

// meta: { baslik, aciklama, etiketler, gizlilik, dil, yapay }
async function publish(acc, { file, meta }, { fetchImpl: f = fetch, onProgress = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const { access_token: at } = await token(f, { client_id: acc.clientId, client_secret: acc.clientSecret, refresh_token: acc.refresh, grant_type: 'refresh_token' });
  const blob = await fs.openAsBlob(file, { type: 'video/mp4' }), size = blob.size;
  const body = {
    snippet: { title: cleanText(meta.baslik, 100), description: cutBytes(cleanText(meta.aciklama, 5000), 4900), tags: meta.etiketler || [], categoryId: EGITIM, defaultLanguage: meta.dil, defaultAudioLanguage: meta.dil },
    status: { privacyStatus: meta.gizlilik || 'public', selfDeclaredMadeForKids: !!meta.cocuk, containsSyntheticMedia: !!meta.yapay },
  };
  const open = await check(await f(`${UPLOAD}?uploadType=resumable&part=snippet,status`, { method: 'POST', headers: { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) }), 'YouTube yüklemeyi başlatmadı');
  const url = open.headers.get('location'); if (!url) throw fail('YouTube yükleme adresi vermedi.', { gecici: true });
  let from = 0, r;
  for (let i = 0; ; i++) {
    onProgress(Math.round((from / size) * 100));
    try {
      r = await f(url, { method: 'PUT', headers: from ? { 'Content-Range': `bytes ${from}-${size - 1}/${size}` } : {}, body: from ? blob.slice(from) : blob, signal: AbortSignal.timeout(60 * 60_000) });
      if (r.ok || (r.status < 500 && r.status !== 308)) break;
    } catch { /* bağlantı koptu: aşağıda ne kadarının ulaştığı sorulur */ }
    if (i >= 6) throw fail('Yükleme birkaç kez kesildi. Kanalınıza bakın; video yoksa yeniden deneyin.', { belirsiz: true });
    await wait(Math.min(60_000, 2000 * 2 ** i));
    try {
      r = await f(url, { method: 'PUT', headers: { 'Content-Range': `bytes */${size}` }, signal: AbortSignal.timeout(60_000) });
      if (r.ok) break; // meğer tamamlanmış
      const m = /-(\d+)$/.exec(r.headers.get('range') || ''); if (r.status === 308) from = m ? Number(m[1]) + 1 : 0;
    } catch { /* internet hâlâ yok: yeniden dene */ }
  }
  const v = await (await check(r, 'YouTube videoyu almadı')).json(); onProgress(100);
  return { id: v.id, url: `https://youtu.be/${v.id}` };
}

module.exports = { authUrl, pkce, connect, publish };
