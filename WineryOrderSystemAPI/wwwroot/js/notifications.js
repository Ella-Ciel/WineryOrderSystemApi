import { getUser, isLoggedIn, escapeHtml, showToast } from './api.js';

const NOTIF_PREFIX = 'ovc_notifications_u_';
const ORDER_STATUS_PREFIX = 'ovc_order_statuses_u_';

function getUserKey(prefix) {
  const user = getUser();
  return `${prefix}${user?.userId || 'guest'}`;
}

function readNotifications() {
  try {
    const raw = localStorage.getItem(getUserKey(NOTIF_PREFIX));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeNotifications(list) {
  localStorage.setItem(getUserKey(NOTIF_PREFIX), JSON.stringify(list.slice(0, 30)));
}

function formatTimeAgo(iso) {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function renderNotifications() {
  const badge = document.getElementById('navNotifBadge');
  const listEl = document.getElementById('notifList');
  const items = isLoggedIn() ? readNotifications() : [];
  const unreadCount = items.filter(n => !n.read).length;

  if (badge) {
    badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
    badge.classList.toggle('hidden', unreadCount === 0);
  }

  if (!listEl) return;

  if (!items.length) {
    listEl.innerHTML = '<div class="notif-empty">No cellar notifications yet.</div>';
    return;
  }

  listEl.innerHTML = items.map(n => `
    <button
      type="button"
      class="notif-item ${n.read ? '' : 'unread'} notif-${escapeHtml(n.type || 'info')}"
      data-notif-id="${escapeHtml(n.id)}"
      data-notif-route="${escapeHtml(n.route || 'orders')}"
    >
      <span class="notif-dot" aria-hidden="true"></span>
      <span class="notif-body">
        <strong>${escapeHtml(n.title)}</strong>
        <span>${escapeHtml(n.message)}</span>
        <small>${escapeHtml(formatTimeAgo(n.createdAt))}</small>
      </span>
    </button>
  `).join('');
}

export function pushNotification({
  title = 'Oak Vine Cellar',
  message = '',
  type = 'info',
  route = 'orders',
  showPopup = true
} = {}) {
  if (!message) return;

  if (isLoggedIn()) {
    const list = readNotifications();
    list.unshift({
      id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      message,
      type,
      route,
      read: false,
      createdAt: new Date().toISOString()
    });
    writeNotifications(list);
    renderNotifications();
  }

  if (showPopup) {
    showToast(message, type, title);
  }
}

export function syncOrderStatusNotifications(orders) {
  if (!isLoggedIn() || !Array.isArray(orders) || !orders.length) return;

  const key = getUserKey(ORDER_STATUS_PREFIX);
  let prevMap = null;
  try {
    const raw = localStorage.getItem(key);
    prevMap = raw ? JSON.parse(raw) : null;
  } catch {
    prevMap = null;
  }

  const nextMap = {};
  orders.forEach(o => {
    nextMap[String(o.orderId)] = o.status;
  });

  if (prevMap) {
    orders.forEach(o => {
      const oldStatus = prevMap[String(o.orderId)];
      if (oldStatus && oldStatus !== o.status) {
        if (o.status === 'Paid') {
          pushNotification({
            title: `Order #${o.orderId} Paid`,
            message: 'Payment confirmed. Your bottles are being prepared.',
            type: 'success',
            route: 'orders'
          });
        } else if (o.status === 'Processing') {
          pushNotification({
            title: `Order #${o.orderId} Packing`,
            message: 'Our cellar team is packing your vintages for delivery.',
            type: 'info',
            route: 'orders'
          });
        } else if (o.status === 'Completed') {
          pushNotification({
            title: `Order #${o.orderId} Delivered`,
            message: 'Your order has been marked as completed. Enjoy!',
            type: 'success',
            route: 'orders'
          });
        } else if (o.status === 'PaymentExpired') {
          pushNotification({
            title: `Order #${o.orderId} Expired`,
            message: 'Payment window expired and bottles were returned to stock.',
            type: 'error',
            route: 'orders'
          });
        }
      }
    });
  }

  localStorage.setItem(key, JSON.stringify(nextMap));
}

export function initNotifications() {
  const bellBtn = document.getElementById('notifMenuBtn');
  const dropdown = document.getElementById('notifDropdown');

  bellBtn?.addEventListener('click', () => {
    const isHidden = dropdown?.classList.toggle('hidden');
    bellBtn.setAttribute('aria-expanded', String(!isHidden));
    if (!isHidden) renderNotifications();
  });

  document.getElementById('notifMarkAllBtn')?.addEventListener('click', () => {
    const list = readNotifications().map(n => ({ ...n, read: true }));
    writeNotifications(list);
    renderNotifications();
  });

  document.getElementById('notifClearBtn')?.addEventListener('click', () => {
    writeNotifications([]);
    renderNotifications();
  });

  document.getElementById('notifList')?.addEventListener('click', e => {
    const item = e.target.closest('[data-notif-id]');
    if (!item) return;

    const id = item.dataset.notifId;
    const route = item.dataset.notifRoute || 'orders';
    const list = readNotifications().map(n => (n.id === id ? { ...n, read: true } : n));
    writeNotifications(list);
    renderNotifications();

    dropdown?.classList.add('hidden');
    window.location.hash = `#${route}`;
  });

  renderNotifications();
}