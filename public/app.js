// Video stüdyosu paneli. Metinler strings.js'te (window.STR), simgeler icons.js'te (window.Icon).
// Tüm kullanıcı/sunucu metinleri textContent ile eklenir (XSS'e karşı).
(() => {
  const T = window.STR;
  const $ = (id) => document.getElementById(id);
  const messages = $('messages');
  const input = $('input');
  const sendBtn = $('sendBtn');
  const composer = $('composer');

  const STEP_ORDER = ['topic', 'audience', 'style', 'format', 'duration', 'audio', 'create'];
  const MAX_TOPIC = 300;
  const WARN_AT = 270;

  // phase: setup (sorular) | busy (hazırlanıyor) | done (video teslim edildi / proje görünümü)
  const freshState = () => ({
    phase: 'setup', current: 'topic', done: new Set(),
    topic: '', brief: null, audience: 'Herkes', style: 'sade', styleProfileId: null, styleProfileName: null, format: 'dikey', duration: null,
    secondLine: false, uiDetails: false, narration: true, sfx: true, voiceProfile: null, ttsProvider: null,
  });
  let state = freshState();
  let me = '';
  let projects = [];
  let projectsLoaded = false;
  let currentId = null;         // ekrandaki proje (null = yeni sohbet)
  let selectedVersion = null;   // üst çubukta seçili sürüm
  let viewToken = 0;            // görünüm değişince artar; eski işlerin yanlış sohbete yazmasını engeller
  let activeJob = null;         // { jobId, projectId, topic, pb }
  let activeQ = null;           // ekrandaki cevaplanmamış soru ({ lock })
  let audioStatus = null;
  const unseen = new Set();
  const failedDrafts = [];      // bu oturumda hata veren yeni videolar (kenar çubuğunda "Hata")
  let styleProfiles = [];       // kullanıcının Stil Stüdyosu profilleri (yerleşikler hariç)
  let mode = 'chat';            // chat | studio

  // --- Yardımcılar ----------------------------------------------------------
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(cls, label, icon) {
    const b = el('button', cls);
    b.type = 'button';
    if (icon) b.appendChild(Icon(icon));
    if (label != null) b.appendChild(el('span', null, label));
    return b;
  }
  function iconBtn(icon, label, cls = '') {
    const b = el('button', `icon-btn ${cls}`.trim());
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.appendChild(Icon(icon));
    return b;
  }
  const clock = (d) => new Date(d).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function hydrateTexts(root = document) {
    root.querySelectorAll('[data-t]').forEach((n) => { n.textContent = T[n.dataset.t]; });
    root.querySelectorAll('[data-t-label]').forEach((n) => n.setAttribute('aria-label', T[n.dataset.tLabel]));
    root.querySelectorAll('[data-t-ph]').forEach((n) => n.setAttribute('placeholder', T[n.dataset.tPh]));
    root.querySelectorAll('[data-t-title]').forEach((n) => n.setAttribute('title', T[n.dataset.tTitle]));
  }

  function scrollDown() {
    requestAnimationFrame(() => messages.scrollTo({ top: messages.scrollHeight, behavior: reduceMotion() ? 'auto' : 'smooth' }));
  }
  function add(node) {
    messages.appendChild(node);
    scrollDown();
    return node;
  }
  // Mesaj satırı: asistan solda, kullanıcı sağda. Ardışık aynı kişinin avatarı bir kez görünür.
  function row(who, bubble, time) {
    const last = messages.lastElementChild;
    const r = el('div', `row ${who}`);
    if (last && last.classList.contains('row') && last.classList.contains(who)) r.classList.add('same');
    const av = el('span', `avatar ${who === 'bot' ? 'bot-avatar' : 'user-avatar'}`);
    av.setAttribute('aria-hidden', 'true');
    if (who === 'bot') av.appendChild(Icon('brand'));
    else av.textContent = me[0] || '?';
    r.append(av, bubble);
    if (time) {
      const t = el('time', 'time', clock(time));
      t.dateTime = new Date(time).toISOString();
      r.appendChild(t);
    }
    return add(r);
  }
  function bot(text, cls = 'bot', time) {
    const m = el('div', `msg ${cls}`, text);
    row('bot', m, time);
    return m;
  }
  function user(text, time) {
    row('user', el('div', 'msg user', text), time || Date.now());
  }
  function block() {
    return add(el('div', 'indent'));
  }

  // --- Bildirimler (sağ alt) --------------------------------------------------
  function toast(text, opts = {}) {
    const box = $('toasts');
    const t = el('div', `toast${opts.kind === 'error' ? ' toast--error' : ''}`);
    t.setAttribute('role', opts.kind === 'error' ? 'alert' : 'status');
    t.appendChild(Icon(opts.kind === 'error' ? 'alertCircle' : 'check'));
    t.appendChild(el('p', null, text));
    const close = () => t.remove();
    if (opts.action) {
      const a = btn('btn btn--link', opts.action.label);
      a.addEventListener('click', () => { close(); opts.action.run(); });
      t.appendChild(a);
    }
    const x = iconBtn('x', T.close);
    x.addEventListener('click', close);
    t.appendChild(x);
    box.appendChild(t);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(close, opts.action ? 8000 : 4000);
  }

  // --- Kota / durum şeridi ----------------------------------------------------
  const banners = new Map(); // anahtar -> { kind, text }
  function setBanner(key, kind, text) {
    if (kind) banners.set(key, { kind, text });
    else banners.delete(key);
    const box = $('banner');
    box.textContent = '';
    for (const [k, b] of banners) {
      const item = el('div', `banner banner--${b.kind}`);
      item.dataset.key = k;
      item.append(Icon(b.kind === 'danger' ? 'alertCircle' : 'alert'), el('p', null, b.text));
      const x = iconBtn('x', T.dismiss);
      x.addEventListener('click', () => setBanner(k, null));
      item.appendChild(x);
      box.appendChild(item);
    }
    box.hidden = !banners.size;
  }
  function applyAudioQuota(st) {
    const q = st && st.quota;
    if (!q) { setBanner('audio', null); return; }
    const low = q.limit ? q.remaining < q.limit * 0.1 : q.remaining < 2000;
    if (q.remaining <= 0) setBanner('audio', 'danger', T.quotaOutAudio);
    else if (low) setBanner('audio', 'warn', T.quotaLowAudio(q.remaining.toLocaleString('tr')));
    else setBanner('audio', null);
  }
  // Yapay zekâ sınırı: 429 → sarı şerit; "kota bitti" → kırmızı şerit
  function noteAiLimit(err) {
    if (!err) return;
    if (err.status === 402 || /kota(n[ıi]z)? bitti|quota/i.test(err.message)) setBanner('ai', 'danger', T.quotaOutAi);
    else if (err.status === 429 || /istek sınırı|yoğun/i.test(err.message)) setBanner('ai', 'warn', T.quotaLowAi(err.retryAfter));
  }

  // --- API ------------------------------------------------------------------
  async function api(url, body, method) {
    const m = method || (body ? 'POST' : 'GET');
    let res;
    try {
      res = await fetch(url, {
        method: m,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'same-origin',
      });
    } catch (e) {
      throw Object.assign(new Error(T.networkError), { detail: `${m} ${url}\n${e.message}` });
    }
    let data = {};
    try { data = await res.json(); } catch {}
    if (res.status === 401 && !url.endsWith('/login')) {
      showLogin(T.sessionClosed);
      throw Object.assign(new Error('Oturum kapalı'), { silent: true });
    }
    if (!res.ok) {
      const err = Object.assign(new Error(data.error || T.genericError), {
        status: res.status,
        retryAfter: Number(res.headers.get('Retry-After')) || null,
        detail: `HTTP ${res.status} · ${m} ${url}\n${new Date().toLocaleString('tr-TR')}`,
      });
      noteAiLimit(err);
      throw err;
    }
    return data;
  }

  // Hata kartı: anlaşılır mesaj + "Tekrar dene"; teknik ayrıntı yalnızca "Ayrıntı" içinde
  function errorCard(err, retry) {
    const b = block();
    const card = el('div', 'error-card');
    card.setAttribute('role', 'alert');
    const head = el('div', 'error-head');
    const txt = el('div');
    txt.append(el('strong', null, T.errorTitle), el('p', null, err.message || T.genericError));
    head.append(Icon('alertCircle'), txt);
    card.appendChild(head);
    if (retry) {
      const r = btn('btn btn--primary', T.retry, 'refresh');
      r.addEventListener('click', () => { b.remove(); retry(); });
      const actions = el('div', 'actions');
      actions.appendChild(r);
      card.appendChild(actions);
    }
    if (err.detail) {
      const d = el('details', 'disclosure');
      const s = el('summary');
      s.append(Icon('chevronRight'), document.createTextNode(T.details));
      d.append(s, el('pre', null, err.detail));
      card.appendChild(d);
    }
    b.appendChild(card);
    scrollDown();
    return card;
  }

  // --- Kenar çubuğu ---------------------------------------------------------
  function dayGroup(iso) {
    const d = new Date(iso);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    if (diff <= 0) return T.groups.today;
    if (diff === 1) return T.groups.yesterday;
    return T.groups.older;
  }
  function metaLine(audience, duration, style) {
    return [audience, duration ? T.secShort(duration) : null, T.styleName(style)].filter(Boolean).join(' · ');
  }
  function thumb(src, title) {
    const t = el('span', 'thumb');
    if (src) {
      t.setAttribute('role', 'img');
      t.setAttribute('aria-label', T.thumbAlt(title));
      const v = el('video');
      v.muted = true; v.preload = 'metadata'; v.playsInline = true; v.tabIndex = -1;
      v.setAttribute('aria-hidden', 'true');
      v.src = `${src}#t=0.1`; // ilk kare kapak olarak
      t.appendChild(v);
    } else {
      t.appendChild(Icon('film'));
    }
    return t;
  }
  function sideRow({ id, title, meta, status, current, src, onOpen, onDelete, deleteDisabled }) {
    const item = el('div', 'project-item');
    const b = el('button', 'project');
    b.type = 'button';
    if (id) b.dataset.id = id;
    if (current) b.setAttribute('aria-current', 'true');
    b.appendChild(thumb(src, title));
    b.appendChild(el('span', 'p-title', title));
    const m = el('span', 'p-meta');
    m.appendChild(el('span', null, meta));
    m.appendChild(el('span', `status status--${status}`, T.status[status]));
    b.appendChild(m);
    b.addEventListener('click', onOpen);
    item.appendChild(b);
    if (onDelete) {
      const del = iconBtn('trash', T.deleteVideo(title), 'project-del');
      if (deleteDisabled) { del.disabled = true; del.title = T.cantDeleteBusy; }
      del.addEventListener('click', onDelete);
      item.appendChild(del);
    }
    return item;
  }
  function renderSidebar() {
    const list = $('projectList');
    list.textContent = '';
    if (!projectsLoaded) {
      list.setAttribute('aria-busy', 'true');
      for (let i = 0; i < 4; i++) {
        const r = el('div', 'sk-row');
        r.append(el('span', 'skeleton'), el('span', 'skeleton'), el('span', 'skeleton'));
        r.setAttribute('aria-hidden', 'true');
        list.appendChild(r);
      }
      return;
    }
    list.removeAttribute('aria-busy');
    const q = $('searchInput').value.trim().toLocaleLowerCase('tr');
    const match = (s) => !q || s.toLocaleLowerCase('tr').includes(q);
    const entries = [];
    // Hazırlanan yeni video (henüz kayıtlı sürümü yok)
    if (activeJob && !projects.some((p) => p.projectId === activeJob.projectId) && match(activeJob.topic || '')) {
      entries.push({ when: new Date().toISOString(), node: sideRow({
        title: activeJob.topic || T.status.busy, meta: '', status: 'busy',
        current: currentId === null, onOpen: () => { setSidebar(false); },
      }) });
    }
    for (const f of failedDrafts) {
      if (!match(f.topic)) continue;
      entries.push({ when: f.when, node: sideRow({
        title: f.topic, meta: metaLine(f.settings.audience, f.settings.duration, f.settings.style), status: 'error',
        onOpen: () => canLeaveStudio() && reopenDraft(f),
        onDelete: () => { failedDrafts.splice(failedDrafts.indexOf(f), 1); renderSidebar(); },
      }) });
    }
    for (const p of projects) {
      const last = p.versions[p.versions.length - 1];
      const title = last ? last.title : p.topic;
      if (!match(`${p.topic} ${p.versions.map((v) => v.title).join(' ')}`)) continue;
      const busy = !!(activeJob && activeJob.projectId === p.projectId);
      const first = p.versions[0];
      entries.push({ when: p.updatedAt || p.createdAt, node: sideRow({
        id: p.projectId, title, current: p.projectId === currentId,
        meta: metaLine(p.audience, p.duration, (last && last.design && last.design.style) || 'sade'),
        status: busy ? 'busy' : 'ready', src: first && first.videoUrl,
        onOpen: () => openProject(p.projectId),
        onDelete: () => deleteProject(p.projectId), deleteDisabled: busy,
      }) });
      if (unseen.has(p.projectId)) entries[entries.length - 1].node.querySelector('.p-title').prepend(el('span', 'sr-only', `${T.status.fresh}: `));
    }
    if (!entries.length) {
      const empty = el('div', 'list-empty');
      if (!projects.length && !failedDrafts.length && !activeJob) {
        const go = btn('btn btn--link', T.newVideo);
        go.addEventListener('click', newVideo);
        empty.append(Icon('film'), el('strong', null, T.emptyTitle), el('span', null, T.emptyText), go);
      } else {
        empty.appendChild(el('span', null, T.noMatch));
      }
      list.appendChild(empty);
      return;
    }
    entries.sort((a, b) => (b.when || '').localeCompare(a.when || ''));
    let group = null;
    for (const e of entries) {
      const g = dayGroup(e.when);
      if (g !== group) { list.appendChild(el('div', 'group-label', g)); group = g; }
      list.appendChild(e.node);
    }
  }

  async function deleteProject(id) {
    const p = projects.find((x) => x.projectId === id);
    if (!p) return;
    const name = (p.versions.at(-1) || {}).title || p.topic;
    if (!window.confirm(T.deleteConfirm(name, p.versions.length))) return;
    try {
      await api(`/api/videos/${id}`, null, 'DELETE');
    } catch (e) {
      if (!e.silent) toast(e.message, { kind: 'error' });
      return;
    }
    projects = projects.filter((x) => x.projectId !== id);
    unseen.delete(id);
    if (currentId === id) startConversation();
    else renderSidebar();
    toast(T.deleted(name));
  }

  async function refreshProjects() {
    try { projects = (await api('/api/videos')).projects; } catch { return; }
    projectsLoaded = true;
    renderSidebar();
  }
  function setSidebar(open) {
    const wasOpen = $('sidebar').classList.contains('open');
    $('sidebar').classList.toggle('open', open);
    $('scrim').hidden = !open;
    $('openSide').setAttribute('aria-expanded', String(open));
    if (open) $('searchInput').focus();
    else if (wasOpen && window.matchMedia('(max-width: 900px)').matches) $('openSide').focus();
  }

  // --- Üst çubuk --------------------------------------------------------------
  function currentProject() {
    return currentId ? projects.find((x) => x.projectId === currentId) : null;
  }
  function renderTopbar() {
    if (mode === 'studio') return; // stüdyoda sohbet çubuğu öğeleri gizli kalır
    const p = currentProject();
    const tabs = $('versionTabs');
    tabs.textContent = '';
    const show = !!(p && p.versions.length);
    tabs.hidden = !show || p.versions.length < 2;
    $('dlBtn').hidden = !show;
    $('regenBtn').hidden = !show;
    $('deleteCurrent').hidden = !p;
    $('stepper').hidden = !!p || state.phase === 'done';
    if (!show) return;
    if (!p.versions.some((v) => v.version === selectedVersion)) selectedVersion = p.versions.at(-1).version;
    for (const v of p.versions) {
      const t = el('button', 'version-tab', T.versionTag(v.version));
      t.type = 'button';
      t.setAttribute('aria-pressed', String(v.version === selectedVersion));
      t.setAttribute('aria-label', T.versionLong(v.version));
      t.addEventListener('click', () => selectVersion(v.version, true));
      tabs.appendChild(t);
    }
    const sel = p.versions.find((v) => v.version === selectedVersion);
    $('dlBtn').href = sel.downloadUrl;
    $('dlBtn').setAttribute('download', sel.fileName);
    $('dlBtn').setAttribute('aria-label', `${T.download} (${T.versionTag(sel.version)})`);
    $('regenBtn').disabled = !!activeJob;
  }
  function selectVersion(n, scroll) {
    selectedVersion = n;
    renderTopbar();
    messages.querySelectorAll('.video-card').forEach((c) => c.classList.toggle('is-selected', Number(c.dataset.version) === n));
    const card = messages.querySelector(`.video-card[data-version="${n}"]`);
    if (scroll && card) card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
  }

  // --- Adım göstergesi --------------------------------------------------------
  const STEP_VALUE = {
    topic: () => state.topic,
    audience: () => state.audience,
    style: () => state.styleProfileName || T.styleName(state.style),
    format: () => T.formatName(state.format),
    duration: () => (state.duration ? T.secShort(state.duration) : ''),
    audio: () => (state.narration ? T.voiced : T.silent),
    create: () => '',
  };
  function renderStepper() {
    const list = $('stepList');
    list.textContent = '';
    STEP_ORDER.forEach((id, i) => {
      const done = state.done.has(id) && state.current !== id;
      const cur = state.current === id;
      const li = el('li', done ? 'is-done' : cur ? 'is-current' : 'is-todo');
      const b = el('button', 'step-btn');
      b.type = 'button';
      const num = el('span', 'step-num');
      if (done) num.appendChild(Icon('check')); else num.textContent = String(i + 1);
      const name = el('span', 'step-name', T.steps[id]);
      b.append(num, name);
      const val = done ? STEP_VALUE[id]() : '';
      if (val) b.appendChild(el('span', 'step-val', val));
      const stateText = done ? T.stepState.done : cur ? T.stepState.current : T.stepState.todo;
      b.setAttribute('aria-label', `${i + 1}. ${T.steps[id]}${val ? `: ${val}` : ''} (${stateText})`);
      if (cur) b.setAttribute('aria-current', 'step');
      const editable = done && state.phase === 'setup' && id !== 'create';
      if (!editable) { b.disabled = true; if (done && state.phase !== 'setup') b.title = T.stepLocked; }
      else b.addEventListener('click', () => ask(id));
      li.appendChild(b);
      list.appendChild(li);
    });
    const cur = list.querySelector('.is-current');
    if (cur && list.parentElement.scrollWidth > list.parentElement.clientWidth) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  // --- Görünümler -----------------------------------------------------------
  // Sohbet ve Stil Stüdyosu aynı ana alanı paylaşır
  function setMode(m) {
    mode = m;
    const studio = m === 'studio';
    $('studioView').hidden = !studio;
    messages.hidden = studio;
    composer.hidden = studio;
    $('studioBtn').setAttribute('aria-current', studio ? 'page' : 'false');
    if (studio) {
      ['versionTabs', 'dlBtn', 'regenBtn', 'deleteCurrent', 'stepper'].forEach((id) => ($(id).hidden = true));
      $('chatTitle').textContent = T.studio.title;
    }
  }
  // Stüdyoda kaydedilmemiş profil varsa çıkmadan önce sorar
  function canLeaveStudio() {
    if (mode !== 'studio' || !window.Studio || !window.Studio.isDirty()) return true;
    if (!window.confirm(T.studio.unsaved)) return false;
    window.Studio.discard();
    return true;
  }
  function openStudio() {
    setSidebar(false);
    if (mode === 'studio') return;
    currentId = null;
    clearView(T.studio.title);
    renderSidebar();
    setMode('studio');
    window.Studio.open($('studioView'));
  }

  function clearView(title) {
    viewToken++;
    if (mode === 'studio') setMode('chat');
    activeQ = null;
    messages.textContent = '';
    $('chatTitle').textContent = title;
    if (activeJob && activeJob.pb.el.isConnected) activeJob.pb.el.remove();
  }

  function startConversation() {
    currentId = null;
    selectedVersion = null;
    clearView(T.newVideo);
    state = freshState();
    renderSidebar();
    renderTopbar();
    renderStepper();
    const w = add(el('section', 'welcome'));
    w.setAttribute('aria-labelledby', 'welcomeTitle');
    const mark = el('span', 'brand-mark brand-mark--lg');
    mark.appendChild(Icon('brand'));
    const h = el('h2', 't-title', T.hello(me));
    h.id = 'welcomeTitle';
    w.append(mark, h, el('p', null, T.welcomeText));
    const ex = el('ul', 'examples');
    ex.setAttribute('aria-label', T.examplesLabel);
    for (const e of T.examples) {
      const li = el('li');
      const b = el('button', 'example');
      b.type = 'button';
      const txt = el('span');
      txt.append(el('b', null, e.topic), el('small', null, e.note));
      b.append(Icon('sparkle'), txt);
      // Kart konuyu yazma kutusuna yazar ve sohbeti başlatır
      b.addEventListener('click', () => { input.value = e.topic; onInput(); composer.requestSubmit(); });
      li.appendChild(b);
      ex.appendChild(li);
    }
    w.appendChild(ex);
    bot(T.askTopic);
    setComposer(true, T.topicPlaceholder);
  }

  function openProject(id, opts = {}) {
    const p = projects.find((x) => x.projectId === id);
    if (!p || !canLeaveStudio()) return;
    currentId = id;
    unseen.delete(id);
    setSidebar(false);
    const last = p.versions[p.versions.length - 1];
    clearView(last ? last.title : p.topic);
    state = { ...freshState(), phase: 'done' };
    selectedVersion = opts.version || (last && last.version);
    renderSidebar();
    renderTopbar();
    user(p.topic, p.createdAt);
    if (p.brief) {
      const d = el('details', 'disclosure brief-view');
      const sm = el('summary');
      sm.append(Icon('chevronRight'), document.createTextNode(T.briefView));
      d.append(sm, el('p', null, p.brief));
      block().appendChild(d);
    }
    p.versions.forEach((v, i) => {
      if (v.request) user(v.request, v.createdAt);
      showVideo(v, { history: true, latest: i === p.versions.length - 1 });
    });
    if (activeJob && activeJob.projectId === id) {
      bot(T.newVersionBusy);
      add(activeJob.pb.el);
    }
    selectVersion(selectedVersion, false);
    setComposer(false, T.useRevisionBox);
  }

  // --- Soru bileşenleri --------------------------------------------------------
  // Segmented control: role=radiogroup, ok tuşlarıyla gezinilir, seçili değer dolu renkte.
  function segmented({ label, options, value, onChange, describedBy }) {
    const g = el('div', 'seg');
    g.setAttribute('role', 'radiogroup');
    g.setAttribute('aria-label', label);
    if (describedBy) g.setAttribute('aria-describedby', describedBy);
    let cur = value;
    const buttons = options.map((o) => {
      const b = el('button', 'seg-opt');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.value = String(o.value);
      b.appendChild(Icon('check'));
      b.appendChild(el('span', null, o.label));
      if (o.isDefault) b.appendChild(el('span', 'def', `(${T.defaultMark})`));
      if (o.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
      b.addEventListener('click', () => set(o.value, b));
      return b;
    });
    const enabled = () => buttons.filter((b) => !b.disabled);
    function paint() {
      buttons.forEach((b, i) => {
        const on = options[i].value === cur;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = -1;
      });
      const focusable = buttons.find((b, i) => options[i].value === cur && !b.disabled) || enabled()[0];
      if (focusable) focusable.tabIndex = 0;
    }
    function set(v, b) {
      if (g.getAttribute('aria-disabled') === 'true') return;
      cur = v;
      paint();
      if (b) b.focus();
      onChange && onChange(v);
    }
    g.addEventListener('keydown', (ev) => {
      const list = enabled();
      const i = list.indexOf(document.activeElement);
      if (i < 0) return;
      let j = null;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') j = (i + 1) % list.length;
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') j = (i - 1 + list.length) % list.length;
      else if (ev.key === 'Home') j = 0;
      else if (ev.key === 'End') j = list.length - 1;
      if (j === null) return;
      ev.preventDefault();
      const b = list[j];
      set(options[buttons.indexOf(b)].value, b);
    });
    g.append(...buttons);
    paint();
    return {
      el: g,
      get value() { return cur; },
      focus() { (buttons.find((b) => b.tabIndex === 0) || buttons[0]).focus(); },
      lock() { g.setAttribute('aria-disabled', 'true'); buttons.forEach((b) => (b.disabled = true)); },
    };
  }
  function checkbox(label, key) {
    const wrap = el('label', 'check');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = !!state[key];
    cb.addEventListener('change', () => (state[key] = cb.checked));
    wrap.append(cb, el('span', null, label));
    return { wrap, cb };
  }

  // Bir soru: asistan mesajı + panel (seçimler) + "Devam". confirm() false dönerse adım tamamlanmaz.
  function question(stepId, text, build) {
    if (activeQ) activeQ.lock();
    bot(text);
    const b = block();
    const panel = el('div', 'question');
    b.appendChild(panel);
    const actions = el('div', 'q-actions');
    const go = btn('btn btn--primary', stepId === 'create' ? T.create : T.continue, stepId === 'create' ? 'film' : null);
    if (stepId !== 'create') go.appendChild(Icon('chevronRight'));
    actions.appendChild(go);
    const ctl = build(panel, actions, go) || {};
    panel.appendChild(actions);
    // Bir seçenekteyken Enter: o seçeneği seçer ve adımı onaylar (klavyeyle hızlı ilerleme)
    panel.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' || ev.target.getAttribute('role') !== 'radio') return;
      ev.preventDefault();
      ev.target.click();
      if (!go.disabled && go.isConnected) go.click();
    });
    const q = {
      lock() {
        panel.querySelectorAll('button, input, textarea').forEach((x) => (x.disabled = true));
        panel.querySelectorAll('.seg').forEach((s) => s.setAttribute('aria-disabled', 'true'));
        actions.remove();
        if (activeQ === q) activeQ = null;
      },
    };
    go.addEventListener('click', () => {
      const answer = ctl.confirm ? ctl.confirm() : null;
      if (answer === false) return;
      q.lock();
      if (answer) user(answer);
      state.done.add(stepId);
      goNext();
    });
    activeQ = q;
    scrollDown();
    requestAnimationFrame(() => (ctl.focus ? ctl.focus() : go.focus()));
    return q;
  }

  function ask(step) {
    if (state.phase !== 'setup') return;
    state.current = step;
    renderStepper();
    ASK[step]();
  }
  function goNext() {
    const next = STEP_ORDER.find((s) => !state.done.has(s));
    if (next) ask(next);
  }

  const ASK = {
    topic() {
      if (activeQ) activeQ.lock();
      bot(state.topic ? T.askTopicAgain : T.askTopic);
      setComposer(true, T.topicPlaceholder);
      if (state.topic) { input.value = state.topic; onInput(); input.select(); }
    },

    audience() {
      setComposer(false, T.pickAbove);
      loadStyleProfiles();
      question('audience', T.askAudience, (panel) => {
        const seg = segmented({
          label: T.steps.audience,
          options: T.audiences.map((a) => ({ value: a, label: a, isDefault: a === 'Herkes' })),
          value: state.audience,
        });
        panel.appendChild(seg.el);
        panel.appendChild(briefBox());
        return {
          focus: () => seg.focus(),
          confirm() {
            state.audience = seg.value;
            // Çocuk kitlesinde sinematik stil ve ek satırlar kapanır (sunucu da aynı kuralı uygular)
            if (state.audience === 'Çocuk') {
              state.secondLine = false;
              if (state.style === 'sinematik') { state.style = 'sade'; state.uiDetails = false; state.styleProfileId = null; state.styleProfileName = null; toast(T.kidStyleReset); }
            }
            return state.audience;
          },
        };
      });
    },

    style() {
      setComposer(false, T.pickAbove);
      loadStyleProfiles();
    question('style', T.askStyle, (panel) => {
        const kid = state.audience === 'Çocuk';
        const noteId = `style-note-${viewToken}-${Date.now()}`;
        // Yerleşik stiller ve kullanıcının Stil Stüdyosu profilleri aynı düğme grubunda
        const opts = [
          ...T.styles.map((s) => ({ value: s.id, label: s.label, isDefault: s.id === 'sade', disabled: kid && s.id === 'sinematik' })),
          ...styleProfiles.map((p) => ({ value: p.id, label: p.name, disabled: kid && p.base === 'sinematik', profile: p })),
        ];
        const curVal = state.styleProfileId && opts.some((o) => o.value === state.styleProfileId) ? state.styleProfileId : kid ? 'sade' : state.style;
        const seg = segmented({ label: T.steps.style, options: opts, value: curVal, describedBy: kid ? noteId : null });
        panel.appendChild(seg.el);
        if (kid) { const n = el('p', 'seg-note', T.kidStyleNote); n.id = noteId; panel.appendChild(n); }
        return {
          focus: () => seg.focus(),
          confirm() {
            const o = opts.find((x) => x.value === seg.value);
            const next = o.profile ? o.profile.base : o.value;
            if (state.style !== next && next === 'sade') state.uiDetails = false;
            state.style = next;
            state.styleProfileId = o.profile ? o.profile.id : null;
            state.styleProfileName = o.profile ? o.profile.name : null;
            return o.profile ? T.studio.usedProfile(o.profile.name) : T.styleName(state.style);
          },
        };
      });
    },

    format() {
      setComposer(false, T.pickAbove);
      question('format', T.askFormat, (panel) => {
        const seg = segmented({
          label: T.steps.format,
          options: T.formats.map((f) => ({ value: f.id, label: `${f.label} · ${f.note}`, isDefault: f.id === 'dikey' })),
          value: state.format,
        });
        panel.appendChild(seg.el);
        return { focus: () => seg.focus(), confirm: () => { state.format = seg.value; return T.formats.find((f) => f.id === state.format).label; } };
      });
    },

    duration() {
      setComposer(false, T.pickAbove);
      question('duration', T.askDuration, (panel, actions, go) => {
        const seg = segmented({
          label: T.steps.duration,
          options: T.durations.map((d) => ({ value: d, label: T.seconds(d) })),
          value: state.duration,
          onChange: () => { go.disabled = false; hint.hidden = true; },
        });
        panel.appendChild(seg.el);
        // İsteğe bağlı seçenekler: açıklama satırı (Çocuk hariç), arayüz detayları (yalnızca Sinematik)
        const checks = el('div', 'checks');
        if (state.audience !== 'Çocuk') checks.appendChild(checkbox(T.secondLine, 'secondLine').wrap);
        if (state.style === 'sinematik') checks.appendChild(checkbox(T.uiDetails, 'uiDetails').wrap);
        if (checks.childElementCount) panel.appendChild(checks);
        const hint = el('span', 'seg-help', T.pickFirst);
        go.disabled = state.duration == null;
        hint.hidden = !go.disabled;
        actions.appendChild(hint);
        return {
          focus: () => seg.focus(),
          confirm() {
            if (seg.value == null) return false;
            state.duration = seg.value;
            const extras = [state.secondLine && T.secondLine, state.uiDetails && T.uiDetails].filter(Boolean);
            return T.seconds(state.duration) + (extras.length ? ` · ${extras.join(' · ')}` : '');
          },
        };
      });
    },

    audio() {
      setComposer(false, T.pickAbove);
      const token = viewToken;
      question('audio', T.askAudio, (panel) => {
        const onOff = [{ value: true, label: T.on }, { value: false, label: T.off }];
        // 1) Seslendirme açık/kapalı
        const g1 = el('div', 'q-group');
        const narr = segmented({ label: T.narration, options: onOff, value: state.narration, onChange: (v) => (voiceBox.hidden = !v) });
        g1.append(el('span', 'seg-label', T.narration), el('span', 'seg-help', T.narrationHelp), narr.el);
        // 2) Ses (kitle sesi) ve 3) Ses sağlayıcısı — yalnızca seslendirme açıkken
        const voiceBox = el('div', 'q-group-set');
        voiceBox.hidden = !state.narration;
        const gv = el('div', 'q-group');
        const voice = segmented({
          label: T.voiceLabel,
          options: T.audiences.map((a) => ({ value: a, label: T.voiceOpt(a), isDefault: a === state.audience })),
          value: state.voiceProfile || state.audience,
        });
        gv.append(el('span', 'seg-label', T.voiceLabel), el('span', 'seg-help', T.voiceHelp), voice.el);
        const gp = el('div', 'q-group');
        const provSlot = el('div', 'q-group');
        const provNotice = el('div');
        gp.append(el('span', 'seg-label', T.providerLabel), el('span', 'seg-help', T.providerHelp), provSlot, provNotice);
        voiceBox.append(gv, gp);
        // 4) Efektler
        const g2 = el('div', 'q-group');
        const sfx = segmented({ label: T.sfx, options: onOff, value: state.sfx });
        g2.append(el('span', 'seg-label', T.sfx), el('span', 'seg-help', T.sfxHelp), sfx.el);
        const info = el('p', 'audio-info', T.audioLoading);
        panel.append(g1, voiceBox, g2, info);
        let sfxAvailable = true;
        let prov = null;
        let provInfo = [];
        const showNotice = (id) => {
          provNotice.textContent = '';
          const p = provInfo.find((x) => x.id === id);
          // Paid provider chosen: cost warning first, then any plan notice (e.g. ElevenLabs free plan credit)
          if (p && p.paid) provNotice.appendChild(callout('warn', 'alert', T.paidTitle, p.costNotice || T.paidDefault));
          if (p && p.notice) provNotice.appendChild(callout('warn', 'alert', null, p.notice));
        };
        loadAudioStatus().then((st) => {
          if (token !== viewToken) return;
          if (!st) {
            info.replaceWith(callout('info', 'volumeOff', T.silentWillTitle, T.audioOffInfo));
            return;
          }
          provInfo = st.providers || [];
          if (st.error) provNotice.appendChild(callout('warn', 'alert', T.providerConfigError, st.error));
          const def = state.ttsProvider || st.provider || 'edge';
          prov = segmented({
            label: T.providerLabel,
            options: provInfo.map((p) => ({ value: p.id, label: T.providerNames[p.id] || p.label, disabled: !p.available, isDefault: p.id === st.provider })),
            value: def,
            onChange: showNotice,
          });
          provSlot.appendChild(prov.el);
          const off = provInfo.filter((p) => !p.available).map((p) => T.providerOff(T.providerNames[p.id] || p.label, p.reason));
          if (off.length) provSlot.appendChild(el('p', 'seg-help', off.join(' ')));
          showNotice(def);
          const parts = [st.sfx.length ? T.sfxReady(st.sfx.length) : T.sfxEmpty];
          if (st.quota) parts.push(T.quotaLeft(st.quota.remaining.toLocaleString('tr')));
          info.textContent = parts.join(' · ');
          if (!st.sfx.length) { sfxAvailable = false; sfx.lock(); g2.querySelector('[data-value="false"]').setAttribute('aria-checked', 'true'); g2.querySelector('[data-value="true"]').setAttribute('aria-checked', 'false'); }
          if (st.quota && st.quota.remaining <= 0) panel.insertBefore(callout('warn', 'volumeOff', T.silentWillTitle, T.quotaOutAudio), info);
        });
        return {
          focus: () => narr.focus(),
          confirm() {
            state.narration = narr.value;
            state.sfx = sfxAvailable && sfx.value;
            state.voiceProfile = voice.value === state.audience ? null : voice.value;
            state.ttsProvider = prov ? prov.value : state.ttsProvider;
            const v = state.voiceProfile || state.audience;
            return `${T.steps.audio}: ${T.audioSummary(state.narration, state.sfx, v, state.ttsProvider ? T.providerNames[state.ttsProvider] : null)}`;
          },
        };
      });
    },

    create() {
      setComposer(false, T.pickAbove);
      question('create', T.askCreate, (panel) => {
        const card = el('div', 'panel');
        const dl = el('dl', 'summary');
        const rows = [
          [T.summary.topic, state.topic],
          state.brief ? [T.summary.brief, T.briefYes] : null,
          [T.summary.audience, state.audience],
          [T.summary.style, state.styleProfileName ? T.studio.usedProfile(state.styleProfileName) : T.styleName(state.style)],
          [T.summary.format, T.formats.find((f) => f.id === state.format).label],
          [T.summary.duration, T.seconds(state.duration)],
          [T.summary.audio, T.audioSummary(state.narration, state.sfx, state.voiceProfile || state.audience, state.ttsProvider ? T.providerNames[state.ttsProvider] : null)],
        ].filter(Boolean);
        for (const [k, v] of rows) dl.append(el('dt', null, k), el('dd', null, v));
        card.appendChild(dl);
        panel.appendChild(card);
        return { confirm() { setTimeout(generate, 0); return null; } };
      });
    },
  };

  function callout(kind, icon, title, text) {
    const c = el('div', `callout callout--${kind}`);
    c.setAttribute('role', kind === 'warn' ? 'alert' : 'note');
    const body = el('div');
    if (title) body.appendChild(el('strong', null, title));
    body.appendChild(el('span', null, text));
    c.append(Icon(icon), body);
    return c;
  }

  async function loadStyleProfiles() {
    try {
      const r = await api('/api/styles');
      // Ölçülmüş referans profiller (V1-V3) ve kullanıcının profilleri; Sade/Sinematik düğmeleri yerleşik profildir
      styleProfiles = r.profiles.filter((p) => !p.builtin || p.reference);
    } catch {}
    return styleProfiles;
  }

  async function loadAudioStatus() {
    try {
      audioStatus = await api('/api/audio/status');
      applyAudioQuota(audioStatus);
      return audioStatus;
    } catch {
      return null;
    }
  }

  // İsteğe bağlı ek bilgi: kullanıcı yazar ya da yapay zekâdan ana noktaları ister (POST /api/topics/expand)
  function briefBox() {
    const wrap = el('div', 'q-group');
    const toggleBtn = btn('btn btn--link', state.brief ? `${T.briefTitle}: ${T.briefYes}` : T.briefToggle, 'note');
    toggleBtn.setAttribute('aria-expanded', 'false');
    const box = el('div', 'panel brief-box');
    box.hidden = true;
    const id = `brief-${viewToken}-${Date.now()}`;
    toggleBtn.setAttribute('aria-controls', id);
    box.id = id;
    const label = el('label', 'seg-label', T.briefLabel);
    label.htmlFor = `${id}-ta`;
    const help = el('p', 'seg-help', T.briefHelp);
    help.id = `${id}-help`;
    const ta = el('textarea');
    ta.id = `${id}-ta`;
    ta.maxLength = 1500;
    ta.rows = 5;
    ta.value = state.brief || '';
    ta.setAttribute('aria-describedby', help.id);
    const acts = el('div', 'actions');
    const suggest = btn('btn btn--ghost', T.briefSuggest, 'sparkle');
    const save = btn('btn btn--primary', T.briefSave);
    const remove = btn('btn btn--link', T.briefRemove);
    remove.hidden = !state.brief;
    acts.append(suggest, save, remove);
    const err = el('p', 'form-error');
    err.setAttribute('role', 'alert');
    box.append(label, help, ta, acts, err);
    wrap.append(toggleBtn, box);
    toggleBtn.addEventListener('click', () => {
      box.hidden = !box.hidden;
      toggleBtn.setAttribute('aria-expanded', String(!box.hidden));
      if (!box.hidden) ta.focus();
    });
    suggest.addEventListener('click', async () => {
      const token = viewToken;
      suggest.disabled = true;
      suggest.setAttribute('aria-busy', 'true');
      suggest.querySelector('span').textContent = T.briefSuggesting;
      err.textContent = '';
      try {
        const r = await api('/api/topics/expand', { topic: state.topic });
        if (token !== viewToken) return;
        ta.value = r.text;
        ta.rows = Math.min(9, r.text.split('\n').length + 1);
        ta.focus();
      } catch (e) {
        if (token === viewToken && !e.silent) err.textContent = e.message;
      } finally {
        suggest.disabled = false;
        suggest.removeAttribute('aria-busy');
        suggest.querySelector('span').textContent = T.briefSuggest;
      }
    });
    save.addEventListener('click', () => {
      const v = ta.value.trim();
      state.brief = v || null;
      box.hidden = true;
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.querySelector('span').textContent = state.brief ? `${T.briefTitle}: ${T.briefYes}` : T.briefToggle;
      remove.hidden = !state.brief;
      if (state.brief) toast(T.briefSaved);
      toggleBtn.focus();
    });
    remove.addEventListener('click', () => { ta.value = ''; save.click(); });
    return wrap;
  }

  // --- İlerleme ---------------------------------------------------------------
  function fmtTime(sec) {
    const s = Math.max(0, Math.round(sec));
    return T.minutes(Math.floor(s / 60), s % 60);
  }
  function progressBox(onCancel) {
    const wrap = el('div', 'indent');
    const card = el('div', 'panel progress-card');
    card.setAttribute('aria-busy', 'true');
    const live = el('p', 'sr-only');
    live.setAttribute('aria-live', 'polite');
    const stages = el('ol', 'stages');
    // Shown stages = the job's own stage list (from the server) + "Tamamlandı"
    const DEFAULT_STAGES = ['script', 'narration', 'sfx', 'render'];
    let shownIds = [];
    let stageDefs = [];
    let stageEls = [];
    const buildStages = (ids) => {
      const list = (ids && ids.length ? ids : DEFAULT_STAGES).filter((id) => T.stages.some((s) => s.id === id));
      const key = [...list, 'done'].join('|');
      if (key === shownIds.join('|')) return;
      shownIds = [...list, 'done'];
      stageDefs = shownIds.map((id) => T.stages.find((s) => s.id === id));
      stages.textContent = '';
      stageEls = stageDefs.map((s) => {
        const li = el('li', 'stage');
        li.append(el('span', 'stage-dot'), el('span', null, s.label));
        stages.appendChild(li);
        return li;
      });
    };
    buildStages(null);
    const bar = el('div', 'progress-bar');
    const fill = el('div', 'progress-fill');
    bar.appendChild(fill);
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', T.progressLabel);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    const meta = el('div', 'progress-meta');
    const elapsed = el('span', null, `${T.elapsed}: 0 sn`);
    const eta = el('span', null, T.etaRough);
    meta.append(elapsed, eta);
    const sk = el('div', 'sk-video');
    sk.setAttribute('aria-hidden', 'true');
    sk.append(el('div', 'skeleton'), el('div', 'skeleton'), el('div', 'skeleton'));
    const actions = el('div', 'actions');
    const cancel = btn('btn btn--ghost btn--sm', T.cancel, 'x');
    cancel.addEventListener('click', async () => {
      cancel.disabled = true;
      cancel.querySelector('span').textContent = T.cancelling;
      const ok = await onCancel();
      if (!ok) { cancel.disabled = false; cancel.querySelector('span').textContent = T.cancel; }
    });
    actions.append(cancel, el('span', 'seg-help', T.progressNote));
    const review = locationReviewBox();
    review.el.hidden = true;
    card.append(stages, bar, meta, review.el, sk, actions, live);
    wrap.appendChild(card);
    const started = Date.now();
    let renderStart = null;
    let lastProgress = 0;
    let lastStage = -1;
    const tick = () => {
      elapsed.textContent = `${T.elapsed}: ${fmtTime((Date.now() - started) / 1000)}`;
      if (renderStart && lastProgress > 0.05) {
        const spent = (Date.now() - renderStart) / 1000;
        eta.textContent = T.eta(fmtTime((spent * (1 - lastProgress)) / lastProgress));
      }
    };
    const timer = setInterval(tick, 1000);
    return {
      el: wrap,
      stop: () => clearInterval(timer),
      update(job) {
        buildStages(job.stages);
        const LAST = shownIds.length - 1; // "Tamamlandı"
        const RENDER = shownIds.indexOf('render');
        const status = job.status === 'audio' ? 'narration' : job.status === 'queued' ? 'render' : job.status;
        const idx = Math.max(0, shownIds.indexOf(status));
        stageEls.forEach((li, i) => {
          li.className = 'stage ' + (i < idx ? 'is-done' : i === idx && idx < LAST ? 'is-current' : '');
          const dot = li.firstChild;
          dot.textContent = '';
          if (i < idx) dot.appendChild(Icon('check'));
          li.lastChild.textContent = stageDefs[i].label;
        });
        if (job.status === 'queued') stageEls[RENDER].lastChild.textContent = T.queued;
        if (job.status === 'render') stageEls[RENDER].lastChild.textContent = `${stageDefs[RENDER].label} · %${job.progress}`;
        const label = job.status === 'queued' ? T.queued : stageDefs[idx].label;
        if (idx !== lastStage) { live.textContent = label; lastStage = idx; }
        if (job.status === 'render') {
          if (!renderStart) renderStart = Date.now();
          lastProgress = job.progress / 100;
        }
        const shown = job.status === 'render' ? 15 + job.progress * 0.85 : job.status === 'queued' ? 15 : job.status === 'done' ? 100 : 4;
        fill.style.width = `${shown}%`;
        fill.classList.toggle('indeterminate', !['render', 'queued', 'done'].includes(job.status));
        bar.setAttribute('aria-valuenow', String(Math.round(shown)));
        review.el.hidden = !(job.status === 'locations' && job.awaitingLocations && job.locations && job.locations.length);
        if (!review.el.hidden) review.render(job);
        tick();
      },
    };
  }

  // Mekân onayı (iş "locations" durumunda beklerken): her mekân için en fazla 2 aday; Onayla, Yeniden çiz ya da
  // not ile yeniden çiz (mekân başına en fazla 3 kez). Tüm mekânlar onaylanınca iş kendiliğinden devam eder.
  function locationReviewBox() {
    const box = el('section', 'loc-review');
    box.setAttribute('aria-label', 'Mekân onayı');
    let shown = '';
    async function act(button, url, body) {
      button.disabled = true;
      try { await api(url, body); shown = ''; } catch (e) { if (!e.silent) toast(e.message, { kind: 'error' }); } finally { button.disabled = false; }
    }
    const render = (job) => {
      const key = JSON.stringify((job.locations || []).map((l) => [l.id, l.status, l.redraws, l.candidates.map((c) => c.svg)]));
      if (key === shown) return; // keep a note being typed
      shown = key;
      box.textContent = '';
      const done = job.locations.filter((l) => l.status === 'approved').length;
      box.append(el('h3', null, `Mekânları onaylayın (${done}/${job.locations.length})`), el('p', 'seg-help', 'Mekânlar bu video için çizildi. Her mekân için bir adayı onaylayın; hepsi onaylanınca video oluşturulur.'));
      for (const l of job.locations) {
        const card = el('div', 'loc-card' + (l.status === 'approved' ? ' is-ok' : ''));
        card.append(el('strong', null, l.name), el('p', 'seg-help', `${l.description || ''} · ${l.lighting}, ${l.time_of_day}`));
        const row = el('div', 'loc-cands');
        l.candidates.forEach((c, i) => {
          const fig = el('figure');
          const img = el('img');
          img.src = c.svg;
          img.alt = `${l.name}: ${l.status === 'approved' ? 'onaylanan çizim' : `aday ${i + 1}`}`;
          img.loading = 'lazy';
          fig.appendChild(img);
          if (l.status !== 'approved') {
            const ok = btn('btn btn--primary btn--sm', `Aday ${i + 1}: Onayla`, 'check');
            ok.addEventListener('click', () => act(ok, `/api/videos/${job.projectId}/locations/${encodeURIComponent(l.id)}/approve`, { candidate: c.k }));
            fig.appendChild(ok);
          }
          row.appendChild(fig);
        });
        card.appendChild(row);
        if (l.status !== 'approved') {
          if (l.redrawsLeft > 0) {
            const note = el('textarea');
            note.rows = 2;
            note.maxLength = 300;
            note.placeholder = 'Not (isteğe bağlı): ör. gece olsun, masada mikroskop olsun';
            note.setAttribute('aria-label', `${l.name} için not`);
            const again = btn('btn btn--ghost btn--sm', 'Yeniden çiz', 'refresh');
            again.addEventListener('click', () => act(again, `/api/videos/${job.projectId}/locations/${encodeURIComponent(l.id)}/redraw`, note.value.trim() ? { note: note.value.trim() } : {}));
            card.append(note, again, el('span', 'seg-help', ` Kalan yeniden çizim hakkı: ${l.redrawsLeft}/${l.maxRedraws}`));
          } else {
            const info = el('p', 'seg-help', `Bu mekân için yeniden çizim hakkı doldu (${l.maxRedraws}/${l.maxRedraws}). Adaylardan birini onaylayın.`);
            info.setAttribute('role', 'status');
            card.appendChild(info);
          }
        }
        box.appendChild(card);
      }
    };
    return { el: box, render };
  }

  const ACTIVE_KEY = 'aktifIs';
  class Cancelled extends Error {}
  // İş bitene kadar durumunu sorar; sonuçta sürüm bilgisini döndürür.
  async function waitForJob(jobId, projectId, topic) {
    sessionStorage.setItem(ACTIVE_KEY, JSON.stringify({ jobId, topic }));
    const pb = progressBox(async () => {
      try { await api(`/api/jobs/${jobId}/cancel`, {}); return true; }
      catch (e) { if (!e.silent) toast(T.cancelFailed, { kind: 'error' }); return false; }
    });
    activeJob = { jobId, projectId, topic, pb };
    add(pb.el);
    renderSidebar();
    renderTopbar();
    try {
      for (;;) {
        let job;
        try {
          job = await api(`/api/jobs/${jobId}`);
        } catch (e) {
          e.detail = `${e.detail || ''}\nİş: ${jobId}`.trim();
          throw e;
        }
        if (!activeJob.projectId && job.projectId) { activeJob.projectId = job.projectId; renderSidebar(); }
        if (job.status === 'cancelled') throw new Cancelled();
        pb.update(job);
        if (job.status === 'done') return job.result;
        if (job.status === 'error') {
          const err = Object.assign(new Error(job.error), { detail: `İş: ${jobId} · durum: error\n${new Date().toLocaleString('tr-TR')}` });
          noteAiLimit(err);
          throw err;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    } finally {
      pb.stop();
      pb.el.remove();
      activeJob = null;
      sessionStorage.removeItem(ACTIVE_KEY);
      renderTopbar();
    }
  }

  // Video bittiğinde: kullanıcı hâlâ o sohbetteyse göster, değilse haber ver.
  async function deliver(v, token) {
    await refreshProjects();
    if (document.hidden) document.title = T.readyTitle(v.title);
    if (token === viewToken) {
      currentId = v.projectId;
      selectedVersion = v.version;
      state.phase = 'done';
      $('chatTitle').textContent = v.title;
      renderSidebar();
      renderTopbar();
      showVideo(v);
      selectVersion(v.version, false);
    } else {
      unseen.add(v.projectId);
      renderSidebar();
      toast(T.readyToast(v.title), { action: { label: T.show, run: () => openProject(v.projectId) } });
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = T.docTitle; });

  async function generate() {
    state.phase = 'busy';
    state.current = 'create';
    renderStepper();
    const token = viewToken;
    const settings = { audience: state.audience, style: state.style, duration: state.duration };
    bot(T.creating);
    setComposer(false, T.pickAbove);
    try {
      const body = { topic: state.topic, duration: state.duration, style: state.style, format: state.format, secondLine: state.secondLine, uiDetails: state.uiDetails, narration: state.narration, sfx: state.sfx, audience: state.audience };
      if (state.brief) body.brief = state.brief;
      // Profil zorunlu: Stil Stüdyosu/ölçülmüş profil seçilmediyse seçilen stilin yerleşik profili gider
      body.styleProfileId = state.styleProfileId || `builtin-${state.style === 'sinematik' ? 'sinematik' : 'sade'}`;
      if (state.narration && state.voiceProfile) body.voiceProfile = state.voiceProfile;
      if (state.narration && state.ttsProvider) body.ttsProvider = state.ttsProvider;
      const job = await api('/api/videos', body);
      const v = await waitForJob(job.jobId, job.projectId, state.topic);
      if (token === viewToken) { state.done.add('create'); state.current = null; renderStepper(); }
      await deliver(v, token);
    } catch (e) {
      if (e.silent) return;
      if (e instanceof Cancelled) {
        toast(T.cancelled);
        if (token === viewToken) { bot(T.cancelled); backToCreate(); }
        return;
      }
      if (token !== viewToken) {
        failedDrafts.unshift({ topic: state.topic, when: new Date().toISOString(), settings, snapshot: snapshot(), error: e });
        renderSidebar();
        toast(e.message, { kind: 'error' });
        return;
      }
      backToCreate(false);
      errorCard(e, () => { activeQ && activeQ.lock(); generate(); });
    }
  }
  function snapshot() {
    return { ...state, done: new Set(state.done) };
  }
  // İptal/hata sonrası: ayarlar korunur, "Oluştur" adımına dönülür (adımlar yeniden düzenlenebilir)
  function backToCreate(askAgain = true) {
    state.phase = 'setup';
    state.done.delete('create');
    state.current = 'create';
    renderStepper();
    if (askAgain) ask('create');
  }
  function reopenDraft(f) {
    setSidebar(false);
    failedDrafts.splice(failedDrafts.indexOf(f), 1);
    startConversation();
    messages.querySelector('.welcome')?.remove();
    state = { ...f.snapshot, done: new Set(f.snapshot.done), phase: 'setup' };
    $('chatTitle').textContent = state.topic;
    user(state.topic);
    renderSidebar();
    backToCreate(false);
    setComposer(false, T.pickAbove);
    errorCard(f.error, () => generate());
  }

  // opts.history: geçmişten yükleniyor; opts.latest: projenin son sürümü (değişiklik kutusu yalnızca onda)
  function showVideo(v, opts = {}) {
    const latest = opts.latest !== false;
    if (!opts.history) {
      bot(v.version === 1 ? T.ready : T.readyVersion(v.version), 'bot', Date.now());
    } else if (v.version > 1) {
      add(el('div', 'divider', T.versionLong(v.version)));
    }
    const d = v.design || { style: 'sade', format: 'dikey' };
    const b = block();
    const shape = T.formatCardClass(d.format);
    const card = el('article', 'video-card' + (shape ? ` ${shape}` : ''));
    card.dataset.version = String(v.version);
    card.setAttribute('aria-label', T.videoLabel(v.title, v.version));
    const head = el('div', 'vhead');
    head.append(el('h3', 'vtitle', v.title), el('span', 'badge badge--accent', T.versionTag(v.version)));
    card.appendChild(head);

    const player = el('div', 'player');
    const sk = el('div', 'skeleton');
    sk.setAttribute('aria-hidden', 'true');
    const video = el('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('aria-label', T.videoLabel(v.title, v.version));
    const done = () => sk.remove();
    video.addEventListener('loadeddata', done, { once: true });
    video.addEventListener('error', done, { once: true });
    video.src = `${v.videoUrl}#t=0.01`; // ilk kare kapak görseli olur
    player.append(video, sk);
    card.appendChild(player);

    const tags = el('ul', 'tags');
    tags.setAttribute('aria-label', 'Video bilgileri');
    const tagList = [v.audience, T.styleName(d.style), T.formatName(d.format), T.secShort(v.duration), T.sceneCount(v.script.scenes.length)];
    if (v.audio) {
      tagList.push(v.audio.narration ? T.voiced : T.silent);
      const fx = v.audio.sfx.filter(Boolean).length;
      if (fx) tagList.push(T.fxCount(fx));
    }
    if (v.styleProfile) tagList.push(T.studio.usedProfile(v.styleProfile.name));
    tagList.forEach((t) => tags.appendChild(el('li', 'badge', t)));
    card.appendChild(tags);

    // Ses uyarıları: seslendirme istendi ama servis çalışmadıysa "sessiz üretildi" bilgi kartı
    const warnings = v.warnings || [];
    const silentFallback = v.audio && !v.audio.narration && d.narration !== false && warnings.length;
    if (silentFallback) card.appendChild(callout('info', 'volumeOff', T.silentInfoTitle, warnings.join(' ')));
    else warnings.forEach((w) => card.appendChild(callout('warn', 'alert', null, w)));

    const actions = el('div', 'actions');
    const dl = el('a', 'btn btn--primary');
    dl.append(Icon('download'), el('span', null, T.download));
    dl.href = v.downloadUrl;
    dl.setAttribute('download', v.fileName);
    dl.setAttribute('aria-label', `${T.download} (${T.versionTag(v.version)})`);
    actions.appendChild(dl);
    // Older version: bring it back as the newest version (no file is deleted, nothing is re-rendered)
    if (!latest) {
      const back = btn('btn btn--ghost', T.restoreVersion(v.version), 'refresh');
      back.addEventListener('click', async () => {
        if (activeJob) { toast(T.busyFirst); return; }
        back.disabled = true;
        const token = viewToken;
        try {
          const nv = await api(`/api/videos/${v.projectId}/versions/${v.version}/restore`, {});
          toast(T.restored(v.version, nv.version));
          await deliver(nv, token);
        } catch (e) {
          back.disabled = false;
          toast(e.message, { kind: 'error' });
        }
      });
      actions.appendChild(back);
    }
    card.appendChild(actions);
    if (v.restoredFrom) card.appendChild(el('p', 'seg-help', T.restoredNote(v.restoredFrom)));
    else if (v.changes && v.version > 1) card.appendChild(el('p', 'seg-help', T.changedNote(v.changes.scenes.length, v.script.scenes.length)));
    card.appendChild(scriptPanel(v));
    if (latest) card.appendChild(revisionForm(v));
    card.addEventListener('focusin', () => { if (selectedVersion !== v.version && currentId === v.projectId) selectVersion(v.version, false); });
    b.appendChild(card);
    scrollDown();
    if (!opts.history) setComposer(false, T.useRevisionBox);
  }

  function scriptPanel(v) {
    const det = el('details', 'disclosure script');
    const sum = el('summary');
    sum.append(Icon('chevronRight'), document.createTextNode(T.scriptShow));
    det.appendChild(sum);
    const ol = el('ol');
    for (const s of v.script.scenes) {
      const li = el('li');
      li.append(document.createTextNode(s.text), el('span', 'sec', `${(Math.round(s.seconds * 10) / 10).toLocaleString('tr')} sn`));
      if (s.note) li.appendChild(el('span', 'note', s.note));
      ol.appendChild(li);
    }
    det.appendChild(ol);
    const copy = btn('btn btn--ghost btn--sm', T.copyText, 'copy');
    copy.addEventListener('click', async () => {
      const text = [v.title, '', ...v.script.scenes.map((s) => s.text), ...(v.audio && v.audio.credit ? ['', v.audio.credit] : [])].join('\n');
      try { await navigator.clipboard.writeText(text); toast(T.copied); }
      catch { toast(T.copyFailed, { kind: 'error' }); }
    });
    det.appendChild(copy);
    return det;
  }

  // Yeni sürüm isteği (POST /api/videos/:id/revisions). "Yeniden üret" de bunu sabit bir istekle kullanır.
  async function requestRevision(v, text, ui = {}) {
    if (activeJob) { toast(T.busyFirst); return false; }
    const token = viewToken;
    ui.lock && ui.lock();
    $('regenBtn').disabled = true;
    user(text);
    bot(T.revising);
    try {
      const job = await api(`/api/videos/${v.projectId}/revisions`, { request: text });
      const nv = await waitForJob(job.jobId, v.projectId, v.topic);
      if (token === viewToken) ui.done && ui.done();
      await deliver(nv, token);
      return true;
    } catch (e) {
      ui.unlock && ui.unlock();
      renderTopbar();
      if (e.silent) return false;
      if (e instanceof Cancelled) {
        toast(T.cancelled);
        if (token === viewToken) bot(T.cancelled);
        return false;
      }
      if (token !== viewToken) toast(e.message, { kind: 'error' });
      else errorCard(e, () => requestRevision(v, text, ui));
      return false;
    }
  }

  function revisionForm(v) {
    const rev = el('form', 'revise');
    const id = `rev-${v.projectId}-${v.version}`;
    const label = el('label', null, T.revTitle);
    label.htmlFor = id;
    const ta = el('textarea');
    ta.id = id;
    ta.maxLength = 500;
    ta.rows = 2;
    ta.placeholder = T.revPlaceholder;
    const hint = el('span', 'seg-help', T.revHint);
    hint.id = `${id}-hint`;
    ta.setAttribute('aria-describedby', hint.id);
    const chips = el('div', 'chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', T.revSuggestions);
    for (const c of T.revChips) {
      const b = el('button', 'chip', c);
      b.type = 'button';
      b.addEventListener('click', () => {
        const cur = ta.value.trim();
        ta.value = cur ? `${cur}, ${c.toLocaleLowerCase('tr')}` : c;
        ta.focus();
      });
      chips.appendChild(b);
    }
    const send = btn('btn btn--primary', T.revSend, 'send');
    send.type = 'submit';
    const acts = el('div', 'actions');
    acts.append(send, hint);
    rev.append(label, ta, chips, acts);
    const setDisabled = (on) => { send.disabled = on; ta.disabled = on; chips.querySelectorAll('button').forEach((x) => (x.disabled = on)); };
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); rev.requestSubmit(); }
    });
    rev.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = ta.value.trim();
      if (!text) { ta.focus(); return; }
      requestRevision(v, text, { lock: () => setDisabled(true), unlock: () => setDisabled(false), done: () => rev.remove() });
    });
    return rev;
  }

  // Sayfa yenilendiyse yarım kalan işi takip etmeye devam eder.
  async function resumeActiveJob() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(ACTIVE_KEY)); } catch {}
    if (!saved || !saved.jobId) return false;
    currentId = null;
    clearView(saved.topic || T.status.busy);
    state = { ...freshState(), phase: 'busy', topic: saved.topic || '', current: 'create', done: new Set(STEP_ORDER.slice(0, 6)) };
    renderTopbar();
    renderStepper();
    const token = viewToken;
    bot(T.stillPreparing);
    setComposer(false, T.pickAbove);
    try {
      await deliver(await waitForJob(saved.jobId, null, saved.topic), token);
    } catch (e) {
      if (e.silent) return true;
      startConversation();
      if (e instanceof Cancelled) bot(T.cancelled);
      else errorCard(e);
    }
    return true;
  }

  // --- Yazma kutusu ----------------------------------------------------------
  function setComposer(enabled, placeholder) {
    input.disabled = !enabled;
    if (placeholder) input.placeholder = placeholder;
    onInput();
    if (enabled) input.focus();
  }
  function autoGrow() {
    input.style.height = 'auto';
    const lh = parseFloat(getComputedStyle(input).lineHeight) || 22;
    const max = lh * 4 + 20; // en fazla 4 satır
    input.style.height = `${Math.min(input.scrollHeight, max)}px`;
  }
  function onInput() {
    const n = input.value.length;
    const c = $('counter');
    c.textContent = `${n}/${MAX_TOPIC}`;
    c.classList.toggle('is-warn', n >= WARN_AT && n < MAX_TOPIC);
    c.classList.toggle('is-max', n >= MAX_TOPIC);
    sendBtn.disabled = input.disabled || !input.value.trim();
    autoGrow();
  }
  composer.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (state.phase !== 'setup' || state.current !== 'topic' || input.disabled) return;
    const text = input.value.trim();
    if (!text) return;
    if (text.length > MAX_TOPIC) { toast(T.tooLong, { kind: 'error' }); return; }
    const changed = state.topic && state.topic !== text;
    state.topic = text;
    if (changed) state.brief = null; // konu değiştiyse eski ek bilgi geçersiz
    input.value = '';
    messages.querySelector('.welcome')?.remove();
    $('chatTitle').textContent = text;
    user(text);
    state.done.add('topic');
    goNext();
  });
  input.addEventListener('input', onInput);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); composer.requestSubmit(); }
  });

  function newVideo() {
    setSidebar(false);
    if (!canLeaveStudio()) return;
    startConversation();
  }
  $('newBtn').addEventListener('click', newVideo);
  $('studioBtn').addEventListener('click', openStudio);
  window.addEventListener('beforeunload', (ev) => {
    if (window.Studio && window.Studio.isDirty()) { ev.preventDefault(); ev.returnValue = ''; }
  });
  $('newBtnMobile').addEventListener('click', newVideo);
  $('deleteCurrent').addEventListener('click', () => currentId && deleteProject(currentId));
  $('regenBtn').addEventListener('click', () => {
    const p = currentProject();
    if (p && p.versions.length) requestRevision(p.versions.at(-1), T.regenerateRequest, {
      lock: () => messages.querySelectorAll('.revise button, .revise textarea').forEach((x) => (x.disabled = true)),
      unlock: () => messages.querySelectorAll('.revise button, .revise textarea').forEach((x) => (x.disabled = false)),
      done: () => messages.querySelectorAll('.revise').forEach((x) => x.remove()),
    });
  });
  $('openSide').addEventListener('click', () => setSidebar(true));
  $('closeSide').addEventListener('click', () => setSidebar(false));
  $('scrim').addEventListener('click', () => setSidebar(false));
  $('searchInput').addEventListener('input', renderSidebar);
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && $('sidebar').classList.contains('open')) setSidebar(false);
  });

  // --- Giriş ----------------------------------------------------------------
  function showLogin(msg) {
    $('appView').hidden = true;
    $('loginView').hidden = false;
    $('loginError').textContent = msg || '';
    requestAnimationFrame(() => $('username').focus());
  }
  function showChat({ user: name, areas }) {
    if (areas && location.pathname.startsWith('/klasik')) { location.replace('/'); return; } // kısıtlı kullanıcının bölümleri yalnızca yeni panelde var
    me = name;
    $('loginView').hidden = true;
    $('appView').hidden = false;
    $('whoName').textContent = name;
    $('whoInitial').textContent = name[0] || '?';
    if (messages.childElementCount) return;
    renderSidebar(); // iskelet
    loadAudioStatus();
    refreshProjects().then(async () => {
      if (!(await resumeActiveJob())) startConversation();
    });
  }

  $('pwToggle').addEventListener('click', () => {
    const pw = $('password');
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    const b = $('pwToggle');
    b.setAttribute('aria-pressed', String(show));
    b.setAttribute('aria-label', show ? T.hidePassword : T.showPassword);
    b.textContent = '';
    b.appendChild(Icon(show ? 'eyeOff' : 'eye'));
  });
  $('loginForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const b = $('loginBtn');
    $('loginError').textContent = '';
    for (const i of [f.username, f.password]) i.removeAttribute('aria-invalid');
    const missing = [f.username, f.password].filter((i) => !i.value.trim());
    if (missing.length) {
      missing.forEach((i) => i.setAttribute('aria-invalid', 'true'));
      $('loginError').textContent = `${missing.map((i) => (i === f.username ? T.username : T.password)).join(' ve ')} boş bırakılamaz.`;
      missing[0].focus();
      return;
    }
    b.disabled = true;
    b.textContent = T.loggingIn;
    try {
      const d = await api('/api/login', { username: f.username.value, password: f.password.value });
      f.password.value = '';
      showChat(d);
    } catch (e) {
      $('loginError').textContent = e.message;
      f.password.setAttribute('aria-invalid', 'true');
      f.password.focus();
    } finally {
      b.disabled = false;
      b.textContent = T.loginBtn;
    }
  });
  $('logoutBtn').addEventListener('click', async () => {
    try { await api('/api/logout', {}); } catch {}
    messages.textContent = '';
    projects = [];
    projectsLoaded = false;
    showLogin();
  });

  // Stil Stüdyosu (studio.js) ortak yardımcıları buradan kullanır
  window.App = { el, btn, iconBtn, toast, api, callout, fmtTime, reduceMotion, setBanner, onProfilesChanged: loadStyleProfiles };

  hydrateTexts();
  hydrateIcons();
  document.title = T.docTitle;
  fetch('/api/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d ? showChat(d) : showLogin()))
    .catch(() => showLogin());
})();
