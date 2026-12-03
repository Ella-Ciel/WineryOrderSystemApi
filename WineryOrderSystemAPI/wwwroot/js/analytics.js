import {
  apiRequest,
  getUser,
  formatCurrency,
  normalizeOrder,
  showToast
} from './api.js';
import { loadWines } from './catalog.js';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EXCLUDED_YEARS = new Set([2024, 2025]);

let monthlyChart = null;
let categoryChart = null;
let topWinesChart = null;

function isStrictAdmin() {
  return String(getUser()?.role || '').toLowerCase() === 'admin';
}

function formatCompactPhp(val) {
  const num = Number(val) || 0;
  if (num >= 1_000_000) return `₱${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 100_000) return `₱${(num / 1_000).toFixed(1)}k`;
  return `₱${Math.round(num).toLocaleString('en-PH')}`;
}

function truncateLabel(text, maxLen = 20) {
  const str = String(text || '').trim();
  return str.length > maxLen ? `${str.slice(0, maxLen - 1).trimEnd()}…` : str;
}

function mergeCategoryRows(rows) {
  const merged = new Map();
  rows.forEach(r => {
    const raw = String(r.category || 'Uncategorized').trim();
    const key = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const displayLabel = key === 'rose wine' ? 'Rosé Wine' : raw;

    const existing = merged.get(key);
    if (existing) {
      existing.revenue += Number(r.revenue || 0);
      existing.qty += Number(r.qty || 0);
    } else {
      merged.set(key, {
        category: displayLabel,
        revenue: Number(r.revenue || 0),
        qty: Number(r.qty || 0)
      });
    }
  });
  return [...merged.values()].sort((a, b) => b.revenue - a.revenue);
}

function destroyAnalyticsCharts() {
  if (monthlyChart) {
    monthlyChart.destroy();
    monthlyChart = null;
  }
  if (categoryChart) {
    categoryChart.destroy();
    categoryChart = null;
  }
  if (topWinesChart) {
    topWinesChart.destroy();
    topWinesChart = null;
  }
}

async function fetchLiveFallbackOrders() {
  const endpoint = isStrictAdmin() ? '/api/admin/orders' : '/api/Staff/orders';
  try {
    const res = await apiRequest(endpoint);
    const list = Array.isArray(res) ? res : (res?.items || res?.data || []);
    return list.map(normalizeOrder).filter(Boolean);
  } catch {
    return [];
  }
}

function renderMonthlyAreaChart(rows) {
  const canvas = document.getElementById('analyticsMonthlyChart');
  if (!canvas || typeof Chart === 'undefined') return;

  const ctx = canvas.getContext('2d');
  const labels = rows.length ? rows.map(r => r.label) : ['No Data'];
  const revenues = rows.length ? rows.map(r => r.revenue) : [0];
  const quantities = rows.length ? rows.map(r => r.qty) : [0];
  const orderCounts = rows.length ? rows.map(r => r.orders) : [0];

  const areaGrad = ctx.createLinearGradient(0, 0, 0, 260);
  areaGrad.addColorStop(0, 'rgba(235, 214, 183, 0.42)');
  areaGrad.addColorStop(0.75, 'rgba(169, 146, 125, 0.12)');
  areaGrad.addColorStop(1, 'rgba(73, 17, 28, 0.02)');

  monthlyChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Monthly Revenue',
        data: revenues,
        borderColor: '#ebd6b7',
        backgroundColor: areaGrad,
        fill: true,
        tension: 0.36,
        borderWidth: 2.5,
        pointRadius: 4.5,
        pointHoverRadius: 7,
        pointBackgroundColor: '#49111c',
        pointBorderColor: '#ebd6b7',
        pointBorderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 550, easing: 'easeOutQuart' },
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
              const i = item.dataIndex;
              return [
                ` Revenue: ${formatCurrency(revenues[i])}`,
                ` Bottles Sold: ${quantities[i].toLocaleString('en-PH')} btl`,
                ` Orders: ${orderCounts[i].toLocaleString('en-PH')}`
              ];
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: 'rgba(169, 146, 125, 0.25)' },
          ticks: {
            color: '#f2f4f3',
            font: { family: 'DM Sans', size: 11 }
          }
        },
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(169, 146, 125, 0.14)' },
          border: { display: false },
          ticks: {
            color: 'rgba(242, 244, 243, 0.8)',
            font: { family: 'DM Sans', size: 10 },
            callback: v => formatCompactPhp(v)
          }
        }
      }
    }
  });
}

function renderCategoryDoughnutChart(rows) {
  const canvas = document.getElementById('analyticsCategoryChart');
  if (!canvas || typeof Chart === 'undefined') return;

  const ctx = canvas.getContext('2d');
  const labels = rows.length ? rows.map(r => r.category) : ['No Revenue'];
  const values = rows.length ? rows.map(r => r.revenue) : [0];
  const quantities = rows.length ? rows.map(r => r.qty) : [0];
  const totalRev = values.reduce((s, v) => s + v, 0);

  const centerTextPlugin = {
    id: 'analyticsDoughnutCenter',
    afterDraw(chart) {
      const meta = chart.getDatasetMeta(0);
      if (!meta?.data?.length) return;
      const { x, y } = meta.data[0];
      const { ctx: c } = chart;
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#ebd6b7';
      c.font = '700 15px "Cormorant Garamond", Georgia, serif';
      c.fillText(formatCompactPhp(totalRev), x, y - 5);
      c.fillStyle = 'rgba(242, 244, 243, 0.65)';
      c.font = '600 8px "DM Sans", sans-serif';
      c.fillText('TOTAL REVENUE', x, y + 10);
      c.restore();
    }
  };

  categoryChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: totalRev > 0 ? values : [1],
        backgroundColor: totalRev > 0
          ? ['#ebd6b7', '#c2986d', '#a9555b', '#7b2f3d', '#6e5c4a', '#d8b482']
          : ['rgba(169, 146, 125, 0.2)'],
        borderColor: '#2a070f',
        borderWidth: 2,
        borderRadius: 4,
        spacing: 2,
        hoverOffset: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      animation: { duration: 600, easing: 'easeOutQuart' },
      plugins: {
        legend: {
          display: true,
          position: 'right',
          labels: {
            color: '#f2f4f3',
            boxWidth: 9,
            boxHeight: 9,
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 7,
            font: { family: 'DM Sans', size: 10.5 },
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
              const i = item.dataIndex;
              const pct = totalRev > 0 ? ((values[i] / totalRev) * 100).toFixed(1) : '0.0';
              return ` ${formatCurrency(values[i])} (${pct}%) · ${quantities[i]} btl`;
            }
          }
        }
      }
    },
    plugins: [centerTextPlugin]
  });
}

function renderTopWinesBarChart(rows) {
  const canvas = document.getElementById('analyticsTopWinesChart');
  if (!canvas || typeof Chart === 'undefined') return;

  const ctx = canvas.getContext('2d');
  const topRows = rows.slice(0, 5);
  const fullNames = topRows.length ? topRows.map(r => r.wineName) : ['No Sales Yet'];
  const shortLabels = fullNames.map(name => truncateLabel(name, 22));
  const qtyValues = topRows.length ? topRows.map(r => r.qty) : [0];
  const revValues = topRows.length ? topRows.map(r => r.revenue) : [0];

  const barGrad = ctx.createLinearGradient(0, 0, 360, 0);
  barGrad.addColorStop(0, '#9e3b49');
  barGrad.addColorStop(1, '#ebd6b7');

  const barDecorPlugin = {
    id: 'analyticsTopWinesDecor',
    beforeDatasetsDraw(chart) {
      const { ctx: c, chartArea } = chart;
      const meta = chart.getDatasetMeta(0);
      if (!meta?.data?.length || !chartArea) return;
      c.save();
      c.fillStyle = 'rgba(255, 252, 242, 0.06)';
      meta.data.forEach(bar => {
        const h = bar.height || 12;
        const r = Math.min(5, h / 2);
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
      c.font = '600 10.5px "DM Sans", sans-serif';
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillStyle = '#ebd6b7';
      meta.data.forEach((bar, i) => {
        c.fillText(`${qtyValues[i]} btl · ${formatCompactPhp(revValues[i])}`, chartArea.right + 8, bar.y);
      });
      c.restore();
    }
  };

  topWinesChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: shortLabels,
      datasets: [{
        label: 'Bottles Sold',
        data: qtyValues,
        backgroundColor: barGrad,
        borderRadius: 5,
        borderSkipped: false,
        barThickness: 12,
        maxBarThickness: 14
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 550, easing: 'easeOutQuart' },
      layout: { padding: { top: 2, bottom: 2, left: 2, right: 102 } },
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
            title: items => fullNames[items[0]?.dataIndex ?? 0] || '',
            label: item => {
              const i = item.dataIndex;
              return ` ${qtyValues[i]} bottles sold • ${formatCurrency(revValues[i])}`;
            }
          }
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          suggestedMax: Math.max(...qtyValues, 5) * 1.15,
          display: false,
          grid: { display: false }
        },
        y: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: '#f2f4f3',
            padding: 6,
            autoSkip: false,
            font: { family: 'Cormorant Garamond', size: 12.5, weight: '600' }
          }
        }
      }
    },
    plugins: [barDecorPlugin]
  });
}

export async function renderAdminAnalytics() {
  destroyAnalyticsCharts();

  const [olapCategory, olapTop, olapMonthly, wines] = await Promise.all([
    apiRequest('/api/Analytics/sales-by-category').catch(() => null),
    apiRequest('/api/Analytics/sales-report').catch(() => null),
    apiRequest('/api/Analytics/monthly-sales').catch(() => null),
    loadWines(false).catch(() => [])
  ]);

  const filteredOlapMonthly = Array.isArray(olapMonthly)
    ? olapMonthly.filter(r => !EXCLUDED_YEARS.has(Number(r.year)))
    : [];

  const hasOlapCategory = Array.isArray(olapCategory) && olapCategory.length > 0;
  const hasOlapTop = Array.isArray(olapTop) && olapTop.length > 0;
  const hasOlapMonthly = filteredOlapMonthly.length > 0;

  let liveOrders = [];
  if (!hasOlapCategory || !hasOlapTop || !hasOlapMonthly) {
    liveOrders = await fetchLiveFallbackOrders();
  }
  const validOrders = liveOrders.filter(o => {
    if (o.status === 'Cancelled' || o.status === 'PaymentExpired') return false;
    const d = new Date(o.orderDate);
    if (!Number.isNaN(d.getTime()) && EXCLUDED_YEARS.has(d.getFullYear())) return false;
    return true;
  });
  const wineCatMap = new Map(wines.map(w => [w.productId, w.category || 'Uncategorized']));

  // 1. Monthly Trend Rows
  let monthlyRows = [];
  if (hasOlapMonthly) {
    monthlyRows = filteredOlapMonthly.map(r => {
      const m = Math.max(1, Math.min(12, Number(r.month || 1)));
      return {
        label: `${MONTH_SHORT[m - 1]} ${r.year || ''}`.trim(),
        revenue: Number(r.totalRevenue || 0),
        qty: Number(r.totalQuantitySold || 0),
        orders: Number(r.orderCount || 0)
      };
    });
  } else {
    const byMonth = {};
    validOrders.forEach(o => {
      const d = new Date(o.orderDate);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!byMonth[key]) {
        byMonth[key] = {
          key,
          label: `${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`,
          revenue: 0,
          qty: 0,
          orders: 0
        };
      }
      byMonth[key].revenue += Number(o.totalAmount) || 0;
      byMonth[key].qty += o.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
      byMonth[key].orders += 1;
    });
    monthlyRows = Object.values(byMonth).sort((a, b) => a.key.localeCompare(b.key));
  }

  // 2. Category Revenue Rows (merged to combine Rose Wine + Rosé Wine)
  let rawCategoryRows = [];
  if (hasOlapCategory) {
    rawCategoryRows = olapCategory.map(r => ({
      category: r.category || 'Uncategorized',
      revenue: Number(r.totalRevenue || 0),
      qty: Number(r.totalQuantitySold || 0)
    }));
  } else {
    const byCat = {};
    validOrders.forEach(o => {
      o.items.forEach(it => {
        const cat = wineCatMap.get(it.productId) || 'Uncategorized';
        if (!byCat[cat]) byCat[cat] = { category: cat, revenue: 0, qty: 0 };
        byCat[cat].revenue += Number(it.subtotal) || 0;
        byCat[cat].qty += Number(it.quantity) || 0;
      });
    });
    rawCategoryRows = Object.values(byCat);
  }
  const categoryRows = mergeCategoryRows(rawCategoryRows);

  // 3. Top-Selling Wines Rows
  let topRows = [];
  if (hasOlapTop) {
    topRows = [...olapTop]
      .map(r => ({
        wineName: r.wineName || 'Unknown',
        qty: Number(r.totalQuantitySold || 0),
        revenue: Number(r.totalRevenue || 0)
      }))
      .sort((a, b) => b.revenue - a.revenue);
  } else {
    const byWine = {};
    validOrders.forEach(o => {
      o.items.forEach(it => {
        const name = it.wineName || `Bottle #${it.productId}`;
        if (!byWine[name]) byWine[name] = { wineName: name, qty: 0, revenue: 0 };
        byWine[name].qty += Number(it.quantity) || 0;
        byWine[name].revenue += Number(it.subtotal) || 0;
      });
    });
    topRows = Object.values(byWine).sort((a, b) => b.revenue - a.revenue);
  }

  // Keep sidebar totals populated on direct page reload
  const sideWines = document.getElementById('sideTotalWines');
  const sideOrders = document.getElementById('sideTotalOrders');
  const sideLow = document.getElementById('sideLowStock');

  if (sideWines) sideWines.textContent = String(wines.length);
  if (sideLow) sideLow.textContent = String(wines.filter(w => w.stockQuantity < 10).length);

  if (sideOrders && sideOrders.textContent.trim() === '0') {
    const ordersForCount = liveOrders.length ? liveOrders : await fetchLiveFallbackOrders();
    sideOrders.textContent = String(ordersForCount.length);
  }

  // Update KPI strip
  const totalRevenue = categoryRows.reduce((s, r) => s + r.revenue, 0);
  const totalBottles = topRows.reduce((s, r) => s + r.qty, 0);
  const totalOrders = monthlyRows.reduce((s, r) => s + r.orders, 0);
  const topVintage = topRows[0]?.wineName || '—';
  const usingOlap = hasOlapCategory || hasOlapTop || hasOlapMonthly;

  const kpiRev = document.getElementById('anKpiRevenue');
  const kpiBtl = document.getElementById('anKpiBottles');
  const kpiTop = document.getElementById('anKpiTopWine');
  const kpiOrd = document.getElementById('anKpiOrders');
  const srcBadge = document.getElementById('analyticsSourceBadge');

  if (kpiRev) kpiRev.textContent = formatCurrency(totalRevenue);
  if (kpiBtl) kpiBtl.textContent = `${totalBottles.toLocaleString('en-PH')} btl`;
  if (kpiTop) kpiTop.textContent = topVintage;
  if (kpiOrd) kpiOrd.textContent = String(totalOrders);
  if (srcBadge) {
    srcBadge.textContent = usingOlap ? 'OLAP Warehouse' : 'Live Order Ledger';
  }

  const subMonthly = document.getElementById('anMonthlySub');
  const subCat = document.getElementById('anCategorySub');
  const subTop = document.getElementById('anTopWinesSub');

  if (subMonthly) subMonthly.textContent = hasOlapMonthly ? 'Fact_Sales · Revenue & Orders by Month' : 'Live Ledger · Revenue & Orders by Month';
  if (subCat) subCat.textContent = hasOlapCategory ? 'Fact_Sales · Revenue Share by Varietal' : 'Live Ledger · Revenue Share by Varietal';
  if (subTop) subTop.textContent = hasOlapTop ? 'Fact_Sales · Ranked Best-Selling Bottles' : 'Live Ledger · Ranked Best-Selling Bottles';

  // Render 3 distinct Chart.js visualizations
  renderMonthlyAreaChart(monthlyRows);
  renderCategoryDoughnutChart(categoryRows);
  renderTopWinesBarChart(topRows);
}

export function initAdminAnalytics() {
  document.getElementById('adminRefreshAnalyticsBtn')?.addEventListener('click', async () => {
    await renderAdminAnalytics();
    showToast('Analytics refreshed.', 'info', 'Warehouse Analytics');
  });
}