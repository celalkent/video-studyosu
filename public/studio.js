// Stil Stüdyosu arayüzü: video yükle / link ekle / elle oluştur, analiz aşamaları, profil düzenleyici ve kütüphane.
// Ortak yardımcılar app.js'ten (window.App), metinler strings.js'ten (STR.studio) gelir.
(() => {
  const T = window.STR;
  const S = T.studio;
  const A = () => window.App;
  const MAX_MB = 200;
  const MAX_SEC = 180;
  const EXT = ['mp4', 'mov', 'webm'];

  let root = null;
  let tab = 'upload';
  let draft = null;       // { profile, kind: 'draft'|'link'|'manual'|'edit', dirty }
  let job = null;         // { xhr?, jobId?, cancelled }
  let file = null;
  let profiles = [];

  const el = (...a) => A().el(...a);
  const btn = (...a) => A().btn(...a);

  function field(labelText, control, help) {
    const w = el('div', 'field');
    const id = `f-${Math.random().toString(36).slice(2, 9)}`;
    const l = el('label', null, labelText);
    l.htmlFor = id;
    control.id = id;
    w.append(l, control);
    if (help) {
      const h = el('p', 'seg-help', help);
      h.id = `${id}-h`;
      control.setAttribute('aria-describedby', h.id);
      w.appendChild(h);
    }
    return w;
  }
  function input(value = '', ph = '', max = 160) {
    const i = el('input', 'input');
    i.value = value;
    i.placeholder = ph;
    i.maxLength = max;
    return i;
  }
  function checkbox(labelText, checked = false) {
    const wrap = el('label', 'check');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = checked;
    wrap.append(cb, el('span', null, labelText));
    return { wrap, cb };
  }
  function warnStrip(list) {
    const box = el('div', 'studio-warn');
    for (const w of list) {
      const item = el('div', 'banner banner--warn');
      item.setAttribute('role', 'status');
      item.append(Icon('alert'), el('p', null, w));
      box.appendChild(item);
    }
    return box;
  }
  function errorBox(err, retry) {
    const card = el('div', 'error-card');
    card.setAttribute('role', 'alert');
    const head = el('div', 'error-head');
    const txt = el('div');
    txt.append(el('strong', null, T.errorTitle), el('p', null, err.message || T.genericError));
    head.append(Icon('alertCircle'), txt);
    card.appendChild(head);
    if (retry) {
      const r = btn('btn btn--primary', T.retry, 'refresh');
      r.addEventListener('click', retry);
      const a = el('div', 'actions');
      a.appendChild(r);
      card.appendChild(a);
    }
    if (err.detail) {
      const d = el('details', 'disclosure');
      const s = el('summary');
      s.append(Icon('chevronRight'), document.createTextNode(T.details));
      d.append(s, el('pre', null, err.detail));
      card.appendChild(d);
    }
    return card;
  }
  function swatches(palette, label) {
    const ul = el('ul', 'swatches');
    ul.setAttribute('aria-label', label || S.paletteTitle);
    for (const c of palette || []) {
      const li = el('li', 'swatch');
      li.style.setProperty('--sw', c);
      li.title = c;
      li.appendChild(el('span', 'sr-only', c));
      ul.appendChild(li);
    }
    return ul;
  }

  // --- Ana görünüm --------------------------------------------------------------
  function open(container) {
    root = container;
    render();
  }
  function render() {
    if (!root) return;
    root.textContent = '';
    const wrap = el('div', 'studio-inner');
    root.appendChild(wrap);
    if (draft) { wrap.appendChild(editor()); return; }
    const head = el('section', 'studio-head');
    head.append(el('h2', 't-title', S.title), el('p', 't-muted', S.intro));
    wrap.appendChild(head);

    const tabs = el('div', 'tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', S.tabsLabel);
    const panel = el('section', 'panel studio-panel');
    panel.setAttribute('role', 'tabpanel');
    panel.id = 'studioPanel';
    const ids = Object.keys(S.tabs);
    const tabBtns = ids.map((id) => {
      const b = btn('tab', S.tabs[id], { upload: 'upload', link: 'link', manual: 'pencil' }[id]);
      b.setAttribute('role', 'tab');
      b.id = `tab-${id}`;
      b.setAttribute('aria-controls', 'studioPanel');
      b.setAttribute('aria-selected', String(id === tab));
      b.tabIndex = id === tab ? 0 : -1;
      b.addEventListener('click', () => { tab = id; render(); document.getElementById(`tab-${id}`).focus(); });
      return b;
    });
    tabs.addEventListener('keydown', (ev) => {
      const i = ids.indexOf(tab);
      const j = ev.key === 'ArrowRight' ? (i + 1) % ids.length : ev.key === 'ArrowLeft' ? (i - 1 + ids.length) % ids.length : null;
      if (j === null) return;
      ev.preventDefault();
      tabBtns[j].click();
    });
    tabs.append(...tabBtns);
    panel.setAttribute('aria-labelledby', `tab-${tab}`);
    panel.appendChild(tab === 'upload' ? uploadPanel() : tab === 'link' ? linkPanel() : manualPanel());
    wrap.append(tabs, panel, libraryBox());
  }

  // --- Yükleme -------------------------------------------------------------------
  function uploadPanel() {
    const box = el('div', 'stack');
    if (job) { box.appendChild(progressView()); return box; }
    const drop = el('label', 'dropzone');
    const fi = el('input', 'sr-only');
    fi.type = 'file';
    fi.accept = '.mp4,.mov,.webm,video/mp4,video/quicktime,video/webm';
    drop.append(Icon('upload'), el('strong', null, file ? S.chosen(file.name, (file.size / 1048576).toFixed(1), file.durationText) : S.drop), el('span', 't-small t-muted', file ? S.change : S.dropHelp), fi);
    if (file) drop.classList.add('has-file');
    const msg = el('p', 'form-error');
    msg.setAttribute('role', 'alert');
    const name = input(file ? file.name.replace(/\.[^.]+$/, '').slice(0, 60) : '', S.namePh, 60);
    const consent = checkbox(S.consentUpload);
    const keep = checkbox(S.keep);
    const start = btn('btn btn--primary', S.start, 'sparkle');
    const hint = el('span', 'seg-help');
    const sync = () => {
      start.disabled = !file || !consent.cb.checked;
      hint.textContent = !file ? S.needFile : !consent.cb.checked ? S.needConsent : '';
    };
    consent.cb.addEventListener('change', sync);
    const pick = async (f) => {
      msg.textContent = '';
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      if (!EXT.includes(ext)) { msg.textContent = S.badType; return; }
      if (f.size > MAX_MB * 1048576) { msg.textContent = S.tooBig; return; }
      const dur = await readDuration(f);
      if (dur && dur > MAX_SEC + 0.5) { msg.textContent = S.tooLong; return; }
      file = f;
      file.ext = ext;
      file.durationText = dur ? `${Math.floor(dur / 60)}:${String(Math.round(dur % 60)).padStart(2, '0')}` : '';
      render();
    };
    fi.addEventListener('change', () => fi.files[0] && pick(fi.files[0]));
    ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('is-over')));
    drop.addEventListener('drop', (ev) => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f) pick(f); });
    start.addEventListener('click', () => { if (!start.disabled) runAnalysis({ name: name.value.trim(), keep: keep.cb.checked }); });
    const acts = el('div', 'q-actions');
    acts.append(start, hint);
    box.append(drop, msg, field(S.name, name), consent.wrap, keep.wrap, acts);
    sync();
    return box;
  }
  function readDuration(f) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      const url = URL.createObjectURL(f);
      const done = (d) => { URL.revokeObjectURL(url); resolve(d); };
      v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
      v.onerror = () => done(null);
      setTimeout(() => done(null), 4000);
      v.src = url;
    });
  }

  const STAGE_IDX = { upload: 0, cuts: 1, colors: 2, describe: 3, done: 4 };
  function progressView() {
    const card = el('div', 'stack');
    card.setAttribute('aria-busy', 'true');
    const list = el('ol', 'stages');
    const idx = STAGE_IDX[job.status] ?? 0;
    S.stages.forEach((s, i) => {
      const li = el('li', 'stage ' + (i < idx ? 'is-done' : i === idx && i < 4 ? 'is-current' : ''));
      const dot = el('span', 'stage-dot');
      if (i < idx) dot.appendChild(Icon('check'));
      li.append(dot, el('span', null, i === 0 && job.status === 'upload' ? S.uploading(job.pct || 0) : s.label));
      list.appendChild(li);
    });
    const live = el('p', 'sr-only', S.stages[idx].label);
    live.setAttribute('aria-live', 'polite');
    const bar = el('div', 'progress-bar');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${job.status === 'upload' ? (job.pct || 0) * 0.25 : 25 + idx * 18}%`;
    bar.appendChild(fill);
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', S.title);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', String(Math.round(parseFloat(fill.style.width))));
    const cancel = btn('btn btn--ghost btn--sm', T.cancel, 'x');
    cancel.addEventListener('click', cancelAnalysis);
    const acts = el('div', 'actions');
    acts.appendChild(cancel);
    card.append(list, bar, acts, live);
    return card;
  }
  function refreshProgress() {
    if (tab === 'upload' && root && !draft) {
      const panel = root.querySelector('#studioPanel');
      if (panel) { panel.textContent = ''; panel.appendChild(uploadPanel()); }
    }
  }

  function runAnalysis({ name, keep }) {
    job = { status: 'upload', pct: 0, cancelled: false };
    render();
    const xhr = new XMLHttpRequest();
    job.xhr = xhr;
    xhr.open('POST', '/api/styles/upload');
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-File-Ext', file.ext);
    xhr.setRequestHeader('X-Consent', 'yes');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && job) { job.pct = Math.round((e.loaded / e.total) * 100); refreshProgress(); } };
    xhr.onerror = () => fail({ message: T.networkError });
    xhr.onabort = () => {};
    xhr.onload = async () => {
      if (!job || job.cancelled) return;
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 401) { location.reload(); return; }
      if (xhr.status !== 200) return fail({ message: data.error || T.genericError, detail: `HTTP ${xhr.status} · POST /api/styles/upload` });
      try {
        const start = await A().api('/api/styles/analyze', { uploadId: data.uploadId, name, keepVideo: keep, consent: true });
        if (!job || job.cancelled) return;
        job.jobId = start.jobId;
        job.status = start.status;
        refreshProgress();
        poll(name, keep);
      } catch (e) { fail(e); }
    };
    xhr.send(file);
  }
  async function poll(name, keep) {
    while (job && !job.cancelled) {
      await new Promise((r) => setTimeout(r, 800));
      if (!job || job.cancelled) return;
      let j;
      try { j = await A().api(`/api/styles/jobs/${job.jobId}`); } catch (e) { return fail(e); }
      if (j.status === 'done') {
        job = null;
        file = null;
        draft = { profile: j.result, kind: 'draft', dirty: true };
        render();
        return;
      }
      if (j.status === 'error') return fail({ message: j.error, detail: j.ref ? T.studio.refCode(j.ref) : null }, () => { job = null; render(); });
      if (j.status === 'cancelled') return;
      if (job.status !== j.status) { job.status = j.status; refreshProgress(); }
    }
  }
  async function cancelAnalysis() {
    if (!job) return;
    job.cancelled = true;
    if (job.xhr && job.status === 'upload') job.xhr.abort();
    if (job.jobId) { try { await A().api(`/api/styles/jobs/${job.jobId}/cancel`, {}); } catch {} }
    job = null;
    A().toast(S.cancelled);
    render();
  }
  function fail(err, retry) {
    job = null;
    render();
    const panel = root.querySelector('#studioPanel');
    if (panel) panel.prepend(errorBox(err, retry || (() => render())));
  }

  // --- Link ---------------------------------------------------------------------
  function linkPanel() {
    const box = el('div', 'stack');
    const url = input('', S.linkPh, 500);
    url.type = 'url';
    url.inputMode = 'url';
    const consent = checkbox(S.consentLink);
    const getBtn = btn('btn btn--ghost', S.fetchMeta, 'link');
    const msg = el('p', 'form-error');
    msg.setAttribute('role', 'alert');
    const out = el('div', 'stack');
    const sync = () => { getBtn.disabled = !consent.cb.checked || !url.value.trim(); };
    consent.cb.addEventListener('change', sync);
    url.addEventListener('input', sync);
    getBtn.addEventListener('click', async () => {
      msg.textContent = '';
      out.textContent = '';
      getBtn.disabled = true;
      let meta = null;
      let failMsg = null;
      try {
        meta = await A().api('/api/styles/link-meta', { url: url.value.trim(), consent: true });
      } catch (e) {
        if (e.status === 400) { msg.textContent = e.message; sync(); return; }
        failMsg = e.message;
      }
      sync();
      draft = {
        kind: 'link', dirty: true, consent: true,
        profile: { name: (meta && meta.title) ? meta.title.slice(0, 60) : '', palette: ['#2a9d8f', '#e9c46a', '#f4a261', '#264653', '#fefae0'],
          texture: { grain: 0, vignette: 0, pixel_or_halftone: false, scanlines: false }, style: {}, metrics: {}, warnings: failMsg ? [failMsg] : [], user_notes: '',
          source: { type: 'link', url: (meta && meta.url) || url.value.trim(), title: meta && meta.title, author: meta && meta.author, thumbnail_url: meta && meta.thumbnail_url, duration: meta && meta.duration, manualTitle: !meta } },
      };
      render();
    });
    box.append(field(S.linkUrl, url, S.linkHelp('youtube.com, youtu.be, instagram.com')), consent.wrap, msg, el('div', 'q-actions'), out);
    box.querySelector('.q-actions').appendChild(getBtn);
    sync();
    return box;
  }

  function manualPanel() {
    const box = el('div', 'stack');
    box.appendChild(el('p', 't-muted', S.manualIntro));
    const go = btn('btn btn--primary', S.tabs.manual, 'pencil');
    go.addEventListener('click', () => {
      draft = { kind: 'manual', dirty: true, profile: { name: '', palette: ['#2a9d8f', '#e9c46a', '#f4a261', '#264653', '#fefae0'], texture: { grain: 0, vignette: 0, pixel_or_halftone: false, scanlines: false }, style: {}, metrics: {}, warnings: [], user_notes: '', source: { type: 'manual' } } };
      render();
    });
    box.appendChild(go);
    return box;
  }

  // --- Düzenleyici (analiz sonucu / link / elle / kayıtlı profil) ------------------------
  function metricCard(title, value) {
    const c = el('div', 'metric');
    c.append(el('span', 'metric-label', title), el('strong', 'metric-value', value));
    return c;
  }
  function editor() {
    const p = draft.profile;
    const ro = !!p.builtin;
    const box = el('section', 'stack editor');
    const head = el('div', 'editor-head');
    const back = btn('btn btn--link', S.back, 'chevronRight');
    back.querySelector('.ic').style.transform = 'rotate(180deg)';
    back.addEventListener('click', () => { if (!draft.dirty || window.confirm(S.unsaved)) { discardLocal(); render(); } });
    head.append(el('h2', 't-title', draft.kind === 'edit' ? S.editTitle(p.name) : S.result), back);
    box.appendChild(head);
    if (p.warnings && p.warnings.length) box.appendChild(warnStrip(p.warnings));
    if (ro) box.appendChild(warnStrip([S.readonlyBuiltin]));

    // Kaynak
    const src = el('div', 'panel source');
    const st = p.source || {};
    if (st.type === 'link') {
      src.appendChild(el('strong', null, S.linkSource));
      if (st.thumbnail_url) {
        const img = el('img', 'link-thumb');
        img.src = st.thumbnail_url;
        img.alt = S.thumbAlt(st.title || st.label || '');
        img.referrerPolicy = 'no-referrer';
        img.loading = 'lazy';
        src.appendChild(img);
      }
      const meta = [st.title || st.label, st.author && S.by(st.author), st.url].filter(Boolean).join(' · ');
      src.appendChild(el('p', 't-small t-muted', meta));
      src.appendChild(el('p', 't-small', S.linkNote));
    } else {
      src.appendChild(el('strong', null, `${S.sourceType[st.type] || ''}${p.archived ? ` · ${S.archived}` : ''}`));
    }
    box.appendChild(src);

    // Ölçümler
    const m = p.metrics || {};
    const hasMetrics = st.type === 'upload';
    const pct = (x) => Math.round(x * 100);
    if (hasMetrics) {
      const sec = el('section', 'stack');
      sec.appendChild(el('h3', 'seg-label', S.metricsTitle));
      const grid = el('div', 'metrics');
      grid.append(
        metricCard(S.cutsCard, m.cuts_per_minute != null ? S.cutsVal(m.cuts_per_minute.toLocaleString('tr'), m.avg_shot_seconds.toLocaleString('tr')) : S.noMetric),
        metricCard(S.motionCard, m.motion_level ? S.motion[m.motion_level] : S.noMetric),
        metricCard(S.lightCard, m.brightness != null ? S.lightVal(pct(m.brightness), pct(m.saturation)) : S.noMetric),
        metricCard(S.audioCard, m.loudness_lufs != null ? S.audioVal(m.loudness_lufs.toLocaleString('tr'), m.speech_ratio != null ? pct(m.speech_ratio) : null) : S.noAudio),
      );
      sec.appendChild(grid);
      box.appendChild(sec);
    }

    // Renkler: ölçülenler salt okunur; link/elle profillerde seçilebilir
    const palSec = el('section', 'stack');
    palSec.appendChild(el('h3', 'seg-label', S.paletteTitle));
    const pal = [...(p.palette || [])];
    if (hasMetrics || ro) palSec.appendChild(swatches(pal));
    else {
      const row = el('div', 'color-row');
      pal.forEach((c, i) => {
        const ci = el('input', 'color-in');
        ci.type = 'color';
        ci.value = c;
        ci.setAttribute('aria-label', S.paletteEdit(i + 1));
        ci.addEventListener('input', () => { pal[i] = ci.value; draft.dirty = true; });
        row.appendChild(ci);
      });
      palSec.appendChild(row);
    }
    box.appendChild(palSec);

    // Tarz alanları
    const form = el('form', 'stack');
    const name = input(p.name || '', S.namePh, 60);
    name.required = true;
    form.appendChild(field(S.name, name));
    let titleIn = null;
    if (st.type === 'link' && st.manualTitle) {
      titleIn = input('', '', 160);
      form.appendChild(field(S.manualTitle, titleIn));
    }
    const styleSec = el('fieldset', 'fieldset');
    styleSec.appendChild(el('legend', 'seg-label', S.styleTitle));
    const styleIns = {};
    for (const [k, label] of Object.entries(S.styleFields)) {
      const i = input((p.style && p.style[k]) || '', '', 160);
      i.readOnly = ro;
      styleIns[k] = i;
      styleSec.appendChild(field(label, i));
    }
    form.appendChild(styleSec);
    const texSec = el('fieldset', 'fieldset');
    texSec.appendChild(el('legend', 'seg-label', S.textureTitle));
    const tx = p.texture || {};
    const range = (label, v) => {
      const r = el('input', 'range');
      r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.05'; r.value = String(v || 0);
      r.disabled = ro;
      const out = el('output', 'range-val', `%${Math.round((v || 0) * 100)}`);
      r.addEventListener('input', () => { out.textContent = `%${Math.round(r.value * 100)}`; r.setAttribute('aria-valuetext', out.textContent); });
      const w = field(label, r);
      w.classList.add('field--range');
      w.appendChild(out);
      return r;
    };
    const grain = range(S.grain, tx.grain);
    const vign = range(S.vignette, tx.vignette);
    const pix = checkbox(S.pixel, !!tx.pixel_or_halftone);
    const scan = checkbox(S.scanlines, !!tx.scanlines);
    pix.cb.disabled = ro; scan.cb.disabled = ro;
    texSec.append(pix.wrap, scan.wrap);
    form.appendChild(texSec);
    const notes = el('textarea', 'textarea');
    notes.rows = 3; notes.maxLength = 500; notes.value = p.user_notes || '';
    notes.readOnly = ro;
    form.appendChild(field(S.notes, notes));
    form.addEventListener('input', () => { draft.dirty = true; });
    const err = el('p', 'form-error');
    err.setAttribute('role', 'alert');
    const acts = el('div', 'q-actions');
    if (!ro) {
      const save = btn('btn btn--primary', S.save, 'check');
      save.type = 'submit';
      acts.appendChild(save);
    } else {
      const cp = btn('btn btn--primary', S.copy, 'copy');
      cp.addEventListener('click', () => copyProfile(p));
      acts.appendChild(cp);
    }
    if (draft.kind !== 'edit') {
      const del = btn('btn btn--ghost', S.discard, 'trash');
      del.addEventListener('click', async () => { await discard(); A().toast(S.discarded); render(); });
      acts.appendChild(del);
    } else if (!ro) {
      const del = btn('btn btn--ghost', S.del, 'trash');
      del.addEventListener('click', () => removeProfile(p, true));
      acts.appendChild(del);
    }
    form.append(err, acts);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (ro) return;
      err.textContent = '';
      if (!name.value.trim()) { name.setAttribute('aria-invalid', 'true'); err.textContent = `${S.name} boş bırakılamaz.`; name.focus(); return; }
      if (titleIn && !titleIn.value.trim()) { titleIn.setAttribute('aria-invalid', 'true'); err.textContent = `${S.manualTitle} boş bırakılamaz.`; titleIn.focus(); return; }
      const body = {
        name: name.value.trim(), user_notes: notes.value.trim(),
        style: Object.fromEntries(Object.entries(styleIns).map(([k, i]) => [k, i.value.trim()])),
        texture: { grain: Number(grain.value), vignette: Number(vign.value), pixel_or_halftone: pix.cb.checked, scanlines: scan.cb.checked },
      };
      if (!hasMetrics) body.palette = pal;
      try {
        let saved;
        if (draft.kind === 'draft') saved = await A().api('/api/styles', { draftId: p.id, ...body });
        else if (draft.kind === 'edit') saved = await A().api(`/api/styles/${p.id}`, body, 'PATCH');
        else saved = await A().api('/api/styles', { ...body, consent: draft.consent === true, source: draft.kind === 'link' ? { type: 'link', url: st.url, title: titleIn ? titleIn.value.trim() : st.title, author: st.author, thumbnail_url: st.thumbnail_url, duration: st.duration } : { type: 'manual' } });
        draft = null;
        A().toast(S.saved(saved.name));
        await A().onProfilesChanged();
        render();
      } catch (e) {
        if (!e.silent) err.textContent = e.message;
      }
    });
    box.appendChild(form);
    requestAnimationFrame(() => (draft && draft.kind !== 'edit' ? name : head.querySelector('h2')).focus?.());
    return box;
  }

  function discardLocal() { draft = null; }
  async function discard() {
    const d = draft;
    draft = null;
    if (d && d.kind === 'draft') { try { await A().api(`/api/styles/drafts/${d.profile.id}`, null, 'DELETE'); } catch {} }
  }

  // --- Kütüphane -------------------------------------------------------------------
  function libraryBox() {
    const sec = el('section', 'stack library');
    sec.setAttribute('aria-labelledby', 'libTitle');
    const h = el('h2', 't-title', S.library);
    h.id = 'libTitle';
    sec.appendChild(h);
    const grid = el('ul', 'lib-grid');
    grid.setAttribute('aria-busy', 'true');
    for (let i = 0; i < 3; i++) { const sk = el('li', 'lib-card skeleton sk-card'); sk.setAttribute('aria-hidden', 'true'); grid.appendChild(sk); }
    sec.appendChild(grid);
    A().api('/api/styles').then((r) => {
      profiles = r.profiles;
      grid.textContent = '';
      grid.removeAttribute('aria-busy');
      for (const p of profiles) grid.appendChild(libCard(p));
      if (!profiles.some((p) => !p.builtin)) sec.appendChild(el('p', 't-muted', S.libraryEmpty));
    }).catch((e) => { grid.textContent = ''; sec.appendChild(errorBox(e, render)); });
    return sec;
  }
  function libCard(p) {
    const li = el('li', 'lib-card');
    const top = el('div', 'lib-top');
    const h = el('h3', 'lib-name', p.name);
    top.appendChild(h);
    if (p.builtin) top.appendChild(el('span', 'badge badge--accent', S.builtin));
    li.append(top, swatches(p.palette, `${p.name}: ${S.paletteTitle}`));
    const meta = el('ul', 'tags');
    [S.cutsShort(p.metrics && p.metrics.cuts_per_minute != null ? p.metrics.cuts_per_minute.toLocaleString('tr') : null), p.builtin ? null : S.sourceType[p.source.type], p.builtin ? null : S.created(p.created_at)]
      .filter(Boolean).forEach((t) => meta.appendChild(el('li', 'badge', t)));
    li.appendChild(meta);
    const acts = el('div', 'actions');
    const open = btn('btn btn--ghost btn--sm', p.builtin ? S.view : S.edit, p.builtin ? 'eye' : 'pencil');
    open.setAttribute('aria-label', `${p.builtin ? S.view : S.edit}: ${p.name}`);
    open.addEventListener('click', () => { draft = { kind: 'edit', dirty: false, profile: p }; render(); });
    const cp = btn('btn btn--ghost btn--sm', S.copy, 'copy');
    cp.setAttribute('aria-label', `${S.copy}: ${p.name}`);
    cp.addEventListener('click', () => copyProfile(p));
    acts.append(open, cp);
    if (!p.builtin) {
      const del = btn('btn btn--ghost btn--sm', S.del, 'trash');
      del.setAttribute('aria-label', `${S.del}: ${p.name}`);
      del.addEventListener('click', () => removeProfile(p));
      acts.appendChild(del);
    }
    li.appendChild(acts);
    return li;
  }
  async function copyProfile(p) {
    try {
      const c = await A().api(`/api/styles/${p.id}/copy`, {});
      A().toast(S.copied(p.name));
      await A().onProfilesChanged();
      draft = { kind: 'edit', dirty: false, profile: c };
      render();
    } catch (e) { if (!e.silent) A().toast(e.message, { kind: 'error' }); }
  }
  async function removeProfile(p, fromEditor) {
    if (!window.confirm(S.delConfirm(p.name))) return;
    try {
      await A().api(`/api/styles/${p.id}`, null, 'DELETE');
      A().toast(S.deleted(p.name));
      await A().onProfilesChanged();
      if (fromEditor) draft = null;
      render();
    } catch (e) { if (!e.silent) A().toast(e.message, { kind: 'error' }); }
  }

  window.Studio = {
    open,
    isDirty: () => !!(draft && draft.dirty && draft.kind !== 'edit') || !!job || !!(draft && draft.kind === 'edit' && draft.dirty),
    discard: () => { if (job) cancelAnalysis(); discard(); },
  };
})();
