import {
  apiRequest,
  getUser,
  formatCurrency,
  formatDate,
  escapeHtml,
  renderWineVisual,
  normalizeOrder,
  setCustomWineImage,
  showConfirmModal,
  showToast
} from './api.js';
import { loadWines, getCachedWines } from './catalog.js';
import { openOrderDetailModal } from './orders.js';

let adminOrdersCache = [];
let adminUsersCache = [];
let adminFaqsCache = [];
let adminPoliciesCache = [];
let editingWineId = null;
let editingPolicyId = null;
let activeSommelierTab = 'faqs';
let chartMode = 'stock';
let analyticsChart = null;

function isStrictAdmin() {
  return String(getUser()?.role || '').toLowerCase() === 'admin';
}

async function fetchAdminOrders() {
  const endpoint = isStrictAdmin() ? '/api/admin/orders' : '/api/Staff/orders';
  try {
    const res = await apiRequest(endpoint);
    const list = Array.isArray(res) ? res : (res?.items || res?.data || []);
    adminOrdersCache = list
      .map(normalizeOrder)
      .filter(Boolean)
      .sort((a, b) => b.orderId - a.orderId);
  } catch (err) {
    showToast(err.message || 'Failed to load orders ledger.', 'error');
  }
  return adminOrdersCache;
}

function updateSidebarCounts(wines, orders) {
  const lowStockCount = wines.filter(w => w.stockQuantity < 10).length;
  const sideWines = document.getElementById('sideTotalWines');
  const sideOrders = document.getElementById('sideTotalOrders');
  const sideLow = document.getElementById('sideLowStock');

  if (sideWines) sideWines.textContent = String(wines.length);
  if (sideOrders) sideOrders.textContent = String(orders.length);
  if (sideLow) sideLow.textContent = String(lowStockCount);
}

function formatCompactPhp(val) {
  const num = Number(val) || 0;
  if (num >= 1_000_000) return `₱${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 100_000) return `₱${(num / 1_000).toFixed(1)}k`;
  return `₱${Math.round(num).toLocaleString('en-PH')}`;
}

function ensureChartLayout(canvas) {
  const wrap = canvas.closest('.crimson-chart-wrap');
  if (!wrap) return null;

  let kpiStrip = wrap.querySelector('.analytics-kpi-strip');
  if (!kpiStrip) {
    kpiStrip = document.createElement('div');
    kpiStrip.className = 'analytics-kpi-strip';
    wrap.prepend(kpiStrip);
  }

  if (!canvas.parentElement.classList.contains('analytics-canvas-box')) {
    const box = document.createElement('div');
    box.className = 'analytics-canvas-box';
    wrap.appendChild(box);
    box.appendChild(canvas);
  }

  return kpiStrip;
}

async function renderChart(wines, orders) {
  const canvas = document.getElementById('wineryAnalyticsChart');
  const subtitle = document.getElementById('chartActiveSubtitle');
  if (!canvas || typeof Chart === 'undefined') return;

  const kpiStrip = ensureChartLayout(canvas);

  if (analyticsChart) {
    analyticsChart.destroy();
    analyticsChart = null;
  }

  const ctx = canvas.getContext('2d');

  if (chartMode === 'stock') {
    if (subtitle) subtitle.textContent = 'Cellar Bottle Distribution by Varietal';

    const byCat = {};
    wines.forEach(w => {
      const key = w.category || 'Uncategorized';
      byCat[key] = (byCat[key] || 0) + (Number(w.stockQuantity) || 0);
    });

    const entries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const labels = entries.length ? entries.map(e => e[0]) : ['No Stock'];
    const values = entries.length ? entries.map(e => e[1]) : [0];
    const totalBottles = values.reduce((s, v) => s + v, 0);
    const lowSkuCount = wines.filter(w => w.stockQuantity < 10).length;
    const topCategory = entries[0]?.[0] || '—';

    if (kpiStrip) {
      kpiStrip.innerHTML = `
        <div class="analytics-kpi-item">
          <span>Total Bottles</span>
          <strong>${totalBottles.toLocaleString('en-PH')} btl</strong>
        </div>
        <div class="analytics-kpi-item">
          <span>Top Category</span>
          <strong>${escapeHtml(topCategory)}</strong>
        </div>
        <div class="analytics-kpi-item">
          <span>Low-Stock SKUs</span>
          <strong style="color:${lowSkuCount ? '#fca5a5' : '#e6cfb0'};">${lowSkuCount} alerts</strong>
        </div>
      `;
    }

    const barFills = values.map(v => {
      const grad = ctx.createLinearGradient(0, 0, 420, 0);
      if (v < 10) {
        grad.addColorStop(0, '#9e3545');
        grad.addColorStop(1, '#e58a8a');
      } else {
        grad.addColorStop(0, '#8e6d4e');
        grad.addColorStop(1, '#ebd6b7');
      }
      return grad;
    });

    const cellarBarDecor = {
      id: 'cellarBarDecor',
      beforeDatasetsDraw(chart) {
        const { ctx: c, chartArea } = chart;
        const meta = chart.getDatasetMeta(0);
        if (!meta?.data?.length || !chartArea) return;
        c.save();
        c.fillStyle = 'rgba(255, 252, 242, 0.06)';
        meta.data.forEach(bar => {
          const h = bar.height || 14;
          const r = Math.min(6, h / 2);
          c.beginPath();
          c.roundRect(chartArea.left, bar.y - h / 2, chartArea.right - chartArea.left, h, r);
          c.fill();
        });
        c.restore();
      },
      afterDatasetsDraw(chart) {
        const { ctx: c, chartArea } = chart;
        const meta = chart.getDatasetMeta(0);
        if (!meta?.data?.length || !chartArea) return;
        c.save();
        c.font = '600 11px "DM Sans", sans-serif';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        meta.data.forEach((bar, i) => {
          const val = values[i] || 0;
          const pct = totalBottles > 0 ? Math.round((val / totalBottles) * 100) : 0;
          c.fillStyle = val < 10 ? '#fca5a5' : '#ebd6b7';
          c.fillText(`${val} btl · ${pct}%`, chartArea.right + 10, bar.y);
        });
        c.restore();
      }
    };

    analyticsChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Bottles',
          data: values,
          backgroundColor: barFills,
          borderRadius: 6,
          borderSkipped: false,
          barThickness: 15,
          maxBarThickness: 18
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 550, easing: 'easeOutQuart' },
        layout: { padding: { top: 2, bottom: 2, left: 2, right: 86 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1f1918',
            titleColor: '#ebd6b7',
            bodyColor: '#fffcf2',
            borderColor: 'rgba(169, 146, 125, 0.55)',
            borderWidth: 1,
            padding: 10,
            titleFont: { family: 'Cormorant Garamond', size: 14, weight: '700' },
            bodyFont: { family: 'DM Sans', size: 12 },
            callbacks: {
              label: item => {
                const v = Number(item.raw) || 0;
                const pct = totalBottles > 0 ? ((v / totalBottles) * 100).toFixed(1) : '0.0';
                return ` ${v} bottles in cellar (${pct}%)`;
              }
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            suggestedMax: Math.max(...values, 10) * 1.12,
            display: false,
            grid: { display: false }
          },
          y: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: '#f2f4f3',
              padding: 8,
              font: { family: 'Cormorant Garamond', size: 14, weight: '600' }
            }
          }
        }
      },
      plugins: [cellarBarDecor]
    });
    return;
  }

  let labels = [];
  let values = [];
  let sourceLabel = 'OLAP Warehouse';

  try {
    const olap = await apiRequest('/api/Analytics/sales-by-category');
    if (Array.isArray(olap) && olap.length) {
      if (subtitle) subtitle.textContent = 'OLAP Warehouse Revenue by Category';
      const sorted = [...olap].sort((a, b) => Number(b.totalRevenue || 0) - Number(a.totalRevenue || 0));
      labels = sorted.map(r => r.category || 'Uncategorized');
      values = sorted.map(r => Number(r.totalRevenue || 0));
    }
  } catch {
    /* Fall back to live order ledger below */
  }

  if (!labels.length) {
    sourceLabel = 'Live Ledger';
    if (subtitle) subtitle.textContent = 'Live Order Revenue by Status';
    const byStatus = {};
    orders.forEach(o => {
      if (o.status !== 'Cancelled' && o.status !== 'PaymentExpired') {
        byStatus[o.status] = (byStatus[o.status] || 0) + (Number(o.totalAmount) || 0);
      }
    });
    const entries = Object.entries(byStatus)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]);
    labels = entries.length ? entries.map(e => e[0]) : ['No Revenue'];
    values = entries.length ? entries.map(e => e[1]) : [0];
  }

  const totalRev = values.reduce((s, v) => s + v, 0);
  const topSegment = labels[0] || '—';

  if (kpiStrip) {
    kpiStrip.innerHTML = `
      <div class="analytics-kpi-item">
        <span>Tracked Revenue</span>
        <strong>${formatCurrency(totalRev)}</strong>
      </div>
      <div class="analytics-kpi-item">
        <span>Leading Segment</span>
        <strong>${escapeHtml(topSegment)}</strong>
      </div>
      <div class="analytics-kpi-item">
        <span>Ledger Source</span>
        <strong>${sourceLabel}</strong>
      </div>
    `;
  }

  const cellarDoughnutCenter = {
    id: 'cellarDoughnutCenter',
    afterDraw(chart) {
      const meta = chart.getDatasetMeta(0);
      if (!meta?.data?.length) return;
      const { x, y } = meta.data[0];
      const { ctx: c } = chart;
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#ebd6b7';
      c.font = '700 18px "Cormorant Garamond", Georgia, serif';
      c.fillText(formatCompactPhp(totalRev), x, y - 6);
      c.fillStyle = 'rgba(242, 244, 243, 0.65)';
      c.font = '600 9px "DM Sans", sans-serif';
      c.fillText('TOTAL REVENUE', x, y + 12);
      c.restore();
    }
  };

  analyticsChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: totalRev > 0 ? values : [1],
        backgroundColor: totalRev > 0
          ? ['#ebd6b7', '#c2986d', '#9e5356', '#7b2f3d', '#6e5c4a']
          : ['rgba(169, 146, 125, 0.2)'],
        borderColor: '#2a070f',
        borderWidth: 2,
        borderRadius: 5,
        spacing: 2,
        hoverOffset: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      animation: { duration: 600, easing: 'easeOutQuart' },
      plugins: {
        legend: {
          display: true,
          position: 'right',
          labels: {
            color: '#f2f4f3',
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 12,
            font: { family: 'DM Sans', size: 11 },
            generateLabels(chart) {
              const ds = chart.data.datasets[0];
              return chart.data.labels.map((lbl, i) => {
                const v = values[i] || 0;
                const pct = totalRev > 0 ? Math.round((v / totalRev) * 100) : 0;
                return {
                  text: `${lbl} (${pct}%)`,
                  fillStyle: ds.backgroundColor[i % ds.backgroundColor.length],
                  fontColor: '#f2f4f3',
                  strokeStyle: 'transparent',
                  index: i
                };
              });
            }
          }
        },
        tooltip: {
          backgroundColor: '#1f1918',
          titleColor: '#ebd6b7',
          bodyColor: '#fffcf2',
          borderColor: 'rgba(169, 146, 125, 0.55)',
          borderWidth: 1,
          padding: 10,
          titleFont: { family: 'Cormorant Garamond', size: 14, weight: '700' },
          bodyFont: { family: 'DM Sans', size: 12 },
          callbacks: {
            label: item => {
              const v = values[item.dataIndex] || 0;
              const pct = totalRev > 0 ? ((v / totalRev) * 100).toFixed(1) : '0.0';
              return ` ${formatCurrency(v)} (${pct}%)`;
            }
          }
        }
      }
    },
    plugins: [cellarDoughnutCenter]
  });
}

export async function renderAdminDashboard() {
  const [wines, orders] = await Promise.all([loadWines(true), fetchAdminOrders()]);
  updateSidebarCounts(wines, orders);

  const pending = orders.filter(o => ['Pending', 'PendingPayment', 'Paid', 'Processing'].includes(o.status));
  const completed = orders.filter(o => o.status === 'Completed');
  const completedRev = completed.reduce((s, o) => s + o.totalAmount, 0);
  const lowStock = wines
    .filter(w => w.stockQuantity < 10)
    .sort((a, b) => a.stockQuantity - b.stockQuantity);

  document.getElementById('kpiPendingOrders').textContent = String(pending.length);
  document.getElementById('kpiCompletedOrders').textContent = String(completed.length);
  document.getElementById('kpiCompletedRevenue').textContent = formatCurrency(completedRev);
  document.getElementById('kpiLowStockBadge').textContent = String(lowStock.length);

  const pendingFeed = document.getElementById('pendingOrdersMiniList');
  if (pendingFeed) {
    pendingFeed.innerHTML = pending.length
      ? pending.slice(0, 8).map(o => `
          <div class="mini-feed-row">
            <div>
              <strong>#${o.orderId} &bull; ${escapeHtml(o.customerName)}</strong>
              <small>${escapeHtml(o.status)} &bull; ${formatCurrency(o.totalAmount)}</small>
            </div>
            <span class="pill-sand">${o.items.reduce((s, i) => s + i.quantity, 0)} btl</span>
          </div>
        `).join('')
      : '<p class="muted-text" style="color:var(--accent-light);">All orders are fulfilled.</p>';
  }

  const recentFeed = document.getElementById('adminRecentOrdersFeed');
  if (recentFeed) {
    recentFeed.innerHTML = orders.length
      ? orders.slice(0, 6).map(o => `
          <div class="mini-feed-row">
            <div>
              <strong>#${o.orderId} ${escapeHtml(o.customerName)}</strong>
              <small>${escapeHtml(o.status)}</small>
            </div>
            <strong>${formatCurrency(o.totalAmount)}</strong>
          </div>
        `).join('')
      : '<p class="muted-text" style="color:var(--accent-light);">No orders recorded yet.</p>';
  }

  const lowList = document.getElementById('lowStockList');
  if (lowList) {
    lowList.innerHTML = lowStock.length
      ? lowStock.map(w => `
          <div class="mini-feed-row" data-quick-restock="${w.productId}" style="cursor:pointer;">
            <div>
              <strong>${escapeHtml(w.wineName)}</strong>
              <small>${escapeHtml(w.category)}</small>
            </div>
            <span class="pill-sand">${w.stockQuantity} left</span>
          </div>
        `).join('')
      : '<p class="muted-text" style="color:var(--accent-light);">All cellar shelves well stocked.</p>';
  }

  await renderChart(wines, orders);
}

export async function renderAdminInventory() {
  const wines = await loadWines(true);
  updateSidebarCounts(wines, adminOrdersCache);

  const strictAdmin = isStrictAdmin();
  document.getElementById('openAddWineModalBtn')?.classList.toggle('hidden', !strictAdmin);

  const search = (document.getElementById('invSearchInput')?.value || '').trim().toLowerCase();
  const cat = document.getElementById('invCategoryFilter')?.value || 'All';

  const filtered = wines.filter(w => {
    if (search && !w.wineName.toLowerCase().includes(search) && !w.description.toLowerCase().includes(search)) {
      return false;
    }
    if (cat !== 'All' && w.category !== cat) return false;
    return true;
  });

  const tbody = document.getElementById('adminInventoryTbody');
  if (!tbody) return;

  tbody.innerHTML = filtered.length
    ? filtered.map(w => {
        const stockCls = w.stockQuantity <= 0 ? 'stock-out' : w.stockQuantity < 10 ? 'stock-low' : 'stock-ok';
        return `
          <tr>
            <td><div class="inv-thumb">${renderWineVisual(w, 'thumb')}</div></td>
            <td>
              <strong>${escapeHtml(w.wineName)}</strong>
              <div style="font-size:0.75rem;color:var(--accent-light);max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${escapeHtml(w.description || 'No tasting notes')}
              </div>
            </td>
            <td>${escapeHtml(w.category)}</td>
            <td><strong>${formatCurrency(w.price)}</strong></td>
            <td><span class="stock-badge ${stockCls}">${w.stockQuantity}</span></td>
            <td>
              <div class="action-btn-group">
                <button class="btn-sand btn-xs" data-restock-wine="${w.productId}" type="button">+10 Stock</button>
                ${strictAdmin ? `<button class="btn-outline-light btn-xs" data-edit-wine="${w.productId}" type="button">Edit</button>` : ''}
                ${strictAdmin ? `<button class="btn-danger btn-xs" data-delete-wine="${w.productId}" type="button">Delete</button>` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('')
    : '<tr><td colspan="6" style="text-align:center;padding:24px;">No wines found matching your filter.</td></tr>';
}

export async function renderAdminOrders() {
  const orders = await fetchAdminOrders();
  updateSidebarCounts(getCachedWines(), orders);

  const search = (document.getElementById('ordSearchInput')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('ordStatusFilter')?.value || 'All';

  const filtered = orders.filter(o => {
    if (statusFilter !== 'All' && o.status !== statusFilter) return false;
    if (
      search &&
      !String(o.orderId).includes(search) &&
      !o.customerName.toLowerCase().includes(search) &&
      !o.customerEmail.toLowerCase().includes(search)
    ) {
      return false;
    }
    return true;
  });

  const tbody = document.getElementById('adminOrdersTbody');
  if (!tbody) return;

  const statuses = ['Pending', 'PendingPayment', 'Paid', 'Processing', 'Completed', 'PaymentExpired', 'Cancelled'];
  const statusLabels = {
    PendingPayment: 'Pending Payment',
    PaymentExpired: 'Payment Expired'
  };

  tbody.innerHTML = filtered.length
    ? filtered.map(o => {
        const productsSummary = o.items.length
          ? o.items.map(i => `${i.quantity}× ${escapeHtml(i.wineName)}`).join(', ')
          : '—';
        return `
          <tr>
            <td><strong>#${o.orderId}</strong></td>
            <td>
              <strong>${escapeHtml(o.customerName)}</strong>
              <div style="font-size:0.74rem;color:var(--accent-light);">${escapeHtml(o.customerEmail)}</div>
            </td>
            <td>${escapeHtml(formatDate(o.orderDate))}</td>
            <td style="max-width:240px;font-size:0.78rem;">${productsSummary}</td>
            <td><strong>${formatCurrency(o.totalAmount)}</strong></td>
            <td>
              <select class="inline-status-select" data-order-status="${o.orderId}">
                ${statuses.map(s => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${statusLabels[s] || s}</option>`).join('')}
              </select>
            </td>
            <td>
              <button class="btn-sand btn-xs" data-admin-view-order="${o.orderId}" type="button">Details</button>
            </td>
          </tr>
        `;
      }).join('')
    : '<tr><td colspan="7" style="text-align:center;padding:24px;">No orders match your current filter.</td></tr>';
}

export async function renderAdminUsers(forceFetch = true) {
  const tbody = document.getElementById('adminUsersTbody');
  if (!tbody) return;

  if (forceFetch || !adminUsersCache.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;">Loading accounts...</td></tr>';
    try {
      const res = await apiRequest('/api/admin/customers');
      adminUsersCache = Array.isArray(res) ? res : [];
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:#fca5a5;">${escapeHtml(err.message || 'Unable to load users.')}</td></tr>`;
      return;
    }
  }

  const search = (document.getElementById('usrSearchInput')?.value || '').trim().toLowerCase();
  const roleFilter = document.getElementById('usrRoleFilter')?.value || 'All';
  const currentUserId = Number(getUser()?.userId || 0);

  const filtered = adminUsersCache.filter(u => {
    const role = u.roleName || 'Customer';
    if (roleFilter !== 'All' && role !== roleFilter) return false;
    if (search && !(u.fullName || '').toLowerCase().includes(search) && !(u.email || '').toLowerCase().includes(search)) {
      return false;
    }
    return true;
  });

  tbody.innerHTML = filtered.length
    ? filtered.map(u => {
        const isRowAdmin = String(u.roleName || '').toLowerCase() === 'admin';
        const isSelf = Number(u.userId) === currentUserId;
        const roleControl = isRowAdmin
          ? '<span class="pill-sand">Admin</span>'
          : `
            <select class="inline-status-select" data-user-role="${u.userId}">
              <option value="2" ${u.roleName === 'Staff' ? 'selected' : ''}>Staff</option>
              <option value="3" ${u.roleName !== 'Staff' ? 'selected' : ''}>Customer</option>
            </select>
          `;

        return `
          <tr>
            <td>
              <strong>${escapeHtml(u.fullName || 'Unnamed')}</strong>
              <div style="font-size:0.74rem;color:var(--accent-light);">${escapeHtml(u.email || '')}</div>
            </td>
            <td>
              <div>${escapeHtml(u.phone || 'No phone')}</div>
              <div style="font-size:0.74rem;color:var(--accent-light);max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${escapeHtml(u.address || 'No delivery address')}
              </div>
            </td>
            <td>${escapeHtml(formatDate(u.createdAt))}</td>
            <td>${roleControl}</td>
            <td>
              ${isRowAdmin || isSelf
                ? '<span style="font-size:0.74rem;color:var(--accent-light);">Protected</span>'
                : `<button class="btn-danger btn-xs" data-delete-user="${u.userId}" type="button">Delete</button>`}
            </td>
          </tr>
        `;
      }).join('')
    : '<tr><td colspan="5" style="text-align:center;padding:24px;">No matching accounts found.</td></tr>';
}

async function loadAdminFaqsTable() {
  const tbody = document.getElementById('adminFaqsTbody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:24px;">Loading Sommelier FAQs...</td></tr>';

  try {
    const res = await apiRequest('/api/Admin/faqs');
    adminFaqsCache = Array.isArray(res) ? res : [];
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:24px;color:#fca5a5;">${escapeHtml(err.message || 'Unable to load FAQs.')}</td></tr>`;
    return;
  }

  tbody.innerHTML = adminFaqsCache.length
    ? adminFaqsCache.map(f => `
        <tr>
          <td><strong>#${f.faqId}</strong></td>
          <td style="max-width:260px;"><strong>${escapeHtml(f.question)}</strong></td>
          <td style="max-width:360px;font-size:0.8rem;color:rgba(242,244,243,0.9);">${escapeHtml(f.answer)}</td>
          <td>
            <button class="btn-danger btn-xs" data-delete-faq="${f.faqId}" type="button">Delete</button>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="4" style="text-align:center;padding:24px;">No FAQs added yet.</td></tr>';
}

function resetPolicyForm() {
  editingPolicyId = null;
  const topicInput = document.getElementById('policyTopicInput');
  const contentInput = document.getElementById('policyContentInput');
  const submitBtn = document.getElementById('policySubmitBtn');
  const cancelBtn = document.getElementById('policyCancelEditBtn');

  if (topicInput) topicInput.value = '';
  if (contentInput) contentInput.value = '';
  if (submitBtn) submitBtn.textContent = '+ Add Policy';
  cancelBtn?.classList.add('hidden');
}

export async function renderAdminPolicies() {
  const tbody = document.getElementById('adminPoliciesTbody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:24px;">Loading business policies...</td></tr>';

  try {
    const res = await apiRequest('/api/Chatbot/policies');
    adminPoliciesCache = Array.isArray(res) ? res : [];
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:24px;color:#fca5a5;">${escapeHtml(err.message || 'Unable to load policies.')}</td></tr>`;
    return;
  }

  tbody.innerHTML = adminPoliciesCache.length
    ? adminPoliciesCache.map(p => `
        <tr>
          <td><strong>#${p.policyId}</strong></td>
          <td style="max-width:210px;"><span class="pill-sand">${escapeHtml(p.topic)}</span></td>
          <td style="max-width:410px;font-size:0.8rem;color:rgba(242,244,243,0.92);white-space:normal;">${escapeHtml(p.content)}</td>
          <td>
            <div class="action-btn-group">
              <button class="btn-outline-light btn-xs" data-edit-policy="${p.policyId}" type="button">Edit</button>
              <button class="btn-danger btn-xs" data-delete-policy="${p.policyId}" type="button">Delete</button>
            </div>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="4" style="text-align:center;padding:24px;">No business policies added yet.</td></tr>';
}

async function setSommelierTab(tab) {
  activeSommelierTab = tab === 'policies' ? 'policies' : 'faqs';
  const isPolicies = activeSommelierTab === 'policies';

  document.querySelectorAll('.sommelier-tab-btn').forEach(btn => {
    const active = btn.dataset.sommelierTab === activeSommelierTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  document.getElementById('sommelierPanelFaqs')?.classList.toggle('hidden', isPolicies);
  document.getElementById('sommelierPanelPolicies')?.classList.toggle('hidden', !isPolicies);

  const subhead = document.getElementById('sommelierSubhead');
  if (subhead) {
    subhead.textContent = isPolicies
      ? 'Policies injected directly into the AI Sommelier context'
      : 'Manage instant rule-based FAQs for the AI Sommelier';
  }

  if (isPolicies) {
    await renderAdminPolicies();
  } else {
    await loadAdminFaqsTable();
  }
}

export async function renderAdminFaqs() {
  await setSommelierTab(activeSommelierTab);
}

function openWineFormModal(wine = null) {
  editingWineId = wine ? wine.productId : null;
  document.getElementById('adminWineModalTitle').textContent = wine ? `Edit: ${wine.wineName}` : 'Add New Wine';
  document.getElementById('awName').value = wine?.wineName || '';
  document.getElementById('awCategory').value = wine?.category || '';
  document.getElementById('awPrice').value = wine ? wine.price : '';
  document.getElementById('awStock').value = wine ? wine.stockQuantity : '';
  document.getElementById('awImageUrl').value = wine?.imageUrl || '';
  document.getElementById('awDesc').value = wine?.description || '';

  const fileInput = document.getElementById('awImageFile');
  if (fileInput) fileInput.value = '';

  const preview = document.getElementById('awImagePreview');
  if (preview) {
    preview.innerHTML = wine?.imageUrl
      ? `<img src="${escapeHtml(wine.imageUrl)}" alt="Preview" /><span>Current photo</span>`
      : 'No custom photo';
  }

  document.getElementById('adminWineModal')?.classList.remove('hidden');
}

function compressImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxW = 420;
        const maxH = 560;
        let { width, height } = img;
        const scale = Math.min(1, maxW / width, maxH / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/webp', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function initAdmin() {
  document.getElementById('lowStockList')?.addEventListener('click', e => {
    const row = e.target.closest('[data-quick-restock]');
    if (!row) return;
    e.stopPropagation();
    const wine = getCachedWines().find(w => w.productId === Number(row.dataset.quickRestock));
    window.location.hash = '#admin-inventory';
    if (wine && isStrictAdmin()) openWineFormModal(wine);
  });

  document.getElementById('kpiPendingCard')?.addEventListener('click', () => {
    window.location.hash = '#admin-orders';
  });

  document.querySelectorAll('.chart-tab-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('.chart-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      chartMode = btn.dataset.chartMode || 'stock';
      await renderChart(getCachedWines(), adminOrdersCache);
    });
  });

  document.getElementById('invSearchInput')?.addEventListener('input', () => renderAdminInventory());
  document.getElementById('invCategoryFilter')?.addEventListener('change', () => renderAdminInventory());
  document.getElementById('openAddWineModalBtn')?.addEventListener('click', () => openWineFormModal(null));

  document.getElementById('awImageFile')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      document.getElementById('awImageUrl').value = dataUrl;
      const preview = document.getElementById('awImagePreview');
      if (preview) preview.innerHTML = `<img src="${dataUrl}" alt="Bottle preview" /><span>Ready to save</span>`;
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('adminWineForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const rawImage = document.getElementById('awImageUrl').value.trim();
    const payload = {
      wineName: document.getElementById('awName').value.trim(),
      category: document.getElementById('awCategory').value.trim(),
      price: parseFloat(document.getElementById('awPrice').value),
      stockQuantity: parseInt(document.getElementById('awStock').value, 10),
      description: document.getElementById('awDesc').value.trim() || null
    };

    try {
      let savedId = editingWineId;
      if (editingWineId) {
        await apiRequest(`/api/v1/Wines/${editingWineId}`, { method: 'PUT', body: payload });
        showToast('Wine vintage updated.', 'success', 'Inventory Updated');
      } else {
        const created = await apiRequest('/api/v1/Wines', { method: 'POST', body: payload });
        savedId = Number(created?.productId ?? created?.id ?? 0);
        showToast('New wine added to cellar.', 'success', 'Wine Added');
      }
      if (savedId) {
        setCustomWineImage(savedId, rawImage);
      }
      document.getElementById('adminWineModal')?.classList.add('hidden');
      await renderAdminInventory();
    } catch (err) {
      showToast(err.message || 'Failed to save wine.', 'error');
    }
  });

  document.getElementById('adminInventoryTbody')?.addEventListener('click', async e => {
    const restockBtn = e.target.closest('[data-restock-wine]');
    const editBtn = e.target.closest('[data-edit-wine]');
    const delBtn = e.target.closest('[data-delete-wine]');
    const wines = getCachedWines();

    if (restockBtn) {
      const id = Number(restockBtn.dataset.restockWine);
      const wine = wines.find(w => w.productId === id);
      if (!wine) return;
      try {
        if (isStrictAdmin()) {
          await apiRequest(`/api/v1/Wines/${id}`, {
            method: 'PUT',
            body: {
              wineName: wine.wineName,
              description: wine.description || null,
              price: wine.price,
              stockQuantity: wine.stockQuantity + 10,
              category: wine.category
            }
          });
        } else {
          await apiRequest(`/api/Staff/inventory/${id}`, {
            method: 'PUT',
            body: JSON.stringify(wine.stockQuantity + 10)
          });
        }
        showToast(`Added +10 bottles to ${wine.wineName}.`, 'success', 'Restocked');
        await renderAdminInventory();
      } catch (err) {
        showToast(err.message || 'Restock failed.', 'error');
      }
    } else if (editBtn) {
      const wine = wines.find(w => w.productId === Number(editBtn.dataset.editWine));
      if (wine) openWineFormModal(wine);
    } else if (delBtn) {
      const id = Number(delBtn.dataset.deleteWine);
      const wine = wines.find(w => w.productId === id);
      if (!wine) return;

      const ok = await showConfirmModal({
        title: 'Remove Vintage?',
        message: `Remove "${wine.wineName}" from the cellar catalog?`,
        confirmText: 'Delete Wine',
        cancelText: 'Keep Wine',
        danger: true
      });
      if (!ok) return;

      try {
        await apiRequest(`/api/v1/Wines/${id}`, { method: 'DELETE' });
        setCustomWineImage(id, '');
        showToast('Wine removed.', 'info', 'Inventory Updated');
        await renderAdminInventory();
      } catch (err) {
        showToast(err.message || 'Unable to delete wine.', 'error');
      }
    }
  });

  document.getElementById('ordSearchInput')?.addEventListener('input', () => renderAdminOrders());
  document.getElementById('ordStatusFilter')?.addEventListener('change', () => renderAdminOrders());
  document.getElementById('adminRefreshOrdersBtn')?.addEventListener('click', () => renderAdminOrders());

  document.getElementById('adminOrdersTbody')?.addEventListener('change', async e => {
    const sel = e.target.closest('[data-order-status]');
    if (!sel) return;
    const orderId = Number(sel.dataset.orderStatus);
    const status = sel.value;
    try {
      await apiRequest(`/api/v1/Orders/${orderId}/status`, {
        method: 'PUT',
        body: JSON.stringify(status)
      });
      showToast(`Order #${orderId} updated to ${status}.`, 'success', 'Status Updated');
      await renderAdminOrders();
    } catch (err) {
      showToast(err.message || 'Failed to update status.', 'error');
      await renderAdminOrders();
    }
  });

  document.getElementById('adminOrdersTbody')?.addEventListener('click', async e => {
    const btn = e.target.closest('[data-admin-view-order]');
    if (!btn) return;
    const orderId = Number(btn.dataset.adminViewOrder);
    const cached = adminOrdersCache.find(o => o.orderId === orderId) || null;
    await openOrderDetailModal(orderId, true, cached);
  });

  // USERS & ROLES EVENTS
  document.getElementById('usrSearchInput')?.addEventListener('input', () => renderAdminUsers(false));
  document.getElementById('usrRoleFilter')?.addEventListener('change', () => renderAdminUsers(false));
  document.getElementById('adminRefreshUsersBtn')?.addEventListener('click', () => renderAdminUsers(true));

  document.getElementById('adminUsersTbody')?.addEventListener('change', async e => {
    const sel = e.target.closest('[data-user-role]');
    if (!sel) return;
    const userId = Number(sel.dataset.userRole);
    const roleId = Number(sel.value);
    try {
      await apiRequest(`/api/Admin/users/${userId}/role`, {
        method: 'PUT',
        body: JSON.stringify(roleId)
      });
      showToast(`Updated account role to ${roleId === 2 ? 'Staff' : 'Customer'}.`, 'success', 'Role Updated');
      await renderAdminUsers(true);
    } catch (err) {
      showToast(err.message || 'Unable to change role.', 'error');
      await renderAdminUsers(true);
    }
  });

  document.getElementById('adminUsersTbody')?.addEventListener('click', async e => {
    const delBtn = e.target.closest('[data-delete-user]');
    if (!delBtn) return;
    const id = Number(delBtn.dataset.deleteUser);
    const user = adminUsersCache.find(u => Number(u.userId) === id);
    if (!user) return;

    const ok = await showConfirmModal({
      title: 'Delete Account?',
      message: `Delete "${user.fullName}" (${user.email}) permanently?`,
      confirmText: 'Delete Account',
      cancelText: 'Cancel',
      danger: true
    });
    if (!ok) return;

    try {
      await apiRequest(`/api/admin/customers/${id}`, { method: 'DELETE' });
      showToast('Account deleted.', 'info', 'Users Updated');
      await renderAdminUsers(true);
    } catch (err) {
      showToast(err.message || 'Unable to delete account.', 'error');
    }
  });

  // SOMMELIER FAQS EVENTS
  document.getElementById('adminFaqForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const qInput = document.getElementById('faqQuestionInput');
    const aInput = document.getElementById('faqAnswerInput');
    const question = qInput.value.trim();
    const answer = aInput.value.trim();
    if (!question || !answer) return;

    try {
      await apiRequest('/api/Admin/faqs', {
        method: 'POST',
        body: { question, answer }
      });
      qInput.value = '';
      aInput.value = '';
      showToast('FAQ saved to Sommelier knowledge base.', 'success', 'FAQ Added');
      await loadAdminFaqsTable();
    } catch (err) {
      showToast(err.message || 'Failed to add FAQ.', 'error');
    }
  });

  document.getElementById('adminFaqsTbody')?.addEventListener('click', async e => {
    const delBtn = e.target.closest('[data-delete-faq]');
    if (!delBtn) return;
    const faqId = Number(delBtn.dataset.deleteFaq);

    const ok = await showConfirmModal({
      title: `Delete FAQ #${faqId}?`,
      message: 'This question will be removed from the Sommelier knowledge base.',
      confirmText: 'Delete FAQ',
      cancelText: 'Keep FAQ',
      danger: true
    });
    if (!ok) return;

    try {
      await apiRequest(`/api/Admin/faqs/${faqId}`, { method: 'DELETE' });
      showToast('FAQ removed.', 'info', 'FAQs Updated');
      await loadAdminFaqsTable();
    } catch (err) {
      showToast(err.message || 'Failed to delete FAQ.', 'error');
    }
  });

  // SOMMELIER SUB-TAB SWITCHER (FAQS | BUSINESS POLICIES)
  document.querySelectorAll('.sommelier-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => setSommelierTab(btn.dataset.sommelierTab));
  });

  document.getElementById('policyCancelEditBtn')?.addEventListener('click', resetPolicyForm);

  document.getElementById('adminPolicyForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const topicInput = document.getElementById('policyTopicInput');
    const contentInput = document.getElementById('policyContentInput');
    const topic = topicInput.value.trim();
    const content = contentInput.value.trim();
    if (!topic || !content) return;

    try {
      if (editingPolicyId) {
        await apiRequest(`/api/Chatbot/policies/${editingPolicyId}`, {
          method: 'PUT',
          body: { topic, content }
        });
        showToast('Business policy updated.', 'success', 'Policy Updated');
      } else {
        await apiRequest('/api/Chatbot/policies', {
          method: 'POST',
          body: { topic, content }
        });
        showToast('Policy added to AI Sommelier context.', 'success', 'Policy Added');
      }
      resetPolicyForm();
      await renderAdminPolicies();
    } catch (err) {
      showToast(err.message || 'Failed to save policy.', 'error');
    }
  });

  document.getElementById('adminPoliciesTbody')?.addEventListener('click', async e => {
    const editBtn = e.target.closest('[data-edit-policy]');
    const delBtn = e.target.closest('[data-delete-policy]');

    if (editBtn) {
      const id = Number(editBtn.dataset.editPolicy);
      const policy = adminPoliciesCache.find(p => Number(p.policyId) === id);
      if (!policy) return;

      editingPolicyId = id;
      document.getElementById('policyTopicInput').value = policy.topic || '';
      document.getElementById('policyContentInput').value = policy.content || '';
      document.getElementById('policySubmitBtn').textContent = 'Save Policy';
      document.getElementById('policyCancelEditBtn')?.classList.remove('hidden');
      document.getElementById('policyTopicInput')?.focus();
    } else if (delBtn) {
      const id = Number(delBtn.dataset.deletePolicy);
      const policy = adminPoliciesCache.find(p => Number(p.policyId) === id);
      const ok = await showConfirmModal({
        title: `Delete Policy #${id}?`,
        message: `Remove "${policy?.topic || 'this policy'}" from the AI Sommelier context?`,
        confirmText: 'Delete Policy',
        cancelText: 'Keep Policy',
        danger: true
      });
      if (!ok) return;

      try {
        await apiRequest(`/api/Chatbot/policies/${id}`, { method: 'DELETE' });
        if (editingPolicyId === id) resetPolicyForm();
        showToast('Policy removed.', 'info', 'Policies Updated');
        await renderAdminPolicies();
      } catch (err) {
        showToast(err.message || 'Failed to delete policy.', 'error');
      }
    }
  });
}