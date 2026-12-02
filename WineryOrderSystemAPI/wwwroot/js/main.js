import { apiRequest, getToken, getUser, isAdmin, observeScrollReveals, showToast } from './api.js';
import { initAuth, logoutUser } from './auth.js';
import { initCatalog, renderHomeView, renderCatalogView, loadWines } from './catalog.js';
import { initBasket, renderBasketView, renderCheckoutView, syncBasketBadge } from './basket.js';
import { initOrders, renderOrdersView, renderProfileView } from './orders.js';
import { initChatbot, openChatbot } from './chatbot.js';
import { initNotifications, pushNotification, renderNotifications } from './notifications.js';
import { initAdmin, renderAdminDashboard, renderAdminInventory, renderAdminOrders, renderAdminUsers, renderAdminFaqs } from './admin.js';
import { initAdminAnalytics, renderAdminAnalytics } from './analytics.js';

const AGE_KEY = 'ovc_age_verified';

function isStrictAdmin() {
  return String(getUser()?.role || '').toLowerCase() === 'admin';
}

function setTopLoader(active) {
  const loader = document.getElementById('cellarLoader');
  if (!loader) return;
  loader.classList.toggle('idle', !active);
}

function hideCellarLoader() {
  setTopLoader(false);
}

function setAuthTab(mode) {
  document.getElementById('authTabs')?.classList.remove('hidden');
  document.getElementById('authPanelForgot')?.classList.add('hidden');
  const isRegister = mode === 'signup';
  const tabsWrap = document.getElementById('authTabs');
  const loginTab = document.getElementById('authTabLogin');
  const regTab = document.getElementById('authTabRegister');
  const loginPanel = document.getElementById('authPanelLogin');
  const regPanel = document.getElementById('authPanelRegister');

  if (tabsWrap) tabsWrap.dataset.mode = isRegister ? 'signup' : 'login';
  loginTab?.classList.toggle('active', !isRegister);
  regTab?.classList.toggle('active', isRegister);
  loginTab?.setAttribute('aria-selected', String(!isRegister));
  regTab?.setAttribute('aria-selected', String(isRegister));

  loginPanel?.classList.remove('panel-from-left', 'panel-from-right');
  regPanel?.classList.remove('panel-from-left', 'panel-from-right');

  if (isRegister) {
    loginPanel?.classList.add('hidden');
    regPanel?.classList.remove('hidden');
    void regPanel?.offsetWidth;
    regPanel?.classList.add('panel-from-right');
  } else {
    regPanel?.classList.add('hidden');
    loginPanel?.classList.remove('hidden');
    void loginPanel?.offsetWidth;
    loginPanel?.classList.add('panel-from-left');
  }
}

function updateNavAuthUI(route = '') {
  const loggedIn = Boolean(getToken());
  const staffOrAdmin = isAdmin();
  const strictAdmin = isStrictAdmin();
  const cleanRoute = String(route || window.location.hash || '').replace(/^#/, '');
  const adminRoutes = ['admin-dashboard', 'admin-analytics', 'admin-inventory', 'admin-orders', 'admin-users', 'admin-faqs'];
  const hideChat = !loggedIn || ['login', 'signup', ...adminRoutes].includes(cleanRoute);

  document.getElementById('navGuestActions')?.classList.toggle('hidden', loggedIn);
  document.getElementById('profileMenuWrap')?.classList.toggle('hidden', !loggedIn);
  document.getElementById('notifMenuWrap')?.classList.toggle('hidden', !loggedIn);
  document.getElementById('profileAdminSwitch')?.classList.toggle('hidden', !staffOrAdmin);
  document.getElementById('mobileAdminSwitch')?.classList.toggle('hidden', !staffOrAdmin);
  document.getElementById('chatbotRoot')?.classList.toggle('hidden', hideChat);

  document.querySelectorAll('.auth-only-nav').forEach(el => el.classList.toggle('hidden', !loggedIn));
  document.querySelectorAll('.guest-only-nav').forEach(el => el.classList.toggle('hidden', loggedIn));
  document.querySelectorAll('.admin-only-nav').forEach(el => el.classList.toggle('hidden', !strictAdmin));

  renderNotifications();
}

async function handlePaymentRedirectQuery() {
  const params = new URLSearchParams(window.location.search);
  const payment = (params.get('payment') || '').toLowerCase();
  const orderId = Number(params.get('orderId') || 0);
  if (!payment) return;

  const cleanUrl = `${window.location.pathname}${window.location.hash || '#orders'}`;
  window.history.replaceState({}, document.title, cleanUrl);

  if (orderId > 0 && getToken()) {
    try {
      const sync = await apiRequest(`/api/v1/Payments/sync/${orderId}`, { method: 'POST' });
      await loadWines(true);

      if (sync?.verifiedPaid) {
        pushNotification({
          title: `Payment Verified • Order #${orderId}`,
          message: 'Your bottles are now being prepared for cellar delivery.',
          type: 'success',
          route: 'orders'
        });
      } else if (sync?.orderStatus === 'PaymentExpired') {
        pushNotification({
          title: `Payment Expired • Order #${orderId}`,
          message: 'The payment link expired and stock was returned to the cellar.',
          type: 'error',
          route: 'orders'
        });
      } else {
        pushNotification({
          title: `Payment Pending • Order #${orderId}`,
          message: 'Payment was not completed. You can resume or cancel it in My Orders.',
          type: 'info',
          route: 'orders'
        });
      }
      return;
    } catch {
      /* Fall back below */
    }
  }

  showToast('Sign in and check My Orders to confirm your payment status.', 'info', 'Payment Update');
}

function initScrollEffects() {
  const navbar = document.getElementById('storeNavbar');
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY;
      navbar?.classList.toggle('scrolled', y > 24);
      const heroBottle = document.getElementById('heroBottleArt');
      if (heroBottle && y < 600) {
        heroBottle.style.transform = `translateY(${Math.round(y * 0.12)}px) rotate(${10 + y * 0.012}deg)`;
      }
    },
    { passive: true }
  );
}

async function navigate(rawRoute) {
  const route = String(rawRoute || 'home').replace(/^#/, '') || 'home';
  const loggedIn = Boolean(getToken());
  const staffOrAdmin = isAdmin();
  const strictAdmin = isStrictAdmin();

  document.getElementById('profileDropdown')?.classList.add('hidden');
  document.getElementById('notifDropdown')?.classList.add('hidden');
  document.getElementById('mobileNavDrawer')?.classList.add('hidden');
  document.getElementById('adminSidebar')?.classList.remove('open');

  const protectedUserRoutes = ['orders', 'checkout', 'profile'];
  const adminRoutes = ['admin-dashboard', 'admin-analytics', 'admin-inventory', 'admin-orders', 'admin-users', 'admin-faqs'];
  const strictAdminRoutes = ['admin-users', 'admin-faqs'];

  if (protectedUserRoutes.includes(route) && !loggedIn) {
    showToast('Please sign in to access that page.', 'error');
    window.location.hash = '#login';
    return;
  }

  if (adminRoutes.includes(route) && (!loggedIn || !staffOrAdmin)) {
    showToast('Admin or Staff access required.', 'error');
    window.location.hash = loggedIn ? '#home' : '#login';
    return;
  }

  if (strictAdminRoutes.includes(route) && !strictAdmin) {
    showToast('Admin privileges required for that tab.', 'error');
    window.location.hash = '#admin-dashboard';
    return;
  }

  if ((route === 'login' || route === 'signup') && loggedIn) {
    window.location.hash = staffOrAdmin ? '#admin-dashboard' : '#home';
    return;
  }

  const viewIds = [
    'view-auth',
    'view-home',
    'view-wines',
    'view-basket',
    'view-checkout',
    'view-orders',
    'view-profile',
    'view-admin'
  ];
  viewIds.forEach(id => document.getElementById(id)?.classList.add('hidden'));

  const isAuthView = route === 'login' || route === 'signup';
  const isAdminView = adminRoutes.includes(route);

  document.getElementById('storeNavbar')?.classList.toggle('hidden', isAuthView || isAdminView);
  document.getElementById('storeFooter')?.classList.toggle('hidden', isAuthView || isAdminView);
  updateNavAuthUI(route);

  document.querySelectorAll('.wooden-plaque[data-route]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.route === route);
  });

  if (isAuthView) {
    document.getElementById('view-auth')?.classList.remove('hidden');
    setAuthTab(route);
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }

  if (isAdminView) {
    document.getElementById('view-admin')?.classList.remove('hidden');
    document.querySelectorAll('.admin-nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.route === route);
    });
    document.querySelectorAll('.admin-tab').forEach(tab => tab.classList.add('hidden'));

    const isInventory = route === 'admin-inventory';
    document.getElementById('sideTileTotalOrders')?.classList.toggle('hidden', isInventory);
    document.getElementById('sideTileLowStock')?.classList.toggle('hidden', !isInventory);

    if (route === 'admin-analytics') {
      document.getElementById('admin-tab-analytics')?.classList.remove('hidden');
      await renderAdminAnalytics();
    } else if (isInventory) {
      document.getElementById('admin-tab-inventory')?.classList.remove('hidden');
      await renderAdminInventory();
    } else if (route === 'admin-orders') {
      document.getElementById('admin-tab-orders')?.classList.remove('hidden');
      await renderAdminOrders();
    } else if (route === 'admin-users') {
      document.getElementById('admin-tab-users')?.classList.remove('hidden');
      await renderAdminUsers(true);
    } else if (route === 'admin-faqs') {
      document.getElementById('admin-tab-faqs')?.classList.remove('hidden');
      await renderAdminFaqs();
    } else {
      document.getElementById('admin-tab-dashboard')?.classList.remove('hidden');
      await renderAdminDashboard();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }

  if (route === 'wines') {
    document.getElementById('view-wines')?.classList.remove('hidden');
    await renderCatalogView(true);
  } else if (route === 'basket') {
    document.getElementById('view-basket')?.classList.remove('hidden');
    await renderBasketView();
  } else if (route === 'checkout') {
    document.getElementById('view-checkout')?.classList.remove('hidden');
    await renderCheckoutView();
  } else if (route === 'orders') {
    document.getElementById('view-orders')?.classList.remove('hidden');
    await renderOrdersView();
  } else if (route === 'profile') {
    document.getElementById('view-profile')?.classList.remove('hidden');
    await renderProfileView();
  } else {
    document.getElementById('view-home')?.classList.remove('hidden');
    await renderHomeView();
  }

  observeScrollReveals();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function handleLogout() {
  logoutUser();
  updateNavAuthUI('home');
  await syncBasketBadge();
}

function initAgeGate() {
  if (localStorage.getItem(AGE_KEY) === 'true') return;
  const modal = document.getElementById('ageGateModal');
  modal?.classList.remove('hidden');

  document.getElementById('ageConfirmYesBtn')?.addEventListener('click', () => {
    localStorage.setItem(AGE_KEY, 'true');
    modal?.classList.add('hidden');
  });

  document.getElementById('ageConfirmNoBtn')?.addEventListener('click', () => {
    window.location.href = 'https://www.google.com';
  });
}

function bindGlobalNavigation() {
  document.querySelectorAll('[data-auth-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.authTab || 'login';
      setAuthTab(mode);
      if (window.location.hash !== `#${mode}`) {
        window.history.replaceState(null, '', `#${mode}`);
      }
    });
  });

  document.addEventListener('click', e => {
    const routeBtn = e.target.closest('[data-route]');
    if (routeBtn) {
      const target = routeBtn.dataset.route;
      if (window.location.hash === `#${target}`) {
        navigate(target);
      } else {
        window.location.hash = `#${target}`;
      }
      return;
    }

    const closeModalBtn = e.target.closest('[data-close-modal]');
    if (closeModalBtn) {
      document.getElementById(closeModalBtn.dataset.closeModal)?.classList.add('hidden');
      return;
    }

    if (e.target.classList.contains('modal-overlay') && e.target.id !== 'ageGateModal') {
      e.target.classList.add('hidden');
      return;
    }

    if (!e.target.closest('#profileMenuWrap')) {
      document.getElementById('profileDropdown')?.classList.add('hidden');
    }

    if (!e.target.closest('#notifMenuWrap')) {
      document.getElementById('notifDropdown')?.classList.add('hidden');
    }

    if (!e.target.closest('.wooden-board-wrap')) {
      document.getElementById('mobileNavDrawer')?.classList.add('hidden');
    }
  });

  document.getElementById('navQuickSearch')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const catInput = document.getElementById('catSearchInput');
      if (catInput) catInput.value = e.target.value;
      window.location.hash = '#wines';
    }
  });

  document.getElementById('heroOpenChatBtn')?.addEventListener('click', () => {
    if (!getToken()) {
      showToast('Please sign in to chat with the AI Sommelier.', 'error');
      window.location.hash = '#login';
      return;
    }
    openChatbot();
  });

  document.getElementById('profileMenuBtn')?.addEventListener('click', () => {
    const dd = document.getElementById('profileDropdown');
    const hidden = dd?.classList.toggle('hidden');
    document.getElementById('profileMenuBtn')?.setAttribute('aria-expanded', String(!hidden));
  });

  document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
    document.getElementById('mobileNavDrawer')?.classList.toggle('hidden');
  });

  document.getElementById('adminSidebarToggle')?.addEventListener('click', () => {
    document.getElementById('adminSidebar')?.classList.toggle('open');
  });

  document.getElementById('profileDropdownLogoutBtn')?.addEventListener('click', handleLogout);
  document.getElementById('mobileLogoutBtn')?.addEventListener('click', handleLogout);
  document.getElementById('adminLogoutBtn')?.addEventListener('click', handleLogout);
  document.getElementById('adminMobileLogout')?.addEventListener('click', handleLogout);

  window.addEventListener('ovc:auth-expired', async () => {
    updateNavAuthUI('login');
    await syncBasketBadge();
    showToast('Session expired. Please sign in again.', 'error');
    window.location.hash = '#login';
  });

  window.addEventListener('hashchange', () => navigate(window.location.hash));
}

document.addEventListener('DOMContentLoaded', async () => {
  const statusEl = document.getElementById('loaderStatusText');
  const fallbackTimer = setTimeout(hideCellarLoader, 4500);

  try {
    bindGlobalNavigation();
    initScrollEffects();

    initAuth(async () => {
      updateNavAuthUI();
      await syncBasketBadge();
      const postRoute = localStorage.getItem('ovc_post_login_route');
      localStorage.removeItem('ovc_post_login_route');
      const target = postRoute || (isAdmin() ? 'admin-dashboard' : 'home');
      if (window.location.hash === `#${target}`) {
        await navigate(target);
      } else {
        window.location.hash = `#${target}`;
      }
    });

    initCatalog();
    initBasket();
    initOrders();
    initChatbot();
    initNotifications();
    initAdmin();
    initAdminAnalytics();

    updateNavAuthUI();
    await handlePaymentRedirectQuery();

    if (statusEl) statusEl.textContent = 'Preparing cellar catalog...';
    await loadWines(true);
    await syncBasketBadge();

    const initialRoute = window.location.hash || (isAdmin() ? '#admin-dashboard' : '#home');
    await navigate(initialRoute);
  } finally {
    clearTimeout(fallbackTimer);
    hideCellarLoader();
    initAgeGate();
  }
});