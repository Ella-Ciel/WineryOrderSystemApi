import { apiRequest, setToken, setUser, clearAuth, showToast } from './api.js';
import { mergeGuestCartToServer } from './basket.js';

const EYE_OPEN_SVG = `
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
`;

const EYE_OFF_SVG = `
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </svg>
`;

let forgotTargetEmail = '';

function initPasswordToggles() {
  document.querySelectorAll('[data-toggle-pw]').forEach(btn => {
    btn.innerHTML = EYE_OPEN_SVG;
  });

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-toggle-pw]');
    if (!btn) return;
    const input = document.getElementById(btn.dataset.togglePw);
    if (!input) return;

    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.innerHTML = showing ? EYE_OPEN_SVG : EYE_OFF_SVG;
    btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });
}

function showForgotPanel() {
  document.getElementById('authTabs')?.classList.add('hidden');
  document.getElementById('authPanelLogin')?.classList.add('hidden');
  document.getElementById('authPanelRegister')?.classList.add('hidden');

  const panel = document.getElementById('authPanelForgot');
  panel?.classList.remove('hidden', 'panel-from-left', 'panel-from-right');
  void panel?.offsetWidth;
  panel?.classList.add('panel-from-right');

  document.getElementById('forgotRequestForm')?.classList.remove('hidden');
  document.getElementById('forgotResetForm')?.classList.add('hidden');
  document.getElementById('forgotDevNotice')?.classList.add('hidden');

  const loginEmail = document.getElementById('loginEmail')?.value.trim();
  const forgotEmail = document.getElementById('forgotEmail');
  if (loginEmail && forgotEmail && !forgotEmail.value) {
    forgotEmail.value = loginEmail;
  }
}

export function hideForgotPanel() {
  document.getElementById('authTabs')?.classList.remove('hidden');
  document.getElementById('authPanelForgot')?.classList.add('hidden');
}

async function hydrateUserProfile(baseUser) {
  try {
    const details = await apiRequest('/api/users/me', { skipAuthReset: true });
    if (details && typeof details === 'object') {
      const merged = {
        ...baseUser,
        userId: Number(details.userId ?? baseUser.userId),
        fullName: String(details.fullName ?? baseUser.fullName),
        email: String(details.email ?? baseUser.email),
        phone: String(details.phone ?? baseUser.phone ?? ''),
        address: String(details.address ?? baseUser.address ?? ''),
        role: String(details.role ?? baseUser.role ?? 'Customer')
      };
      setUser(merged);
      return merged;
    }
  } catch {
    /* Non-blocking if profile fetch fails */
  }
  return baseUser;
}

export function initAuth(onAuthSuccess) {
  initPasswordToggles();

  const loginForm = document.getElementById('loginForm');
  const signupForm = document.getElementById('signupForm');
  const forgotRequestForm = document.getElementById('forgotRequestForm');
  const forgotResetForm = document.getElementById('forgotResetForm');

  document.getElementById('openForgotBtn')?.addEventListener('click', showForgotPanel);

  document.getElementById('backToLoginBtn')?.addEventListener('click', () => {
    hideForgotPanel();
    document.getElementById('authTabLogin')?.click();
  });

  if (loginForm) {
    loginForm.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = document.getElementById('loginSubmitBtn');
      const email = document.getElementById('loginEmail').value.trim();
      const password = document.getElementById('loginPassword').value;

      if (!email || !password) {
        showToast('Please enter both email and password.', 'error');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'SIGNING IN...';
      try {
        const res = await apiRequest('/api/v1/Auth/login', {
          method: 'POST',
          skipAuthReset: true,
          body: { email, password }
        });

        const token = res?.token || res?.accessToken || res?.jwt || '';
        const rawUser = res?.user || res;
        if (!token) throw new Error('Server did not return an authentication token.');

        setToken(token);
        const profile = {
          userId: Number(rawUser.userId ?? rawUser.id ?? 0),
          fullName: String(rawUser.fullName ?? rawUser.name ?? email.split('@')[0]),
          email: String(rawUser.email ?? email),
          phone: String(rawUser.phone ?? ''),
          address: String(rawUser.address ?? ''),
          role: String(rawUser.role ?? 'Customer')
        };
        setUser(profile);

        await hydrateUserProfile(profile);
        await mergeGuestCartToServer();
        loginForm.reset();
        showToast('Welcome back to Oak Vine Cellar.', 'success', 'Signed In');
        if (typeof onAuthSuccess === 'function') onAuthSuccess();
      } catch (err) {
        showToast(err.message || 'Invalid email or password.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'SIGN IN';
      }
    });
  }

  if (signupForm) {
    signupForm.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = document.getElementById('signupSubmitBtn');
      const fullName = document.getElementById('regFullName').value.trim();
      const email = document.getElementById('regEmail').value.trim();
      const phone = document.getElementById('regPhone').value.trim();
      const address = document.getElementById('regAddress').value.trim();
      const password = document.getElementById('regPassword').value;
      const confirmPassword = document.getElementById('regConfirmPassword').value;

      if (password !== confirmPassword) {
        showToast('Passwords do not match.', 'error');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'CREATING ACCOUNT...';
      try {
        await apiRequest('/api/v1/Auth/register', {
          method: 'POST',
          skipAuthReset: true,
          body: {
            fullName,
            email,
            password,
            phone: phone || null,
            address: address || null
          }
        });

        signupForm.reset();
        const loginEmail = document.getElementById('loginEmail');
        if (loginEmail) loginEmail.value = email;
        showToast('Account created! Please sign in.', 'success', 'Account Ready');
        window.location.hash = '#login';
      } catch (err) {
        showToast(err.message || 'Registration failed.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'CREATE ACCOUNT';
      }
    });
  }

  if (forgotRequestForm) {
    forgotRequestForm.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = document.getElementById('forgotSendBtn');
      const email = document.getElementById('forgotEmail').value.trim();
      if (!email) return;

      btn.disabled = true;
      btn.textContent = 'GENERATING CODE...';
      try {
        const res = await apiRequest('/api/v1/Auth/forgot-password', {
          method: 'POST',
          skipAuthReset: true,
          body: { email }
        });

        forgotTargetEmail = email;
        forgotRequestForm.classList.add('hidden');
        forgotResetForm?.classList.remove('hidden');

        const devNotice = document.getElementById('forgotDevNotice');
        if (devNotice) {
          if (res?.devCode) {
            devNotice.textContent = `Dev Reset Code (valid 5 min): ${res.devCode}`;
            devNotice.classList.remove('hidden');
          } else {
            devNotice.classList.add('hidden');
          }
        }
        showToast(res?.message || 'Reset code generated.', 'info', 'Reset Code');
      } catch (err) {
        showToast(err.message || 'Unable to send reset code.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'SEND RESET CODE';
      }
    });
  }

  if (forgotResetForm) {
    forgotResetForm.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = document.getElementById('forgotResetBtn');
      const resetCode = document.getElementById('forgotCode').value.trim();
      const newPassword = document.getElementById('forgotNewPassword').value;
      const confirmPassword = document.getElementById('forgotConfirmPassword').value;

      if (newPassword !== confirmPassword) {
        showToast('New passwords do not match.', 'error');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'RESETTING...';
      try {
        await apiRequest('/api/v1/Auth/reset-password', {
          method: 'POST',
          skipAuthReset: true,
          body: { email: forgotTargetEmail, resetCode, newPassword }
        });

        forgotResetForm.reset();
        forgotRequestForm?.reset();
        const loginEmail = document.getElementById('loginEmail');
        if (loginEmail) loginEmail.value = forgotTargetEmail;

        hideForgotPanel();
        document.getElementById('authTabLogin')?.click();
        showToast('Password updated! Sign in with your new password.', 'success', 'Password Reset');
      } catch (err) {
        showToast(err.message || 'Invalid or expired reset code.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'RESET PASSWORD';
      }
    });
  }
}

export function logoutUser() {
  clearAuth();
  showToast('You have been signed out.', 'info', 'Signed Out');
  window.location.hash = '#home';
}