export function formatINR(paise = 0) {
  const abs = Math.abs(paise);
  const text = (abs / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${paise < 0 ? '-' : ''}₹${text}`;
}

/** Rupee text to integer paise without floating point. Returns null when it is not a valid amount. */
export function toPaise(text) {
  const match = String(text ?? '').replace(/,/g, '').trim().match(/^(\d*)(?:\.(\d{0,2}))?$/);
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] || 0) * 100 + Number((match[2] || '').padEnd(2, '0'));
}

export const toRupees = (paise) => (paise ? (paise / 100).toFixed(2).replace(/\.00$/, '') : '');

export const longDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function dateInput(d = new Date()) {
  const date = new Date(d);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const newId = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;

/** Shrinks an image in the browser so avatars and group pictures stay small. */
export function resizeImage(file, size = 256) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('That file is not a readable image.'));
    img.src = url;
  });
}

export const CATEGORIES = ['Food', 'Travel', 'Accommodation', 'Shopping', 'Groceries', 'Entertainment', 'Transport', 'Utilities', 'Other'];
export const CATEGORY_EMOJI = { Food: '🍽️', Travel: '✈️', Accommodation: '🏨', Shopping: '🛍️', Groceries: '🛒', Entertainment: '🎬', Transport: '🛵', Utilities: '💡', Other: '🧾' };
