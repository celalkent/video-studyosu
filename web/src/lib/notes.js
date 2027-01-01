import yamalar from '../../../yamalar.json';

// Patch notes shipped with this version, newest first. The newest entry is the installed version.
export const NOTES = yamalar;
export const VERSION = yamalar[0].surum;
export const KINDS = ['yeni', 'iyilestirme', 'duzeltme'];

const KEY = 'studio-notes-seen';
const read = () => { try { return localStorage.getItem(KEY); } catch { return VERSION; } };
// Browser used before this page existed: everything after 1.1.0 is new to it. First use ever: nothing is "new".
const usedBefore = (() => { try { return !!localStorage.getItem('studio-ui'); } catch { return false; } })();
const num = (v) => v.split('.').reduce((n, x) => n * 10_000 + Number(x), 0);

// The desktop window starts with an empty storage; after an update the tray app passes the old version (?onceki=1.2.0)
const before = /^\d+\.\d+\.\d+$/.exec(new URLSearchParams(window.location.search).get('onceki') || '')?.[0];

export const seenVersion = () => read() || before || (usedBefore ? '1.1.0' : VERSION);
export const isNew = (v, seen) => num(v) > num(seen);
export const hasUnseen = () => isNew(VERSION, seenVersion());
export const markSeen = () => { try { localStorage.setItem(KEY, VERSION); } catch { /* storage unavailable */ } };
