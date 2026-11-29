import { apiRequest, formatCurrency, escapeHtml, renderWineVisual, normalizeWine, observeScrollReveals, showToast } from './api.js';
import { addToBasket } from './basket.js';

let winesCache = [];

export function getCachedWines() {
  return winesCache;
}

export async function loadWines(force = false) {
  if (winesCache.length && !force) return winesCache;
  try {
    const res = await apiRequest('/api/v1/Wines');
    const list = Array.isArray(res) ? res : (res?.items || res?.data || []);
    winesCache = list.map(normalizeWine).filter(Boolean);
    populateCategoryOptions();
    return winesCache;
  } catch (err) {
    showToast(err.message || 'Unable to load cellar catalog.', 'error');
    return winesCache;
  }
}

function populateCategoryOptions() {
  const categories = [...new Set(winesCache.map(w => w.category).filter(Boolean))].sort();
  ['catCategorySelect', 'invCategoryFilter'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = sel.value || 'All';
    sel.innerHTML = '<option value="All">All Categories</option>' +
      categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (categories.includes(prev)) sel.value = prev;
  });
}

function getStockBadge(stock) {
  if (stock <= 0) return { cls: 'out', text: 'Sold Out' };
  if (stock < 10) return { cls: 'low', text: `Only ${stock} Left` };
  return { cls: 'ok', text: `${stock} In Cellar` };
}

function buildWineCardHtml(wine, index) {
  const badge = getStockBadge(wine.stockQuantity);
  const outOfStock = wine.stockQuantity <= 0;
  return `
    <article class="scrapbook-card reveal-on-scroll" style="--stagger:${Math.min(index * 70, 350)}ms;">
      <div class="washi-tape" aria-hidden="true"></div>
      <div class="scrap-photo" data-open-wine="${wine.productId}" style="cursor:pointer;">
        <div class="scrap-photo-inner">
          ${renderWineVisual(wine, 'card')}
          <span class="ink-stamp ${badge.cls}">${badge.text}</span>
        </div>
      </div>
      <div class="scrap-meta-row">
        <span class="scrap-cat-tag">${escapeHtml(wine.category)}</span>
      </div>
      <h4 class="scrap-title" data-open-wine="${wine.productId}" style="cursor:pointer;">${escapeHtml(wine.wineName)}</h4>
      <p class="scrap-note">${escapeHtml(wine.description || 'Estate-bottled reserve vintage.')}</p>
      <div class="scrap-footer">
        <span class="price-ticket">${formatCurrency(wine.price)}</span>
        <div class="scrap-btn-row">
          <button class="btn-scrap-notes" data-open-wine="${wine.productId}" type="button">Notes</button>
          <button class="btn-scrap-basket" data-add-wine="${wine.productId}" type="button" ${outOfStock ? 'disabled' : ''}>
            ${outOfStock ? 'Sold Out' : '+ Basket'}
          </button>
        </div>
      </div>
    </article>
  `;
}

export async function renderHomeView() {
  const wines = await loadWines(true);
  const highlights = document.getElementById('heroHighlights');
  const heroArt = document.getElementById('heroBottleArt');
  const grid = document.getElementById('bestSellersGrid');

  const categoriesCount = new Set(wines.map(w => w.category)).size;
  const inStockCount = wines.filter(w => w.stockQuantity > 0).length;

  if (highlights) {
    highlights.innerHTML = `
      <span class="highlight-chip"><strong>${wines.length}</strong> Cellar Labels</span>
      <span class="highlight-chip"><strong>${categoriesCount}</strong> Varietal Styles</span>
      <span class="highlight-chip"><strong>${inStockCount}</strong> Ready to Ship</span>
    `;
  }

  const featured = wines.find(w => w.stockQuantity > 0) || wines[0] || { wineName: 'Reserve Cabernet', category: 'Red Wine' };
  if (heroArt) {
    heroArt.innerHTML = renderWineVisual(featured, 'hero');
  }

  if (grid) {
    const bestSellers = [...wines]
      .sort((a, b) => (b.stockQuantity > 0) - (a.stockQuantity > 0) || b.price - a.price)
      .slice(0, 4);

    grid.innerHTML = bestSellers.length
      ? bestSellers.map((w, i) => buildWineCardHtml(w, i)).join('')
      : '<div class="empty-box full-span">No vintages are currently listed in the cellar.</div>';

    observeScrollReveals(grid);
  }
}

export async function renderCatalogView(forceRefresh = true) {
  await loadWines(forceRefresh);
  const search = (document.getElementById('catSearchInput')?.value || '').trim().toLowerCase();
  const category = document.getElementById('catCategorySelect')?.value || 'All';
  const minPrice = parseFloat(document.getElementById('catMinPrice')?.value);
  const maxPrice = parseFloat(document.getElementById('catMaxPrice')?.value);
  const avail = document.getElementById('catAvailSelect')?.value || 'all';
  const sort = document.getElementById('catSortSelect')?.value || 'default';

  let filtered = winesCache.filter(w => {
    if (search && !w.wineName.toLowerCase().includes(search) && !w.description.toLowerCase().includes(search) && !w.category.toLowerCase().includes(search)) {
      return false;
    }
    if (category !== 'All' && w.category !== category) return false;
    if (!Number.isNaN(minPrice) && w.price < minPrice) return false;
    if (!Number.isNaN(maxPrice) && w.price > maxPrice) return false;
    if (avail === 'in' && w.stockQuantity <= 0) return false;
    if (avail === 'low' && (w.stockQuantity <= 0 || w.stockQuantity >= 10)) return false;
    if (avail === 'out' && w.stockQuantity > 0) return false;
    return true;
  });

  if (sort === 'price-asc') filtered.sort((a, b) => a.price - b.price);
  else if (sort === 'price-desc') filtered.sort((a, b) => b.price - a.price);
  else if (sort === 'name-asc') filtered.sort((a, b) => a.wineName.localeCompare(b.wineName));

  const countEl = document.getElementById('catalogResultCount');
  if (countEl) {
    countEl.textContent = `Showing ${filtered.length} of ${winesCache.length} cellar vintages`;
  }

  const grid = document.getElementById('catalogGrid');
  if (grid) {
    grid.innerHTML = filtered.length
      ? filtered.map((w, i) => buildWineCardHtml(w, i)).join('')
      : '<div class="empty-box full-span">No wines match your active filters. Try resetting your search.</div>';

    observeScrollReveals(grid);
  }
}

export function openWineModal(productId) {
  const wine = winesCache.find(w => w.productId === Number(productId));
  const modal = document.getElementById('wineDetailModal');
  const body = document.getElementById('wineDetailBody');
  if (!wine || !modal || !body) return;

  const badge = getStockBadge(wine.stockQuantity);
  const outOfStock = wine.stockQuantity <= 0;

  body.innerHTML = `
    <div class="wine-modal-grid">
      <div class="wine-modal-art">${renderWineVisual(wine, 'modal')}</div>
      <div class="stack-12">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="cat-pill">${escapeHtml(wine.category)}</span>
          <span class="stock-badge stock-${badge.cls}">${badge.text}</span>
        </div>
        <h2 class="serif-heading" style="font-size:1.85rem;line-height:1.15;">${escapeHtml(wine.wineName)}</h2>
        <div class="wine-card-price" style="font-size:1.35rem;">${formatCurrency(wine.price)} <small class="muted-text">/ 750ml bottle</small></div>
        <p style="font-size:0.92rem;color:var(--text-dark);line-height:1.6;">
          ${escapeHtml(wine.description || 'Crafted in small estate batches with balanced oak tannins and a lingering finish.')}
        </p>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:6px;">
          <div class="qty-stepper">
            <button id="modalQtyMinus" type="button" ${outOfStock ? 'disabled' : ''}>−</button>
            <span id="modalQtyVal">1</span>
            <button id="modalQtyPlus" type="button" ${outOfStock ? 'disabled' : ''}>+</button>
          </div>
          <button id="modalAddBasketBtn" class="btn-crimson" type="button" ${outOfStock ? 'disabled' : ''}>
            ${outOfStock ? 'Out of Stock' : 'Add to Basket'}
          </button>
        </div>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');

  let qty = 1;
  const maxQty = Math.max(1, wine.stockQuantity);
  const valEl = document.getElementById('modalQtyVal');
  document.getElementById('modalQtyMinus')?.addEventListener('click', () => {
    if (qty > 1) {
      qty--;
      valEl.textContent = String(qty);
    }
  });
  document.getElementById('modalQtyPlus')?.addEventListener('click', () => {
    if (qty < maxQty) {
      qty++;
      valEl.textContent = String(qty);
    }
  });
  document.getElementById('modalAddBasketBtn')?.addEventListener('click', async () => {
    await addToBasket(wine, qty);
    modal.classList.add('hidden');
  });
}

export function initCatalog() {
  ['catSearchInput', 'catCategorySelect', 'catMinPrice', 'catMaxPrice', 'catAvailSelect', 'catSortSelect'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => renderCatalogView(false));
  });

  document.getElementById('catResetBtn')?.addEventListener('click', () => {
    document.getElementById('catSearchInput').value = '';
    document.getElementById('catCategorySelect').value = 'All';
    document.getElementById('catMinPrice').value = '';
    document.getElementById('catMaxPrice').value = '';
    document.getElementById('catAvailSelect').value = 'all';
    document.getElementById('catSortSelect').value = 'default';
    renderCatalogView(false);
  });

  document.addEventListener('click', async e => {
    const openBtn = e.target.closest('[data-open-wine]');
    if (openBtn) {
      openWineModal(openBtn.dataset.openWine);
      return;
    }

    const addBtn = e.target.closest('[data-add-wine]');
    if (addBtn && !addBtn.disabled) {
      const id = Number(addBtn.dataset.addWine);
      const wine = winesCache.find(w => w.productId === id);
      if (wine) await addToBasket(wine, 1);
    }
  });
}