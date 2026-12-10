// All money is an integer number of paise. Rupees only exist as formatted strings.

export function formatINR(paise) {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100).toLocaleString('en-IN');
  const rest = abs % 100;
  return `${sign}₹${rupees}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** "1,200", "1200.50" -> paise, without floating point arithmetic. Returns null if invalid. */
export function parseRupees(text) {
  const match = String(text).replace(/,/g, '').trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
}
