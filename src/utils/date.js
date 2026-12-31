/**
 * Date & time helpers with consistent local YYYY-MM-DD and HH:MM storage.
 */

import { toBengaliDigits } from './money.js';

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function nowTimeHHMM(now = new Date()) {
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

export function parseISODate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toTimestamp(dateStr, timeStr = '00:00') {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh = 0, mm = 0] = (timeStr || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

export function monthRange(year, month1Based) {
  const start = `${year}-${pad2(month1Based)}-01`;
  const lastDay = new Date(year, month1Based, 0).getDate();
  const end = `${year}-${pad2(month1Based)}-${pad2(lastDay)}`;
  return { start, end, daysInMonth: lastDay };
}

export function prevMonth(year, month1Based) {
  if (month1Based === 1) return { year: year - 1, month: 12 };
  return { year, month: month1Based - 1 };
}

export function weekRange(dateStr, firstDayOfWeek = 6) {
  // firstDayOfWeek: 0=Sun, 1=Mon, 6=Sat (Bangladesh default)
  const d = parseISODate(dateStr);
  const day = d.getDay();
  const diff = (day - firstDayOfWeek + 7) % 7;
  const startD = new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff);
  const endD = new Date(startD.getFullYear(), startD.getMonth(), startD.getDate() + 6);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(startD.getFullYear(), startD.getMonth(), startD.getDate() + i);
    days.push(todayISO(cur));
  }
  return { start: todayISO(startD), end: todayISO(endD), days };
}

export function yearRange(year) {
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_FULL_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_BN = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
const MONTHS_FULL_BN = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

const DAYS_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_SHORT_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];

export function getMonthName(month1Based, lang = 'en', short = false) {
  const idx = month1Based - 1;
  if (lang === 'bn') return short ? MONTHS_BN[idx] : MONTHS_FULL_BN[idx];
  return short ? MONTHS_EN[idx] : MONTHS_FULL_EN[idx];
}

export function getDayShortNames(lang = 'en', firstDayOfWeek = 6) {
  const base = lang === 'bn' ? DAYS_SHORT_BN : DAYS_SHORT_EN;
  const result = [];
  for (let i = 0; i < 7; i++) {
    result.push(base[(firstDayOfWeek + i) % 7]);
  }
  return result;
}

export function formatDisplayDate(dateStr, format = 'DD MMM YYYY', lang = 'en') {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  let out;
  if (format === 'YYYY-MM-DD') {
    out = `${y}-${pad2(m)}-${pad2(d)}`;
  } else if (format === 'DD/MM/YYYY') {
    out = `${pad2(d)}/${pad2(m)}/${y}`;
  } else if (format === 'MM/DD/YYYY') {
    out = `${pad2(m)}/${pad2(d)}/${y}`;
  } else {
    out = `${pad2(d)} ${getMonthName(m, lang, true)} ${y}`;
  }
  return lang === 'bn' ? toBengaliDigits(out) : out;
}

export function formatDisplayTime(timeStr, lang = 'en') {
  if (!timeStr) return '';
  const [hh, mm] = timeStr.split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return timeStr;
  const period = hh >= 12 ? (lang === 'bn' ? 'অপরাহ্ণ' : 'PM') : (lang === 'bn' ? 'পূর্বাহ্ণ' : 'AM');
  const h12 = hh % 12 || 12;
  const out = `${h12}:${pad2(mm)} ${period}`;
  return lang === 'bn' ? toBengaliDigits(out) : out;
}
