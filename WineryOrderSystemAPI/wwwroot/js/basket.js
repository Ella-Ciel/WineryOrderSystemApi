import { apiRequest, isLoggedIn, getUser, setUser, formatCurrency, escapeHtml, renderWineVisual, isTrustedXenditUrl, showToast } from './api.js';
import { getCachedWines, loadWines } from './catalog.js';

const LOCAL_CART_KEY = 'ovc_guest_cart';
const GIFT_TIER_THRESHOLD = 3000;

const CHANNEL_NOTES = {
  GCASH: 'You will be redirected to Xendit to authorize via GCash QR code or MPIN.',
  MAYA: 'Pay instantly with your Maya wallet number and one-time PIN on Xendit.',
  CARD: 'Supports Visa, Mastercard, and JCB with 3D Secure authentication.',
  BPI: 'Direct online debit login via your BPI Online credentials.',
  UNIONBANK: 'Instant online bank transfer via UnionBank Online.'
};

function readLocalCart() {
  try {
    const raw = localStorage.getItem(LOCAL_CART_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeLocalCart(items) {
  localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(items));
}

async function getCartItems(forceWineRefresh = false) {
  await loadWines(forceWineRefresh);
  const wines = getCachedWines();
  const user = getUser();

  if (isLoggedIn() && user?.userId) {
    try {
      const res = await apiRequest(`/api/v1/Cart/${user.userId}`);
      const rawItems = Array.isArray(res) ? res : (res?.items || []);
      return rawItems.map(it => {
        const productId = Number(it.productId ?? it.wineId ?? 0);
        const catalogWine = wines.find(w => w.productId === productId);
        return {
          cartItemId: Number(it.cartItemId ?? 0),
          productId,
          wineName: catalogWine?.wineName || it.wineName || `Wine #${productId}`,
          category: catalogWine?.category || it.category || 'Wine',
          price: Number(it.unitPrice ?? catalogWine?.price ?? 0),
          stockQuantity: Number(it.availableStock ?? catalogWine?.stockQuantity ?? 99),
          imageUrl: catalogWine?.imageUrl || '',
          quantity: Number(it.quantity ?? 1)
        };
      }).filter(it => it.productId > 0 && it.quantity > 0);
    } catch {
      return [];
    }
  }

  return readLocalCart().map(it => {
    const productId = Number(it.productId ?? it.wineId ?? 0);
    const catalogWine = wines.find(w => w.productId === productId);
    return {
      cartItemId: productId,
      productId,
      wineName: catalogWine?.wineName || it.wineName || `Wine #${productId}`,
      category: catalogWine?.category || it.category || 'Wine',
      price: Number(catalogWine?.price ?? it.price ?? 0),
      stockQuantity: Number(catalogWine?.stockQuantity ?? 99),
      imageUrl: catalogWine?.imageUrl || it.imageUrl || '',
      quantity: Number(it.quantity ?? 1)
    };
  }).filter(it => it.productId > 0 && it.quantity > 0);
}

export async function syncBasketBadge() {
  const items = await getCartItems();
  const count = items.reduce((sum, it) => sum + it.quantity, 0);
  const badge = document.getElementById('navBasketBadge');
  if (badge) badge.textContent = String(count);
  return items;
}

export async function addToBasket(wine, qty = 1) {
  if (!wine || wine.stockQuantity <= 0) {
    showToast('This vintage is currently out of stock.', 'error');
    return;
  }

  const addQty = Math.max(1, Number(qty) || 1);
  const user = getUser();

  if (isLoggedIn() && user?.userId) {
    try {
      await apiRequest(`/api/v1/Cart/${user.userId}/items`, {
        method: 'POST',
        body: { productId: wine.productId, quantity: addQty }
      });
      await syncBasketBadge();
      showToast(`Added ${addQty} × ${wine.wineName} to basket.`);
      return;
    } catch (err) {
      showToast(err.message || 'Unable to add bottle to basket.', 'error');
      return;
    }
  }

  const cart = readLocalCart();
  const existing = cart.find(i => Number(i.productId ?? i.wineId) === wine.productId);
  const nextQty = Math.min(wine.stockQuantity, (existing ? existing.quantity : 0) + addQty);
  if (existing) {
    existing.productId = wine.productId;
    existing.quantity = nextQty;
  } else {
    cart.push({
      productId: wine.productId,
      wineName: wine.wineName,
      category: wine.category,
      price: wine.price,
      imageUrl: wine.imageUrl,
      quantity: nextQty
    });
  }
  writeLocalCart(cart);
  await syncBasketBadge();
  showToast(`Added ${addQty} × ${wine.wineName} to basket.`);
}

async function updateBasketItemQty(item, nextQty) {
  if (nextQty <= 0) {
    await removeBasketItem(item);
    return;
  }

  if (isLoggedIn() && item.cartItemId) {
    try {
      await apiRequest(`/api/v1/Cart/items/${item.cartItemId}`, {
        method: 'PUT',
        body: { quantity: nextQty }
      });
      await renderBasketView();
      return;
    } catch (err) {
      showToast(err.message || 'Failed to update quantity.', 'error');
      return;
    }
  }

  const cart = readLocalCart();
  const found = cart.find(i => Number(i.productId ?? i.wineId) === item.productId);
  if (found) found.quantity = nextQty;
  writeLocalCart(cart);
  await renderBasketView();
}

async function removeBasketItem(item) {
  if (isLoggedIn() && item.cartItemId) {
    try {
      await apiRequest(`/api/v1/Cart/items/${item.cartItemId}`, { method: 'DELETE' });
      await renderBasketView();
      return;
    } catch (err) {
      showToast(err.message || 'Failed to remove bottle.', 'error');
      return;
    }
  }

  const cart = readLocalCart().filter(i => Number(i.productId ?? i.wineId) !== item.productId);
  writeLocalCart(cart);
  await renderBasketView();
}

async function clearEntireBasket() {
  const user = getUser();
  if (isLoggedIn() && user?.userId) {
    try {
      await apiRequest(`/api/v1/Cart/${user.userId}/clear`, { method: 'DELETE' });
    } catch {
      const items = await getCartItems();
      for (const it of items) {
        if (it.cartItemId) {
          await apiRequest(`/api/v1/Cart/items/${it.cartItemId}`, { method: 'DELETE' }).catch(() => {});
        }
      }
    }
  }
  writeLocalCart([]);
  await syncBasketBadge();
}

export async function mergeGuestCartToServer() {
  const guestItems = readLocalCart();
  const user = getUser();
  if (!guestItems.length || !isLoggedIn() || !user?.userId) return;

  let synced = true;
  for (const item of guestItems) {
    try {
      await apiRequest(`/api/v1/Cart/${user.userId}/items`, {
        method: 'POST',
        body: {
          productId: Number(item.productId ?? item.wineId),
          quantity: Number(item.quantity)
        }
      });
    } catch {
      synced = false;
      break;
    }
  }
  if (synced) writeLocalCart([]);
  await syncBasketBadge();
}

function computeTotals(items) {
  const subtotal = items.reduce((sum, it) => sum + it.price * it.quantity, 0);
  const totalBottles = items.reduce((sum, it) => sum + it.quantity, 0);
  return { subtotal, totalBottles, grandTotal: subtotal };
}

export async function renderBasketView() {
  const items = await getCartItems(true);
  const count = items.reduce((sum, it) => sum + it.quantity, 0);
  const badge = document.getElementById('navBasketBadge');
  if (badge) badge.textContent = String(count);

  const listEl = document.getElementById('basketItemsList');
  const checkoutBtn = document.getElementById('proceedCheckoutBtn');
  if (!listEl) return;

  const { subtotal, totalBottles, grandTotal } = computeTotals(items);

  const fillEl = document.getElementById('freeShippingFill');
  const shipTextEl = document.getElementById('freeShippingText');
  if (fillEl && shipTextEl) {
    const pct = Math.min(100, Math.round((subtotal / GIFT_TIER_THRESHOLD) * 100));
    fillEl.style.width = `${pct}%`;
    if (subtotal >= GIFT_TIER_THRESHOLD) {
      shipTextEl.textContent = 'Complimentary estate wooden gift box unlocked!';
    } else {
      const remaining = GIFT_TIER_THRESHOLD - subtotal;
      shipTextEl.textContent = `Add ${formatCurrency(remaining)} more to unlock complimentary gift wrapping`;
    }
  }

  if (!items.length) {
    listEl.innerHTML = `
      <div class="empty-box">
        <h3 class="serif-heading" style="font-size:1.4rem;margin-bottom:6px;">Your Cellar Basket is Empty</h3>
        <p class="mb-16">Explore our estate reserve wines and add bottles to start your order.</p>
        <button class="btn-crimson" data-route="wines" type="button">Browse Wines Catalog</button>
      </div>
    `;
    if (checkoutBtn) checkoutBtn.disabled = true;
  } else {
    listEl.innerHTML = items.map(it => `
      <div class="card-light basket-item-card">
        <div class="basket-thumb">${renderWineVisual(it, 'thumb')}</div>
        <div>
          <span class="cat-pill">${escapeHtml(it.category)}</span>
          <h3 class="serif-heading mt-8" style="font-size:1.25rem;">${escapeHtml(it.wineName)}</h3>
          <p class="muted-text">${formatCurrency(it.price)} per bottle</p>
        </div>
        <div class="basket-item-right">
          <strong class="wine-card-price">${formatCurrency(it.price * it.quantity)}</strong>
          <div class="qty-stepper">
            <button type="button" data-basket-dec="${it.productId}">−</button>
            <span>${it.quantity}</span>
            <button type="button" data-basket-inc="${it.productId}" ${it.quantity >= it.stockQuantity ? 'disabled' : ''}>+</button>
          </div>
          <button class="btn-outline-dark btn-xs" type="button" data-basket-del="${it.productId}">Remove</button>
        </div>
      </div>
    `).join('');
    if (checkoutBtn) checkoutBtn.disabled = false;
  }

  document.getElementById('basketTotalItems').textContent = String(totalBottles);
  document.getElementById('basketSubtotal').textContent = formatCurrency(subtotal);
  document.getElementById('basketShippingFee').textContent = 'Complimentary';
  document.getElementById('basketGrandTotal').textContent = formatCurrency(grandTotal);
}

export async function renderCheckoutView() {
  const items = await getCartItems(true);
  if (!items.length) {
    showToast('Your basket is empty.', 'error');
    window.location.hash = '#wines';
    return;
  }

  const user = getUser();
  if (user) {
    const nameEl = document.getElementById('chkFullName');
    const emailEl = document.getElementById('chkEmail');
    const phoneEl = document.getElementById('chkPhone');
    const addrEl = document.getElementById('chkAddress');
    if (nameEl && !nameEl.value) nameEl.value = user.fullName || '';
    if (emailEl) emailEl.value = user.email || '';
    if (phoneEl && !phoneEl.value) phoneEl.value = user.phone || '';
    if (addrEl && !addrEl.value) addrEl.value = user.address || '';
  }

  const { subtotal, grandTotal } = computeTotals(items);

  const summaryItemsEl = document.getElementById('checkoutSummaryItems');
  if (summaryItemsEl) {
    summaryItemsEl.innerHTML = items.map(it => `
      <div class="checkout-item-row">
        <span>${it.quantity} × ${escapeHtml(it.wineName)}</span>
        <strong>${formatCurrency(it.price * it.quantity)}</strong>
      </div>
    `).join('');
  }

  document.getElementById('checkoutSubtotal').textContent = formatCurrency(subtotal);
  document.getElementById('checkoutShippingFee').textContent = 'Complimentary';
  document.getElementById('checkoutGrandTotal').textContent = formatCurrency(grandTotal);

  const selectedMethod = document.querySelector('input[name="paymentMethod"]:checked')?.value || 'GCASH';
  const infoBox = document.getElementById('paymentChannelDetails');
  if (infoBox) infoBox.textContent = CHANNEL_NOTES[selectedMethod] || CHANNEL_NOTES.GCASH;
}

export function initBasket() {
  document.getElementById('basketItemsList')?.addEventListener('click', async e => {
    const dec = e.target.closest('[data-basket-dec]');
    const inc = e.target.closest('[data-basket-inc]');
    const del = e.target.closest('[data-basket-del]');
    const items = await getCartItems();

    if (dec) {
      const id = Number(dec.dataset.basketDec);
      const item = items.find(i => i.productId === id);
      if (item) await updateBasketItemQty(item, item.quantity - 1);
    } else if (inc) {
      const id = Number(inc.dataset.basketInc);
      const item = items.find(i => i.productId === id);
      if (item) await updateBasketItemQty(item, item.quantity + 1);
    } else if (del) {
      const id = Number(del.dataset.basketDel);
      const item = items.find(i => i.productId === id);
      if (item) {
        await removeBasketItem(item);
        showToast('Bottle removed from basket.');
      }
    }
  });

  document.getElementById('clearBasketBtn')?.addEventListener('click', async () => {
    await clearEntireBasket();
    await renderBasketView();
    showToast('Basket cleared.');
  });

  document.getElementById('proceedCheckoutBtn')?.addEventListener('click', () => {
    if (!isLoggedIn()) {
      localStorage.setItem('ovc_post_login_route', 'checkout');
      showToast('Please sign in or create an account to complete checkout.');
      window.location.hash = '#login';
      return;
    }
    window.location.hash = '#checkout';
  });

  document.getElementById('paymentMethodsGrid')?.addEventListener('change', e => {
    if (e.target.name !== 'paymentMethod') return;
    document.querySelectorAll('#paymentMethodsGrid .payment-option').forEach(opt => {
      opt.classList.toggle('selected', opt.querySelector('input')?.checked);
    });
    const infoBox = document.getElementById('paymentChannelDetails');
    if (infoBox) infoBox.textContent = CHANNEL_NOTES[e.target.value] || '';
  });

  document.getElementById('checkoutForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const user = getUser();
    if (!isLoggedIn() || !user?.userId) {
      localStorage.setItem('ovc_post_login_route', 'checkout');
      window.location.hash = '#login';
      return;
    }

    const items = await getCartItems(true);
    if (!items.length) {
      showToast('Your basket is empty.', 'error');
      return;
    }

    const btn = document.getElementById('placeOrderPayBtn');
    const fullName = document.getElementById('chkFullName').value.trim();
    const phone = document.getElementById('chkPhone').value.trim();
    const address = document.getElementById('chkAddress').value.trim();

    btn.disabled = true;
    btn.textContent = 'Creating Xendit Invoice...';

    try {
      await apiRequest(`/api/users/${user.userId}/details`, {
        method: 'PUT',
        body: { fullName, phone, address }
      });
      setUser({ ...user, fullName, phone, address });

      const checkoutPayload = {
        userId: user.userId,
        items: items.map(it => ({
          productId: it.productId,
          quantity: it.quantity
        }))
      };

      const orderRes = await apiRequest('/api/v1/Orders/checkout', {
        method: 'POST',
        body: checkoutPayload
      });

      const orderId = Number(orderRes?.orderId ?? orderRes?.id ?? 0);
      if (!orderId) throw new Error('Order was not returned by server.');

      let invoiceUrl = orderRes?.invoiceUrl || '';
      if (!invoiceUrl) {
        try {
          const payRes = await apiRequest(`/api/v1/Payments/create-invoice/${orderId}`, {
            method: 'POST'
          });
          invoiceUrl = payRes?.invoiceUrl || '';
        } catch {
          /* Order created in Pending state; user can resume payment from My Orders */
        }
      }

      await syncBasketBadge();
      await loadWines(true);

      if (invoiceUrl && isTrustedXenditUrl(invoiceUrl)) {
        showToast('Redirecting to Xendit secure payment...');
        window.location.href = invoiceUrl;
      } else {
        showToast(`Order #${orderId} placed! Complete payment in My Orders.`);
        window.location.hash = '#orders';
      }
    } catch (err) {
      showToast(err.message || 'Checkout failed. Please verify stock and details.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Proceed to Payment (Xendit)';
    }
  });
}