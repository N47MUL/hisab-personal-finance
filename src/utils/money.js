/**
 * Decimal-safe monetary utilities using integer minor units (poisha).
 * 1 BDT (৳) = 100 poisha.
 * Zero floating-point arithmetic is used in financial calculations.
 */

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

/**
 * Convert Latin digits to Bengali digits.
 * @param {string} str
 * @returns {string}
 */
export function toBengaliDigits(str) {
  return String(str).replace(/[0-9]/g, (d) => BENGALI_DIGITS[Number(d)]);
}

/**
 * Convert Bengali digits (if typed by user) to Latin digits.
 * @param {string} str
 * @returns {string}
 */
export function toLatinDigits(str) {
  return String(str).replace(/[০-৯]/g, (d) => String(BENGALI_DIGITS.indexOf(d)));
}

/**
 * Safely parse a user-entered Taka string or number into integer poisha.
 * Throws if invalid, NaN, or exceeds safe integer bounds.
 * @param {string|number} value
 * @param {{ allowZero?: boolean, allowNegative?: boolean }} [options]
 * @returns {number} integer poisha
 */
export function toPoisha(value, options = {}) {
  const { allowZero = false, allowNegative = false } = options;
  if (value === null || value === undefined || value === '') {
    throw new Error('Amount is required');
  }
  const raw = toLatinDigits(String(value)).replace(/[,৳\s]/g, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    throw new Error('Invalid amount format');
  }
  const negative = raw.startsWith('-');
  if (negative && !allowNegative) {
    throw new Error('Amount cannot be negative');
  }
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  if (fracPart.length > 2) {
    throw new Error('Maximum 2 decimal places allowed');
  }
  const paddedFrac = fracPart.padEnd(2, '0');
  const poisha = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(poisha)) {
    throw new Error('Amount is too large');
  }
  const signed = negative ? -poisha : poisha;
  if (!allowZero && signed === 0) {
    throw new Error('Amount must be greater than zero');
  }
  return signed;
}

/**
 * Convert integer poisha to a plain decimal string suitable for numeric inputs (e.g. "1250.50" or "1250").
 * @param {number} poisha
 * @returns {string}
 */
export function poishaToInputString(poisha) {
  if (!Number.isInteger(poisha)) {
    throw new Error('Poisha value must be an integer');
  }
  const neg = poisha < 0;
  const abs = Math.abs(poisha);
  const taka = Math.floor(abs / 100);
  const rem = abs % 100;
  const base = rem === 0 ? String(taka) : `${taka}.${String(rem).padStart(2, '0')}`;
  return neg ? `-${base}` : base;
}

/**
 * Format an integer Taka part using South Asian (Bangladeshi) comma grouping:
 * e.g. 1234567 -> "12,34,567"
 * @param {number} takaInt non-negative integer
 * @returns {string}
 */
export function formatIndianGrouping(takaInt) {
  const s = String(takaInt);
  if (s.length <= 3) return s;
  const lastThree = s.slice(-3);
  const rest = s.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

/**
 * Format integer poisha as Bangladeshi Taka (৳).
 * @param {number} poisha
 * @param {{ lang?: 'en'|'bn', showSign?: boolean, compact?: boolean }} [options]
 * @returns {string}
 */
export function formatBDT(poisha, options = {}) {
  const { lang = 'en', showSign = false, compact = false } = options;
  const safe = Number.isInteger(poisha) ? poisha : Math.round(Number(poisha) || 0);
  const isNeg = safe < 0;
  const abs = Math.abs(safe);
  const taka = Math.floor(abs / 100);
  const rem = abs % 100;

  let formatted;
  if (compact && taka >= 100000) {
    // Lakh / Crore compact formatting for charts
    if (taka >= 10000000) {
      const cr = (abs / 1000000000).toFixed(1).replace(/\.0$/, '');
      formatted = `${cr}${lang === 'bn' ? ' কোটি' : 'Cr'}`;
    } else {
      const lk = (abs / 10000000).toFixed(1).replace(/\.0$/, '');
      formatted = `${lk}${lang === 'bn' ? ' লাখ' : 'L'}`;
    }
  } else if (compact && taka >= 1000) {
    const k = (abs / 100000).toFixed(1).replace(/\.0$/, '');
    formatted = `${k}k`;
  } else {
    const takaStr = formatIndianGrouping(taka);
    formatted = rem === 0 ? takaStr : `${takaStr}.${String(rem).padStart(2, '0')}`;
  }

  let sign = '';
  if (isNeg) sign = '-';
  else if (showSign && safe > 0) sign = '+';

  const result = `${sign}৳${formatted}`;
  return lang === 'bn' ? toBengaliDigits(result) : result;
}
