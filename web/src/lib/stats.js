// Production statistics computed from the user's projects (GET /api/videos). Every rendered version counts as one production.
import { FORMATS, AUDIENCES } from './options';
import { t, locale } from '../i18n';

const monthLabel = (d) => new Intl.DateTimeFormat(locale(), { month: 'short' }).format(d);

export function computeStats(projects, now = new Date()) {
  const versions = projects.flatMap((p) => p.versions.map((v) => ({ p, v })));
  const seconds = versions.reduce((s, { p }) => s + (p.duration || 0), 0);
  const since = (days) => versions.filter(({ v }) => v.createdAt && now - new Date(v.createdAt) <= days * 86400000).length;

  // Last 6 calendar months, oldest first
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: monthLabel(d), year: d.getFullYear(), count: 0 });
  }
  for (const { v } of versions) {
    if (!v.createdAt) continue;
    const d = new Date(v.createdAt);
    const m = months.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`);
    if (m) m.count++;
  }

  const tally = (list, keyOf) => list.map((o) => ({ ...o, count: keyOf(o) })).sort((a, b) => b.count - a.count);
  const byFormat = tally(FORMATS, (f) => projects.filter((p) => ((p.versions.at(-1)?.design?.format) || 'dikey') === f.value).length);
  const byAudience = tally(AUDIENCES, (a) => projects.filter((p) => p.audience === a.value).length);
  const byDuration = [15, 30, 45, 60].map((d) => ({ value: d, label: t('units.sec', { n: d }), count: projects.filter((p) => p.duration === d).length }));

  return {
    projects: projects.length,
    productions: versions.length,
    seconds,
    revisions: Math.max(0, versions.length - projects.length),
    last7: since(7),
    last30: since(30),
    months, byFormat, byAudience, byDuration,
  };
}

export const fmtMinutes = (sec) => (sec < 60 ? t('units.sec', { n: sec }) : sec % 60 ? t('units.minSec', { m: Math.floor(sec / 60), s: sec % 60 }) : t('units.min', { n: Math.floor(sec / 60) }));

// Home page numbers over the videos of every style (GET /api/library)
export function libraryStats(videos, now = Date.now()) {
  const since = (days) => videos.filter((v) => Date.parse(v.bitti) > now - days * 86_400_000).length;
  const state = (d) => videos.filter((v) => v.durum === d).length;
  return { total: videos.length, published: state('yayinda'), queued: state('sirada'), seconds: videos.reduce((n, v) => n + (v.sure || 0), 0), last7: since(7), last30: since(30) };
}
