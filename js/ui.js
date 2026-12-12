// أدوات مشتركة: تنسيق، تواريخ، نوافذ، أيقونات
import { CONFIG } from './config.js';

export const h = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const num = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const money = (n, cls = '') => `<span class="n ${cls}">${num(n)}</span><small class="cur"> ${h(CONFIG.CURRENCY)}</small>`;
export const sum = (arr, f) => arr.reduce((a, x) => a + Number(f(x) || 0), 0);
export const uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- التواريخ ----------
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const pad = n => String(n).padStart(2, '0');
export const todayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
export const monthOf = s => (s || '').slice(0, 7) + '-01';
export const monthLabel = k => { const [y, m] = k.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
export function addMonths(k, n) {
  let [y, m] = k.split('-').map(Number); m += n;
  while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; }
  return `${y}-${pad(m)}-01`;
}
const parse = s => s.length > 10 ? new Date(s) : new Date(s + 'T00:00:00');
export function fmtDate(s) {
  if (!s) return '';
  const d = parse(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}` + (d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '');
}
export function fmtTime(s) {
  const d = new Date(s); let hr = d.getHours(); const pm = hr >= 12; hr = hr % 12 || 12;
  return `${hr}:${pad(d.getMinutes())} ${pm ? 'م' : 'ص'}`;
}
export function timeAgo(s) {
  const mins = Math.round((Date.now() - new Date(s)) / 60000);
  if (mins < 1) return 'دلوقتي';
  if (mins < 60) return `من ${mins} دقيقة`;
  if (mins < 60 * 24) return `من ${Math.round(mins / 60)} ساعة`;
  if (mins < 60 * 24 * 2) return 'امبارح';
  return fmtDate(s);
}

// ---------- واتساب ----------
export function waPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = CONFIG.COUNTRY_CODE + d.slice(1);
  return d;
}
export const waLink = (phone, text) => `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(text)}`;

// ---------- صور ----------
export function compressImage(file, max = 1100, q = 0.72) {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('الصورة دي مش مقروءة')); };
    img.src = url;
  });
}
export const safeImg = s => typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '';

// ---------- رسائل ونوافذ ----------
export function toast(msg, bad = false) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(t._t); t._t = setTimeout(() => (t.className = ''), 2800);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('اتنسخ'); }
  catch { toast('النسخ مش متاح هنا — علّم على الكلام وانسخه بإيدك', true); }
}

let open = null;
export function closeSheet() { if (open) { open.remove(); open = null; document.body.classList.remove('locked'); } }

// نافذة من تحت فيها فورم. onSubmit بيستلم القيم؛ لو رجّع false النافذة تفضل مفتوحة
export function sheet(title, body, { onSubmit, submit = 'حفظ', extra = '', wide = false } = {}) {
  closeSheet();
  const wrap = document.createElement('div');
  wrap.className = 'scrim';
  wrap.innerHTML = `<form class="sheet${wide ? ' wide' : ''}" novalidate>
    <header><h2>${h(title)}</h2><button type="button" class="icon-btn" data-close aria-label="قفل">${icon('x')}</button></header>
    <div class="sheet-body">${body}</div>
    ${onSubmit ? `<footer>${extra}<button class="btn primary" type="submit">${h(submit)}</button></footer>` : ''}
  </form>`;
  document.body.append(wrap); document.body.classList.add('locked'); open = wrap;
  const form = wrap.querySelector('form');
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) closeSheet(); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!onSubmit) return;
    for (const el of form.querySelectorAll('[required]')) {
      if (!String(el.value).trim()) { el.focus(); toast('كمّل البيانات المطلوبة', true); return; }
    }
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const vals = Object.fromEntries(new FormData(form));
      const r = await onSubmit(vals, form);
      if (r !== false) closeSheet();
    } catch (err) { toast(errText(err), true); }
    finally { btn.disabled = false; }
  });
  setTimeout(() => form.querySelector('input:not([type=hidden]),textarea,select')?.focus({ preventScroll: true }), 60);
  return form;
}

// بديل confirm()
export function ask(text, ok = 'أيوه', danger = true) {
  return new Promise(res => {
    sheet('متأكد؟', `<p class="ask">${h(text)}</p>`, {
      submit: ok, onSubmit: () => { res(true); },
      extra: `<button type="button" class="btn ghost" data-close>لأ</button>`,
    });
    const w = open; if (danger) w.querySelector('[type=submit]').classList.add('danger');
    w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-close]')) res(false); });
  });
}

export function errText(err) {
  const m = String(err?.message || err || '');
  if (/Invalid login/i.test(m)) return 'الإيميل أو الباسورد غلط';
  if (/already registered/i.test(m)) return 'الإيميل ده عامل حساب قبل كده — سجّل دخول';
  if (/Password should be/i.test(m)) return 'الباسورد لازم يكون 6 حروف أو أرقام على الأقل';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'مفيش نت — جرّب تاني';
  if (/row-level security/i.test(m)) return 'مش مسموح لك تعمل كده';
  if (/duplicate key/i.test(m)) return 'الحاجة دي متسجلة قبل كده';
  return m || 'حصلت مشكلة';
}

// ---------- أيقونات (خط 1.8) ----------
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  money: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><path d="M2.5 10h19"/><path d="M16 15h2.5"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 1-2-2Z"/><path d="M14.5 6.5 17 4l3 3-2.5 2.5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4Z"/><path d="M8 9.5h8M8 12.5h5"/>',
  building: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5h4"/>',
  send: '<path d="M20 4 3 11l7 2.5L12.5 21Z"/><path d="m10 13.5 4-4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4Z"/><circle cx="12" cy="13" r="3.5"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  out: '<path d="M14 4h5v16h-5"/><path d="M10 8 5 12l4 4M5 12h11"/>',
  pin: '<path d="M9 3h6l-1 6 3 3H7l3-3Z"/><path d="M12 12v9"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16Z"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z"/>',
  vote: '<path d="M4 20h16"/><rect x="6" y="11" width="3" height="6"/><rect x="11" y="6" width="3" height="11"/><rect x="16" y="13" width="3" height="4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z"/><path d="M9 8h6M9 12h6"/>',
  wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7Z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1a4 4 0 0 1-2-2l1-1-1-2Z"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
};
export const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`;
