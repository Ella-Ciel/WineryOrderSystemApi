import { apiRequest, getUser, setUser, formatCurrency, formatDate, escapeHtml, normalizeOrder, isTrustedXenditUrl, showConfirmModal, showToast } from './api.js';
import { loadWines } from './catalog.js';
import { syncOrderStatusNotifications, pushNotification } from './notifications.js';

let userOrdersCache = [];
let activeOrderFilter = 'All';

function statusBadgeHtml(status) {
  const raw = String(status || 'Pending');
  const key = raw.toLowerCase().replace(/\s+/g, '');
  const labels = {
    PendingPayment: 'Pending Payment',
    PaymentExpired: 'Payment Expired'
  };
  return `<span class="status-badge status-${escapeHtml(key)}">${escapeHtml(labels[raw] || raw)}</span>`;
}

function updateOrdersKpis(orders) {
  const pendingCount = orders.filter(o => o.status === 'Pending' || o.status === 'PendingPayment').length;
  const paidCount = orders.filter(o => ['Paid', 'Processing', 'Completed'].includes(o.status)).length;
  const spend = orders
    .filter(o => ['Paid', 'Processing', 'Completed'].includes(o.status))
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const elTotal = document.getElementById('ordKpiTotal');
  const elPending = document.getElementById('ordKpiPending');
  const elPaid = document.getElementById('ordKpiPaid');
  const elSpend = document.getElementById('ordKpiSpend');

  if (elTotal) elTotal.textContent = String(orders.length);
  if (elPending) elPending.textContent = String(pendingCount);
  if (elPaid) elPaid.textContent = String(paidCount);
  if (elSpend) elSpend.textContent = formatCurrency(spend);
}

function renderOrdersRows() {
  const tbody = document.getElementById('userOrdersTbody');
  if (!tbody) return;

  const filtered = userOrdersCache.filter(o => {
    if (activeOrderFilter === 'All') return true;
    if (activeOrderFilter === 'Pending') return o.status === 'Pending' || o.status === 'PendingPayment';
    if (activeOrderFilter === 'Cancelled') return o.status === 'Cancelled' || o.status === 'PaymentExpired';
    return o.status === activeOrderFilter;
  });

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:30px;">${
      userOrdersCache.length ? 'No orders match this status filter.' : 'You have not placed any orders yet.'
    }</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(o => {
    const canPay = o.status === 'Pending' || o.status === 'PendingPayment';
    const canCancel = o.status === 'Pending' || o.status === 'PendingPayment';
    return `
      <tr>
        <td><strong>#${o.orderId}</strong></td>
        <td>${escapeHtml(formatDate(o.orderDate))}</td>
        <td><strong>${formatCurrency(o.totalAmount)}</strong></td>
        <td>${statusBadgeHtml(o.status)}</td>
        <td>
          <div class="action-btn-group">
            <button class="btn-scrap-notes" data-view-order="${o.orderId}" type="button">Receipt</button>
            ${canPay ? `<button class="btn-scrap-basket" data-pay-order="${o.orderId}" type="button">Pay Now</button>` : ''}
            ${canCancel ? `<button class="btn-danger btn-xs" data-cancel-order="${o.orderId}" type="button">Cancel</button>` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

export async function renderOrdersView() {
  const tbody = document.getElementById('userOrdersTbody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;">Loading your cellar orders...</td></tr>';

  try {
    const res = await apiRequest('/api/v1/Orders/my-orders');
    const list = Array.isArray(res) ? res : (res?.items || res?.data || []);
    userOrdersCache = list.map(normalizeOrder).filter(Boolean).sort((a, b) => b.orderId - a.orderId);

    const awaitingSync = userOrdersCache.filter(o => o.status === 'PendingPayment');
    if (awaitingSync.length) {
      await Promise.all(
        awaitingSync.map(o =>
          apiRequest(`/api/v1/Payments/sync/${o.orderId}`, { method: 'POST' })
            .then(sync => {
              if (sync?.orderStatus) o.status = sync.orderStatus;
            })
            .catch(() => {})
        )
      );
      await loadWines(true);
    }

    syncOrderStatusNotifications(userOrdersCache);
    updateOrdersKpis(userOrdersCache);
    renderOrdersRows();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:#991b1b;">${escapeHtml(err.message || 'Failed to load orders.')}</td></tr>`;
  }
}

export async function openOrderDetailModal(orderId, isAdminView = false, adminOrderOverride = null) {
  const modal = document.getElementById('orderDetailModal');
  const body = document.getElementById('orderDetailBody');
  if (!modal || !body) return;

  modal.classList.remove('hidden');
  body.innerHTML = '<p style="text-align:center;padding:24px;">Fetching order ledger...</p>';

  try {
    const raw = await apiRequest(`/api/v1/Orders/${orderId}`);
    const order = normalizeOrder(raw);
    const user = getUser();

    const customerName = adminOrderOverride?.customerName || order.customerName || user?.fullName || 'Customer';
    const phone = adminOrderOverride?.phone || order.phone || (!isAdminView ? user?.phone : '') || 'N/A';
    const address = adminOrderOverride?.shippingAddress || order.shippingAddress || (!isAdminView ? user?.address : '') || '—';

    const stepMap = {
      Pending: 0,
      PendingPayment: 0,
      Paid: 1,
      Processing: 2,
      Completed: 3
    };
    const currentIdx = stepMap[order.status] ?? 0;

    const stepperHtml = (order.status === 'Cancelled' || order.status === 'PaymentExpired')
      ? `<div style="padding:10px;background:#fee2e2;color:#991b1b;border-radius:8px;font-weight:700;text-align:center;margin:12px 0;">${
          order.status === 'PaymentExpired' ? 'Xendit Payment Expired — Reserved bottles restored to cellar' : 'Order Cancelled — Reserved bottles restored to cellar'
        }</div>`
      : `
        <div class="order-stepper">
          ${['Placed', 'Paid', 'Packing', 'Delivered'].map((label, idx) => `
            <div class="order-step ${currentIdx >= idx ? 'done' : ''}">
              <div class="order-step-dot"></div>
              <span>${label}</span>
            </div>
          `).join('')}
        </div>
      `;

    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding-right:24px;">
        <h2 class="serif-heading" style="font-size:1.65rem;">Order #${order.orderId}</h2>
        ${statusBadgeHtml(order.status)}
      </div>
      <p class="muted-text">${escapeHtml(formatDate(order.orderDate))} &bull; Channel: ${escapeHtml(order.paymentMethod)}</p>
      ${stepperHtml}
      <div class="card-light mb-12" style="padding:14px;">
        <p style="font-size:0.86rem;"><strong>Recipient:</strong> ${escapeHtml(customerName)} (${escapeHtml(phone)})</p>
        <p style="font-size:0.86rem;margin-top:4px;"><strong>Delivery Address:</strong> ${escapeHtml(address)}</p>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Bottle</th>
              <th>Qty</th>
              <th>Unit Price</th>
              <th>Subtotal</th>
            </tr>
          </thead>
          <tbody>
            ${order.items.map(it => `
              <tr>
                <td>${escapeHtml(it.wineName)}</td>
                <td>${it.quantity}</td>
                <td>${formatCurrency(it.unitPrice)}</td>
                <td><strong>${formatCurrency(it.subtotal)}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;padding-top:12px;border-top:1px solid var(--border-soft);">
        <span class="muted-text">${isAdminView ? 'Warehouse Ledger View' : 'Thank you for choosing Oak Vine Cellar'}</span>
        <strong style="font-size:1.2rem;color:var(--crimson);">Total: ${formatCurrency(order.totalAmount)}</strong>
      </div>
    `;
  } catch (err) {
    body.innerHTML = `<p style="color:#991b1b;">${escapeHtml(err.message || 'Unable to load order receipt.')}</p>`;
  }
}

function hydratePassportCard(user, orders = []) {
  const fullName = user?.fullName || 'Cellar Member';
  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('') || 'OV';

  const paidSpend = orders
    .filter(o => ['Paid', 'Processing', 'Completed'].includes(o.status))
    .reduce((s, o) => s + o.totalAmount, 0);

  const crest = document.getElementById('passportInitials');
  const nameEl = document.getElementById('passportName');
  const roleEl = document.getElementById('passportRoleBadge');
  const emailEl = document.getElementById('passportEmail');
  const countEl = document.getElementById('passportOrdersCount');
  const spendEl = document.getElementById('passportTotalSpent');

  if (crest) crest.textContent = initials;
  if (nameEl) nameEl.textContent = fullName;
  if (roleEl) roleEl.textContent = user?.role || 'Customer';
  if (emailEl) emailEl.textContent = user?.email || '—';
  if (countEl) countEl.textContent = String(orders.length);
  if (spendEl) spendEl.textContent = formatCurrency(paidSpend);
}

export async function renderProfileView() {
  let user = getUser();
  if (!user) return;

  document.getElementById('profEmail').value = user.email || '';
  document.getElementById('profRole').value = user.role || 'Customer';
  document.getElementById('profFullName').value = user.fullName || '';
  document.getElementById('profPhone').value = user.phone || '';
  document.getElementById('profAddress').value = user.address || '';
  hydratePassportCard(user, userOrdersCache);

  try {
    const [fresh, ordersRes] = await Promise.all([
      apiRequest('/api/users/me').catch(() => null),
      apiRequest('/api/v1/Orders/my-orders').catch(() => null)
    ]);

    if (fresh) {
      user = {
        ...user,
        fullName: fresh.fullName || user.fullName,
        phone: fresh.phone || '',
        address: fresh.address || '',
        role: fresh.role || user.role
      };
      setUser(user);
      document.getElementById('profFullName').value = user.fullName;
      document.getElementById('profPhone').value = user.phone;
      document.getElementById('profAddress').value = user.address;
    }

    if (ordersRes) {
      const list = Array.isArray(ordersRes) ? ordersRes : (ordersRes?.items || ordersRes?.data || []);
      userOrdersCache = list.map(normalizeOrder).filter(Boolean);
    }

    hydratePassportCard(user, userOrdersCache);
  } catch {
    /* Keep cached values */
  }
}

export function initOrders() {
  document.getElementById('refreshUserOrdersBtn')?.addEventListener('click', () => renderOrdersView());

  document.getElementById('orderStatusPills')?.addEventListener('click', e => {
    const pill = e.target.closest('[data-ord-filter]');
    if (!pill) return;
    activeOrderFilter = pill.dataset.ordFilter || 'All';
    document.querySelectorAll('#orderStatusPills .filter-pill-btn').forEach(b => {
      b.classList.toggle('active', b === pill);
    });
    renderOrdersRows();
  });

  document.getElementById('userOrdersTbody')?.addEventListener('click', async e => {
    const viewBtn = e.target.closest('[data-view-order]');
    const payBtn = e.target.closest('[data-pay-order]');
    const cancelBtn = e.target.closest('[data-cancel-order]');

    if (viewBtn) {
      await openOrderDetailModal(Number(viewBtn.dataset.viewOrder), false);
    } else if (payBtn) {
      const id = Number(payBtn.dataset.payOrder);
      payBtn.disabled = true;
      try {
        const res = await apiRequest(`/api/v1/Payments/create-invoice/${id}`, { method: 'POST' });
        const url = res?.invoiceUrl;
        if (isTrustedXenditUrl(url)) window.location.href = url;
        else showToast('Invalid or untrusted payment URL returned by server.', 'error');
      } catch (err) {
        showToast(err.message || 'Unable to create Xendit invoice.', 'error');
        await renderOrdersView();
      } finally {
        payBtn.disabled = false;
      }
    } else if (cancelBtn) {
      const id = Number(cancelBtn.dataset.cancelOrder);
      const ok = await showConfirmModal({
        title: `Cancel Order #${id}?`,
        message: 'Your pending Xendit payment link will be expired and reserved bottles returned to cellar stock.',
        confirmText: 'Cancel Order',
        cancelText: 'Keep Order',
        danger: true
      });
      if (!ok) return;

      cancelBtn.disabled = true;
      try {
        await apiRequest(`/api/v1/Orders/${id}/cancel`, { method: 'POST' });
        await loadWines(true);
        await renderOrdersView();
        pushNotification({
          title: `Order #${id} Cancelled`,
          message: 'Payment link expired and reserved bottles returned to stock.',
          type: 'info',
          route: 'orders'
        });
      } catch (err) {
        showToast(err.message || 'Could not cancel order.', 'error');
        await renderOrdersView();
      } finally {
        cancelBtn.disabled = false;
      }
    }
  });

  document.getElementById('profileForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const user = getUser();
    if (!user?.userId) return;

    const updated = {
      fullName: document.getElementById('profFullName').value.trim(),
      phone: document.getElementById('profPhone').value.trim() || null,
      address: document.getElementById('profAddress').value.trim() || null
    };

    try {
      await apiRequest(`/api/users/${user.userId}/details`, {
        method: 'PUT',
        body: updated
      });
      const nextUser = {
        ...user,
        fullName: updated.fullName,
        phone: updated.phone || '',
        address: updated.address || ''
      };
      setUser(nextUser);
      hydratePassportCard(nextUser, userOrdersCache);
      showToast('Profile details saved.', 'success', 'Profile Updated');
    } catch (err) {
      showToast(err.message || 'Failed to update profile.', 'error');
    }
  });

  document.getElementById('changePasswordForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('chgPasswordSubmitBtn');
    const currentPassword = document.getElementById('chgCurrentPassword').value;
    const newPassword = document.getElementById('chgNewPassword').value;
    const confirmPassword = document.getElementById('chgConfirmPassword').value;

    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Updating...';
    try {
      await apiRequest('/api/v1/Auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword }
      });
      e.target.reset();
      showToast('Your password has been updated.', 'success', 'Security Updated');
    } catch (err) {
      showToast(err.message || 'Unable to change password.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Update Password';
    }
  });
}