// Thin fetch wrapper for the panel API. Errors carry a message, the HTTP status and Retry-After.
// A 401 calls the registered handler (back to the login screen).
// Server error messages: when the response has a `code` with a translation (apiError.<CODE>), the
// panel shows it in the selected UI language; otherwise the server's text is shown as-is (no
// automatic translation).
import { t, hasKey } from '../i18n';

export function serverMessage(data, fallbackKey) {
  if (data?.code && hasKey(`apiError.${data.code}`)) return t(`apiError.${data.code}`);
  return data?.error || t(fallbackKey);
}
let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

export class ApiError extends Error {
  constructor(message, { status = 0, retryAfter = null, detail = '' } = {}) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
    this.detail = detail;
  }
}

export async function api(url, { body, method } = {}) {
  const m = method || (body !== undefined ? 'POST' : 'GET');
  let res;
  try {
    res = await fetch(url, {
      method: m,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch (e) {
    throw new ApiError(t('apiError.network'), { detail: `${m} ${url}\n${e.message}` });
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && !url.endsWith('/login')) {
    onUnauthorized();
    throw new ApiError(t('apiError.sessionExpired'), { status: 401 });
  }
  if (!res.ok) {
    throw new ApiError(serverMessage(data, 'apiError.unexpected'), {
      status: res.status,
      retryAfter: Number(res.headers.get('Retry-After')) || null,
      detail: `HTTP ${res.status} · ${m} ${url}`,
    });
  }
  return data;
}

// Voice sample: returns an object URL for an <audio> element (caller revokes it).
export async function fetchAudioSample(body) {
  const res = await fetch('/api/audio/sample', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null);
  if (!res) throw new ApiError(t('apiError.networkShort'));
  if (!res.ok) {
    let data = {};
    try { data = await res.json(); } catch { /* not json */ }
    throw new ApiError(serverMessage(data, 'apiError.sampleFailed'), { status: res.status });
  }
  return URL.createObjectURL(await res.blob());
}

// Upload with progress (Style Studio). Resolves with the parsed JSON body.
export function uploadFile(url, file, headers, onProgress) {
  const xhr = new XMLHttpRequest();
  const promise = new Promise((resolve, reject) => {
    xhr.open('POST', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)); };
    xhr.onerror = () => reject(new ApiError(t('apiError.uploadDisconnected')));
    xhr.onabort = () => reject(Object.assign(new ApiError(t('apiError.uploadCancelled')), { aborted: true }));
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not json */ }
      if (xhr.status === 401) { onUnauthorized(); return reject(new ApiError(t('apiError.sessionExpiredShort'), { status: 401 })); }
      if (xhr.status < 200 || xhr.status >= 300) return reject(new ApiError(serverMessage(data, 'apiError.uploadFailed'), { status: xhr.status }));
      resolve(data);
    };
    xhr.send(file);
  });
  return { promise, abort: () => xhr.abort() };
}
