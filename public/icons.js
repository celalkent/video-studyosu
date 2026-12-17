// Tek kaynaklı çizgi simge seti: 24×24 ızgara, 2 px çizgi, yuvarlak uçlar (Lucide çizgi stiliyle uyumlu, el ile çizildi).
// Kullanım: Icon('plus') bir <svg> döndürür. HTML'de <i data-icon="plus"></i> yazılırsa açılışta doldurulur.
(() => {
  const P = {
    brand: ['M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M3 9l1.5-4.5h15L21 9', 'M7.5 4.5L9 9M12.5 4.5L14 9', '#M10 12.5v5l4.5-2.5z'],
    plus: ['M12 5v14', 'M5 12h14'],
    search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
    menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
    x: ['M6 6l12 12', 'M18 6L6 18'],
    send: ['M5 12h14', 'M13 6l6 6-6 6'],
    download: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
    refresh: ['M20 11a8 8 0 0 0-14.6-4.5L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.6 4.5L20 16', 'M20 20v-4h-4'],
    trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6', 'M14 11v6'],
    check: ['M5 12.5l4.5 4.5L19 7.5'],
    chevronRight: ['M9 6l6 6-6 6'],
    chevronDown: ['M6 9l6 6 6-6'],
    alert: ['M12 3l9.5 17h-19z', 'M12 10v4', 'M12 17.5v.01'],
    alertCircle: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 8v4.5', 'M12 16v.01'],
    info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5', 'M12 8v.01'],
    volumeOff: ['M4 9h4l5-4v14l-5-4H4z', 'M17 9.5l5 5', 'M22 9.5l-5 5'],
    eye: ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
    eyeOff: ['M3 3l18 18', 'M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8', 'M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'],
    logout: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 8l-4 4 4 4', 'M6 12h10'],
    copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
    sparkle: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z', 'M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z'],
    note: ['M5 4h14v16H5z', 'M9 9h6', 'M9 13h6', 'M9 17h3'],
    film: ['M4 4h16v16H4z', 'M8 4v16', 'M16 4v16', 'M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4'],
    more: ['M5 12v.01', 'M12 12v.01', 'M19 12v.01'],
    palette: ['M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.3 0-1 .8-1.9 1.9-1.9H17a4 4 0 0 0 4-4c0-4.2-4-7.6-9-7.6z', 'M7.5 11.5v.01', 'M10 7.5v.01', 'M14.5 7.5v.01', 'M17 11v.01'],
    upload: ['M12 16V5', 'M7 9.5L12 5l5 4.5', 'M5 20h14'],
    link: ['M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2', 'M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2'],
    pencil: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  };
  const NS = 'http://www.w3.org/2000/svg';
  function Icon(name, cls) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.setAttribute('class', 'ic' + (cls ? ` ${cls}` : ''));
    for (const raw of P[name] || []) {
      const p = document.createElementNS(NS, 'path');
      // "#" ile başlayan yol dolgulu çizilir (oynat üçgeni gibi)
      if (raw[0] === '#') { p.setAttribute('d', raw.slice(1)); p.setAttribute('class', 'fill'); }
      else p.setAttribute('d', raw);
      s.appendChild(p);
    }
    return s;
  }
  window.Icon = Icon;
  window.hydrateIcons = (root = document) => {
    root.querySelectorAll('i[data-icon]').forEach((i) => i.replaceWith(Icon(i.dataset.icon, i.className)));
  };
})();
