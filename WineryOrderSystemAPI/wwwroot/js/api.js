export const API_BASE_URL = window.OVC_API_BASE
  ?? ((location.protocol === 'file:' || ['5500', '5501', '3000', '5173'].includes(location.port))
    ? 'https://localhost:7142'
    : '');

const TOKEN_KEY = 'ovc_jwt_token';
const USER_KEY = 'ovc_user_profile';
const WINE_IMAGES_KEY = 'ovc_wine_custom_images';

let svgSeq = 0;
let scrollObserver = null;

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setUser(user) {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function isLoggedIn() {
  return Boolean(getToken() && getUser());
}

export function isAdmin() {
  const user = getUser();
  const role = String(user?.role || '').toLowerCase();
  return role === 'admin' || role === 'staff';
}

export function isTrustedXenditUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:' && (parsed.hostname === 'xendit.co' || parsed.hostname.endsWith('.xendit.co'));
  } catch {
    return false;
  }
}

export function observeScrollReveals(root = document) {
  const targets = root.querySelectorAll('.reveal-on-scroll:not(.in-view)');
  if (!targets.length) return;

  if (!('IntersectionObserver' in window)) {
    targets.forEach(el => el.classList.add('in-view'));
    return;
  }

  if (!scrollObserver) {
    scrollObserver = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            scrollObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );
  }

  targets.forEach(el => scrollObserver.observe(el));
}

export function getCustomWineImage(productId) {
  try {
    const map = JSON.parse(localStorage.getItem(WINE_IMAGES_KEY) || '{}');
    return map[String(productId)] || '';
  } catch {
    return '';
  }
}

export function setCustomWineImage(productId, imageUrl) {
  if (!productId) return;
  try {
    const map = JSON.parse(localStorage.getItem(WINE_IMAGES_KEY) || '{}');
    if (imageUrl) map[String(productId)] = imageUrl;
    else delete map[String(productId)];
    localStorage.setItem(WINE_IMAGES_KEY, JSON.stringify(map));
  } catch {
    /* Ignore storage quota errors */
  }
}

export async function apiRequest(path, options = {}) {
  const url = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const headers = new Headers(options.headers || {});
  const token = getToken();

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let body = options.body;
  if (body !== undefined && body !== null && !(body instanceof FormData) && typeof body === 'object') {
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  } else if (typeof body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, { cache: 'no-store', ...options, headers, body });

  if (response.status === 401 && !options.skipAuthReset) {
    clearAuth();
    window.dispatchEvent(new CustomEvent('ovc:auth-expired'));
  }

  if (response.status === 204) return null;

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => '');

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (data && typeof data === 'object') {
      if (data.errors && typeof data.errors === 'object') {
        const flat = Object.values(data.errors).flat();
        if (flat.length) message = flat.join(' ');
      } else {
        message = data.message || data.title || data.error || message;
      }
    } else if (typeof data === 'string' && data.trim()) {
      message = data.trim();
    }
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function formatCurrency(value) {
  const num = Number(value) || 0;
  return '₱' + num.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'info', title = '') {
  const root = document.getElementById('toastRoot');
  if (!root) return;

  const variant = ['success', 'error', 'info'].includes(type) ? type : 'info';
  const icons = { success: '✓', error: '!', info: '🍷' };
  const defaultTitles = {
    success: 'Success',
    error: 'Notice',
    info: 'Oak Vine Cellar'
  };

  const el = document.createElement('div');
  el.className = `toast toast-${variant}`;
  el.innerHTML = `
    <span class="toast-icon" aria-hidden="true">${icons[variant]}</span>
    <div class="toast-content">
      <strong>${escapeHtml(title || defaultTitles[variant])}</strong>
      <span>${escapeHtml(message)}</span>
    </div>
    <button type="button" class="toast-close" aria-label="Dismiss">&times;</button>
  `;

  const dismiss = () => {
    if (el.dataset.closing) return;
    el.dataset.closing = '1';
    el.classList.add('toast-out');
    setTimeout(() => el.remove(), 220);
  };

  el.querySelector('.toast-close')?.addEventListener('click', dismiss);
  root.appendChild(el);
  setTimeout(dismiss, 4500);
}

export function normalizeWine(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.productId ?? raw.wineId ?? raw.id ?? 0);
  const serverImage = String(raw.imageUrl ?? raw.image ?? '').trim();
  return {
    productId: id,
    wineId: id,
    wineName: String(raw.wineName ?? raw.name ?? 'Unnamed Vintage'),
    category: String(raw.category ?? raw.wineCategory ?? 'Red Wine'),
    price: Number(raw.price ?? raw.unitPrice ?? 0),
    stockQuantity: Number(raw.stockQuantity ?? raw.stock ?? 0),
    description: String(raw.description ?? raw.notes ?? ''),
    imageUrl: serverImage || getCustomWineImage(id)
  };
}

export function normalizeOrder(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawItems = raw.items ?? raw.orderItems ?? raw.details ?? [];
  return {
    orderId: Number(raw.orderId ?? raw.id ?? 0),
    userId: Number(raw.userId ?? raw.costumerId ?? 0),
    customerName: String(raw.customerName ?? raw.fullName ?? raw.user?.fullName ?? 'Customer'),
    customerEmail: String(raw.customerEmail ?? raw.email ?? raw.user?.email ?? ''),
    phone: String(raw.customerPhone ?? raw.phone ?? raw.contactNumber ?? raw.user?.phone ?? ''),
    shippingAddress: String(raw.deliveryAddress ?? raw.shippingAddress ?? raw.address ?? raw.user?.address ?? ''),
    orderDate: raw.orderDate ?? raw.createdAt ?? new Date().toISOString(),
    totalAmount: Number(raw.totalAmount ?? raw.total ?? 0),
    status: String(raw.status ?? raw.orderStatus ?? 'Pending'),
    paymentMethod: String(raw.paymentMethod ?? raw.paymentChannel ?? 'Xendit Hosted Invoice'),
    paymentUrl: String(raw.paymentUrl ?? raw.invoiceUrl ?? raw.checkoutUrl ?? ''),
    items: Array.isArray(rawItems)
      ? rawItems.map(it => {
          const qty = Number(it.quantity ?? 1);
          const price = Number(it.unitPrice ?? it.price ?? 0);
          return {
            productId: Number(it.productId ?? it.wineId ?? it.id ?? 0),
            wineName: String(it.wineName ?? it.product?.wineName ?? it.wine?.wineName ?? `Bottle #${it.productId ?? ''}`),
            quantity: qty,
            unitPrice: price,
            subtotal: Number(it.lineTotal ?? it.subtotal ?? qty * price)
          };
        })
      : []
  };
}

function getBottlePalette(category) {
  const cat = String(category || '').toLowerCase();
  if (cat.includes('white') || cat.includes('chardonnay') || cat.includes('sauvignon')) {
    return { glass: '#6b7c32', glow: '#9ab04c', foil: '#d4af37', label: '#fffdf7', accent: '#5e503f' };
  }
  if (cat.includes('ros') || cat.includes('pink')) {
    return { glass: '#9e475a', glow: '#d47488', foil: '#e6c29f', label: '#fff9f5', accent: '#7a2e40' };
  }
  if (cat.includes('sparkling') || cat.includes('champagne') || cat.includes('prosecco')) {
    return { glass: '#264631', glow: '#457856', foil: '#e5c158', label: '#fcfaf2', accent: '#1e3827' };
  }
  if (cat.includes('dessert') || cat.includes('port') || cat.includes('sweet')) {
    return { glass: '#5c2314', glow: '#8f3a24', foil: '#c99b42', label: '#fbf4e4', accent: '#49111c' };
  }
  return { glass: '#360c14', glow: '#661928', foil: '#b8925e', label: '#fffcf2', accent: '#49111c' };
}

function splitLabelLines(name, maxLen = 11) {
  const words = String(name || 'Reserve').trim().split(/\s+/);
  const lines = [];
  let current = '';

  for (const w of words) {
    if (!current) {
      current = w.length > maxLen ? `${w.slice(0, maxLen - 1)}.` : w;
    } else if ((current.length + 1 + w.length) <= maxLen) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w.length > maxLen ? `${w.slice(0, maxLen - 1)}.` : w;
      if (lines.length === 1) break;
    }
  }

  if (current && lines.length < 2) lines.push(current);
  return lines.slice(0, 2);
}

export function buildBottleSvg(wine, size = 'card') {
  const p = getBottlePalette(wine?.category);
  const lines = splitLabelLines(wine?.wineName || 'Oak Vine', 11).map(escapeHtml);
  const catRaw = String(wine?.category || 'Reserve').replace(/\s*wine$/i, '').trim().toUpperCase();
  const cat = escapeHtml(catRaw.slice(0, 11));
  const h = size === 'hero' ? 245 : size === 'modal' ? 210 : size === 'thumb' ? 68 : 148;
  const w = Math.round(h * 0.42);
  const uid = `${++svgSeq}-${wine?.productId || 0}-${size}`;

  const titleSvg = lines.length === 2
    ? `<text x="45" y="137" text-anchor="middle" fill="#252422" font-family="Georgia, serif" font-size="4.5" font-weight="700">${lines[0]}</text>
       <text x="45" y="144" text-anchor="middle" fill="#252422" font-family="Georgia, serif" font-size="4.5" font-weight="700">${lines[1]}</text>`
    : `<text x="45" y="141" text-anchor="middle" fill="#252422" font-family="Georgia, serif" font-size="4.8" font-weight="700">${lines[0] || 'Reserve'}</text>`;

  return `
    <svg viewBox="0 0 90 215" width="${w}" height="${h}" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="bg-${uid}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="${p.glass}"/>
          <stop offset="35%" stop-color="${p.glow}"/>
          <stop offset="100%" stop-color="${p.glass}"/>
        </linearGradient>
        <clipPath id="lbl-${uid}">
          <rect x="27" y="107" width="36" height="60" rx="1.5"/>
        </clipPath>
      </defs>
      <rect x="37" y="6" width="16" height="24" rx="2" fill="${p.foil}"/>
      <rect x="36" y="28" width="18" height="4" rx="1.5" fill="#252422" opacity="0.45"/>
      <path d="M37 30 L37 56 C37 68 22 74 22 92 L22 196 C22 203 27 207 34 207 L56 207 C63 207 68 203 68 196 L68 92 C68 74 53 68 53 56 L53 30 Z" fill="url(#bg-${uid})" stroke="#1f120e" stroke-width="1.5"/>
      <path d="M28 92 L28 194" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3" stroke-linecap="round"/>
      <rect x="26" y="106" width="38" height="62" rx="2" fill="${p.label}" stroke="${p.foil}" stroke-width="1.2"/>
      <g clip-path="url(#lbl-${uid})">
        <line x1="31" y1="114" x2="59" y2="114" stroke="${p.accent}" stroke-width="0.8"/>
        <text x="45" y="124" text-anchor="middle" fill="${p.accent}" font-family="Georgia, serif" font-size="4.9" font-weight="700" letter-spacing="0.4">OAK VINE</text>
        ${titleSvg}
        <text x="45" y="154" text-anchor="middle" fill="#5e503f" font-family="sans-serif" font-size="3.9" letter-spacing="0.5">${cat}</text>
        <line x1="31" y1="160" x2="59" y2="160" stroke="${p.foil}" stroke-width="0.8"/>
      </g>
    </svg>
  `;
}

export function renderWineVisual(wine, size = 'card') {
  const svg = buildBottleSvg(wine, size);
  if (wine && wine.imageUrl) {
    const safeUrl = escapeHtml(wine.imageUrl);
    const safeAlt = escapeHtml(wine.wineName || 'Wine bottle');
    return `
      <img src="${safeUrl}" alt="${safeAlt}" loading="lazy"
           onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='inline-flex';" />
      <span style="display:none;align-items:center;justify-content:center;">${svg}</span>
    `;
  }
  return svg;
}

export function showConfirmModal({
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  danger = true
} = {}) {
  const modal = document.getElementById('confirmModal');
  if (!modal) return Promise.resolve(window.confirm(message));

  const titleEl = document.getElementById('confirmModalTitle');
  const msgEl = document.getElementById('confirmModalMessage');
  const okBtn = document.getElementById('confirmModalOk');
  const cancelBtn = document.getElementById('confirmModalCancel');

  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = message;
  if (okBtn) {
    okBtn.textContent = confirmText;
    okBtn.className = danger ? 'btn-danger' : 'btn-crimson';
  }
  if (cancelBtn) cancelBtn.textContent = cancelText;

  modal.classList.remove('hidden');

  return new Promise(resolve => {
    const cleanup = result => {
      modal.classList.add('hidden');
      okBtn?.removeEventListener('click', onOk);
      cancelBtn?.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      window.removeEventListener('keydown', onKey);
      resolve(result);
    };

    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = e => {
      if (e.target === modal) cleanup(false);
    };
    const onKey = e => {
      if (e.key === 'Escape') cleanup(false);
    };

    okBtn?.addEventListener('click', onOk);
    cancelBtn?.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdrop);
    window.addEventListener('keydown', onKey);
  });
}