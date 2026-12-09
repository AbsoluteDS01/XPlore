import './authStyles.css';
import { supabase, isSupabaseConfigured, isPhoneAuthEnabled } from '../lib/supabase.js';
import { hydrateUserCloudWorkspace, clearAllCloudCaches } from '../repositories/migration.js';

export function parseAuthIdentifier(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter your email or phone number.' };
  }

  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!validEmail) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    return { ok: true, type: 'email', value: email };
  }

  if (!isPhoneAuthEnabled) {
    return {
      ok: false,
      type: 'phone',
      error: "Phone sign-in isn't enabled yet. Please use your email.",
    };
  }

  const cleaned = trimmed.replace(/[\s\-().]/g, '');
  if (/^\d{10}$/.test(cleaned)) {
    return { ok: true, type: 'phone', value: `+91${cleaned}` };
  }
  if (/^0\d{10}$/.test(cleaned)) {
    return { ok: true, type: 'phone', value: `+91${cleaned.slice(1)}` };
  }
  if (/^\+[1-9]\d{6,14}$/.test(cleaned)) {
    return { ok: true, type: 'phone', value: cleaned };
  }
  if (/^[1-9]\d{6,14}$/.test(cleaned)) {
    return { ok: true, type: 'phone', value: `+${cleaned}` };
  }
  return {
    ok: false,
    type: 'phone',
    error: 'Enter a 10-digit phone number or E.164 format (e.g. +919876543210).',
  };
}

export function getUserInitial(user) {
  if (!user) return '';
  const source =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email ||
    user.phone ||
    'U';
  const clean = String(source).trim();
  return clean ? clean[0].toUpperCase() : 'U';
}

export function getUserDisplayLabel(user) {
  if (!user) return 'Guest';
  return (
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email ||
    user.phone ||
    'Signed in'
  );
}

function friendlyAuthError(err) {
  const msg = String(err?.message || '').toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Please confirm your email address before signing in.';
  }
  if (msg.includes('user already registered')) {
    return 'An account with this email already exists. Try signing in.';
  }
  if (msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (msg.includes('password should be at least')) {
    return 'Password must be at least 8 characters.';
  }
  return 'Something went wrong. Please check your details and try again.';
}

export function renderAuthPanel(container, options = {}) {
  const {
    showClose = false,
    onClose = null,
    onGuest = null,
    onSignedIn = null,
    initialMode = 'signin',
  } = options;

  let mode = initialMode; // 'signin' | 'signup' | 'forgot' | 'check_email' | 'recovery'
  let loading = false;
  let banner = { text: '', kind: 'error' };
  let checkEmailMessage = '';
  let pendingConfirmEmail = '';
  let lastIdentifier = '';

  function setLoading(next) {
    loading = next;
    const submitBtn = container.querySelector('[data-auth-submit]');
    if (submitBtn) {
      submitBtn.disabled = loading;
      submitBtn.textContent = loading
        ? 'Please wait...'
        : mode === 'signup'
          ? 'Create account'
          : mode === 'forgot'
            ? 'Send reset link'
            : mode === 'recovery'
              ? 'Update password'
              : 'Sign in';
    }
  }

  function showFieldError(id, msg) {
    const el = container.querySelector(`[data-err="${id}"]`);
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('visible', Boolean(msg));
  }

  function clearErrors() {
    banner = { text: '', kind: 'error' };
    const alertEl = container.querySelector('[data-auth-alert]');
    if (alertEl) {
      alertEl.textContent = '';
      alertEl.className = 'xp-auth-alert';
    }
    container.querySelectorAll('[data-err]').forEach((el) => {
      el.textContent = '';
      el.classList.remove('visible');
    });
  }

  function showBanner(text, kind = 'error') {
    banner = { text, kind };
    const alertEl = container.querySelector('[data-auth-alert]');
    if (alertEl) {
      alertEl.textContent = text;
      alertEl.className = `xp-auth-alert visible ${kind}`;
    }
  }

  function bindPasswordToggle(inputId, btnId) {
    const input = container.querySelector(`#${inputId}`);
    const btn = container.querySelector(`#${btnId}`);
    if (!input || !btn) return;
    btn.addEventListener('click', () => {
      const hidden = input.type === 'password';
      input.type = hidden ? 'text' : 'password';
      btn.textContent = hidden ? 'Hide' : 'Show';
    });
  }

  function draw() {
    if (mode === 'check_email') {
      container.innerHTML = `
        <div class="xp-auth-head">
          <div>
            <h2 class="xp-auth-title">Check your email</h2>
            <p class="xp-auth-sub">Follow the link we sent to finish up.</p>
          </div>
          ${showClose ? '<button type="button" class="xp-auth-close" data-auth-close aria-label="Close">×</button>' : ''}
        </div>
        <div class="xp-auth-alert ${banner.text ? `visible ${banner.kind}` : ''}" data-auth-alert role="alert">${banner.text}</div>
        <div class="xp-auth-check-email">
          <div class="xp-auth-check-badge" aria-hidden="true">✓</div>
          <p class="xp-auth-sub" style="line-height: 1.5;">${checkEmailMessage}</p>
          ${
            pendingConfirmEmail
              ? '<button type="button" class="xp-auth-btn-secondary" data-auth-resend>Resend confirmation email</button>'
              : ''
          }
          <button type="button" class="xp-auth-btn-primary" data-switch-mode="signin">Back to Sign in</button>
          <button type="button" class="xp-auth-btn-secondary" data-auth-guest>Continue as guest</button>
        </div>
      `;
      container.querySelector('[data-auth-close]')?.addEventListener('click', () => onClose?.());
      container.querySelector('[data-auth-guest]')?.addEventListener('click', () => onGuest?.());
      container.querySelector('[data-auth-resend]')?.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        if (!supabase || !pendingConfirmEmail) return;
        btn.disabled = true;
        btn.textContent = 'Sending...';
        try {
          const { error } = await supabase.auth.resend({
            type: 'signup',
            email: pendingConfirmEmail,
          });
          if (error) {
            showBanner(friendlyAuthError(error));
          } else {
            showBanner('Confirmation email resent. Please check your inbox.', 'info');
          }
        } catch {
          showBanner('Could not resend right now. Please wait a moment.');
        } finally {
          btn.disabled = false;
          btn.textContent = 'Resend confirmation email';
        }
      });
      container.querySelector('[data-switch-mode="signin"]')?.addEventListener('click', () => {
        pendingConfirmEmail = '';
        mode = 'signin';
        banner = { text: '', kind: 'error' };
        draw();
      });
      return;
    }

    const isSignup = mode === 'signup';
    const isForgot = mode === 'forgot';
    const isRecovery = mode === 'recovery';

    const title = isSignup
      ? 'Create account'
      : isForgot
        ? 'Reset password'
        : isRecovery
          ? 'Set new password'
          : 'Sign in to XPlore';

    const subtitle = isSignup
      ? 'Save your progress and sync across devices.'
      : isForgot
        ? 'Enter your email address to receive a reset link.'
        : isRecovery
          ? 'Choose a new password (minimum 8 characters).'
          : 'Sync your coursework, quizzes, and XP across devices.';

    container.innerHTML = `
      <div class="xp-auth-head">
        <div>
          <h2 class="xp-auth-title">${title}</h2>
          <p class="xp-auth-sub">${subtitle}</p>
        </div>
        ${showClose ? '<button type="button" class="xp-auth-close" data-auth-close aria-label="Close">×</button>' : ''}
      </div>

      <div class="xp-auth-alert ${banner.text ? `visible ${banner.kind}` : ''}" data-auth-alert role="alert">${banner.text}</div>

      <form class="xp-auth-form" data-auth-form novalidate>
        ${
          !isRecovery
            ? `
          <div class="xp-auth-field">
            <label class="xp-auth-label" for="xp-auth-identifier">${isForgot ? 'Email address' : 'Email or phone number'}</label>
            <input
              id="xp-auth-identifier"
              class="xp-auth-input"
              type="text"
              inputmode="${isForgot ? 'email' : 'text'}"
              autocomplete="${isForgot ? 'email' : 'username'}"
              placeholder="${isForgot ? 'you@university.edu' : 'you@university.edu or 10-digit phone'}"
              value="${lastIdentifier.replace(/"/g, '&quot;')}"
              required
            />
            <span class="xp-auth-field-error" data-err="identifier"></span>
          </div>`
            : ''
        }

        ${
          !isForgot
            ? `
          <div class="xp-auth-field">
            <div class="xp-auth-row">
              <label class="xp-auth-label" for="xp-auth-password">${isRecovery ? 'New password' : 'Password'}</label>
              ${
                mode === 'signin'
                  ? '<button type="button" class="xp-auth-link" data-switch-mode="forgot">Forgot password?</button>'
                  : ''
              }
            </div>
            <div class="xp-auth-input-wrap">
              <input
                id="xp-auth-password"
                class="xp-auth-input has-toggle"
                type="password"
                autocomplete="${isSignup || isRecovery ? 'new-password' : 'current-password'}"
                placeholder="Minimum 8 characters"
                minlength="8"
                required
              />
              <button type="button" class="xp-auth-toggle-pass" id="xp-toggle-pass">Show</button>
            </div>
            <span class="xp-auth-field-error" data-err="password"></span>
          </div>`
            : ''
        }

        ${
          isSignup || isRecovery
            ? `
          <div class="xp-auth-field">
            <label class="xp-auth-label" for="xp-auth-confirm">Confirm password</label>
            <div class="xp-auth-input-wrap">
              <input
                id="xp-auth-confirm"
                class="xp-auth-input has-toggle"
                type="password"
                autocomplete="new-password"
                placeholder="Re-enter password"
                minlength="8"
                required
              />
              <button type="button" class="xp-auth-toggle-pass" id="xp-toggle-confirm">Show</button>
            </div>
            <span class="xp-auth-field-error" data-err="confirm"></span>
          </div>`
            : ''
        }

        <button type="submit" class="xp-auth-btn-primary" data-auth-submit>
          ${isSignup ? 'Create account' : isForgot ? 'Send reset link' : isRecovery ? 'Update password' : 'Sign in'}
        </button>
      </form>

      <div class="xp-auth-footer-links">
        ${
          mode === 'signin'
            ? `<button type="button" class="xp-auth-link" data-switch-mode="signup">Create account</button>`
            : `<button type="button" class="xp-auth-link" data-switch-mode="signin">Already have an account? Sign in</button>`
        }
        <button type="button" class="xp-auth-btn-secondary" data-auth-guest>Continue as guest</button>
      </div>
    `;

    bindPasswordToggle('xp-auth-password', 'xp-toggle-pass');
    bindPasswordToggle('xp-auth-confirm', 'xp-toggle-confirm');

    container.querySelector('[data-auth-close]')?.addEventListener('click', () => onClose?.());
    container.querySelector('[data-auth-guest]')?.addEventListener('click', () => onGuest?.());

    container.querySelectorAll('[data-switch-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const currentIdEl = container.querySelector('#xp-auth-identifier');
        if (currentIdEl) lastIdentifier = currentIdEl.value.trim();
        mode = btn.getAttribute('data-switch-mode');
        banner = { text: '', kind: 'error' };
        draw();
      });
    });

    container.querySelector('[data-auth-form]')?.addEventListener('submit', handleSubmit);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;
    clearErrors();

    if (!isSupabaseConfigured || !supabase) {
      showBanner('Cloud sign-in is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env, or continue as guest.');
      return;
    }

    if (mode === 'recovery') {
      const password = container.querySelector('#xp-auth-password')?.value || '';
      const confirm = container.querySelector('#xp-auth-confirm')?.value || '';
      if (password.length < 8) {
        showFieldError('password', 'Password must be at least 8 characters.');
        return;
      }
      if (password !== confirm) {
        showFieldError('confirm', 'Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          showBanner(friendlyAuthError(error));
          return;
        }
        onSignedIn?.(null, { passwordUpdated: true });
      } finally {
        setLoading(false);
      }
      return;
    }

    const rawId = container.querySelector('#xp-auth-identifier')?.value || '';
    lastIdentifier = rawId.trim();

    if (mode === 'forgot') {
      if (!lastIdentifier.includes('@')) {
        showFieldError('identifier', 'Password reset is available for email addresses only.');
        return;
      }
      const parsed = parseAuthIdentifier(lastIdentifier);
      if (!parsed.ok) {
        showFieldError('identifier', parsed.error);
        return;
      }
      setLoading(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(parsed.value, {
          redirectTo: `${window.location.origin}/login.html`,
        });
        if (error && String(error.message || '').toLowerCase().includes('rate limit')) {
          showBanner('Too many requests. Please wait a moment before trying again.');
          return;
        }
        // Never reveal whether an account exists
        pendingConfirmEmail = '';
        checkEmailMessage =
          'If an account exists for that email address, we have sent a password reset link. Please check your email.';
        mode = 'check_email';
        draw();
      } catch {
        pendingConfirmEmail = '';
        checkEmailMessage =
          'If an account exists for that email address, we have sent a password reset link. Please check your email.';
        mode = 'check_email';
        draw();
      } finally {
        setLoading(false);
      }
      return;
    }

    const parsed = parseAuthIdentifier(lastIdentifier);
    if (!parsed.ok) {
      showFieldError('identifier', parsed.error);
      return;
    }

    const password = container.querySelector('#xp-auth-password')?.value || '';
    if (password.length < 8) {
      showFieldError('password', 'Password must be at least 8 characters.');
      return;
    }

    if (mode === 'signup') {
      const confirm = container.querySelector('#xp-auth-confirm')?.value || '';
      if (password !== confirm) {
        showFieldError('confirm', 'Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      const credentials =
        parsed.type === 'email'
          ? { email: parsed.value, password }
          : { phone: parsed.value, password };

      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp(credentials);
        if (error) {
          showBanner(friendlyAuthError(error));
          return;
        }
        if (!data.session) {
          pendingConfirmEmail = parsed.type === 'email' ? parsed.value : '';
          checkEmailMessage =
            parsed.type === 'email'
              ? `We sent a confirmation link to ${parsed.value}. Please check your email to verify your account, then sign in.`
              : `Verification required for ${parsed.value}. Please complete verification to sign in.`;
          mode = 'check_email';
          draw();
          return;
        }
        onSignedIn?.(data.session, { isNewSignup: true });
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword(credentials);
      if (error) {
        showBanner(friendlyAuthError(error));
        return;
      }
      onSignedIn?.(data.session, { isNewSignup: false });
    } catch (err) {
      showBanner(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  draw();

  return {
    setMode(nextMode) {
      mode = nextMode;
      banner = { text: '', kind: 'error' };
      draw();
    },
  };
}

export function createAuthModal({ onSignedIn } = {}) {
  let overlay = document.getElementById('xp-auth-modal-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'xp-auth-modal-overlay';
    overlay.className = 'xp-auth-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = '<div class="xp-auth-dialog" id="xp-auth-modal-body"></div>';
    document.body.appendChild(overlay);
  }

  const body = overlay.querySelector('#xp-auth-modal-body');
  const close = () => overlay.classList.remove('active');

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  const controller = renderAuthPanel(body, {
    showClose: true,
    onClose: close,
    onGuest: close,
    onSignedIn: (session, meta) => {
      close();
      onSignedIn?.(session, meta);
    },
  });

  return {
    open(initialMode = 'signin') {
      controller.setMode(initialMode);
      overlay.classList.add('active');
    },
    close,
  };
}

export function setupNavAuthControl(container, { onOpenAuth, onSignOut } = {}) {
  if (!container) return { update: () => {} };

  let openMenu = false;

  const closeMenuOnOutside = (e) => {
    if (openMenu && !container.contains(e.target)) {
      openMenu = false;
      container.querySelector('.xp-user-menu')?.classList.remove('open');
    }
  };
  document.addEventListener('click', closeMenuOnOutside);

  function update(user) {
    openMenu = false;
    if (!user) {
      container.innerHTML = `
        <button type="button" class="xp-start-pill" id="xp-nav-start-btn">Start now</button>
      `;
      container.querySelector('#xp-nav-start-btn')?.addEventListener('click', () => {
        onOpenAuth?.('signin');
      });
      return;
    }

    const initial = getUserInitial(user);
    const label = getUserDisplayLabel(user);
    container.innerHTML = `
      <div class="xp-nav-auth-wrap">
        <button type="button" class="xp-user-pill" id="xp-nav-user-btn" aria-haspopup="menu" aria-expanded="false" title="${label.replace(/"/g, '&quot;')}">
          ${initial}
        </button>
        <div class="xp-user-menu" role="menu">
          <div class="xp-user-menu-header">
            <span class="xp-user-menu-label">Signed in</span>
            <span class="xp-user-menu-id">${label.replace(/</g, '&lt;')}</span>
          </div>
          <button type="button" class="xp-user-menu-btn" id="xp-nav-signout-btn" role="menuitem">Sign out</button>
        </div>
      </div>
    `;

    const userBtn = container.querySelector('#xp-nav-user-btn');
    const menu = container.querySelector('.xp-user-menu');
    userBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      openMenu = !openMenu;
      menu?.classList.toggle('open', openMenu);
      userBtn.setAttribute('aria-expanded', String(openMenu));
    });

    container.querySelector('#xp-nav-signout-btn')?.addEventListener('click', async () => {
      openMenu = false;
      menu?.classList.remove('open');
      if (supabase) {
        await supabase.auth.signOut();
      }
      clearAllCloudCaches();
      onSignOut?.();
    });
  }

  update(null);
  return { update };
}

export function initAuthSessionSync({ onSessionChange, onPasswordRecovery, onSyncError } = {}) {
  if (!isSupabaseConfigured || !supabase) {
    clearAllCloudCaches();
    onSessionChange?.(null, { imported: false });
    return () => {};
  }

  let lastUserId = undefined;

  async function applySession(session, eventName = 'INITIAL') {
    const user = session?.user || null;
    const nextUserId = user?.id || null;

    if (eventName === 'PASSWORD_RECOVERY') {
      onPasswordRecovery?.(session);
    }

    if (nextUserId && nextUserId === lastUserId && eventName !== 'SIGNED_IN') {
      return;
    }
    lastUserId = nextUserId;

    if (!user) {
      clearAllCloudCaches();
      onSessionChange?.(null, { imported: false });
      return;
    }

    try {
      const result = await hydrateUserCloudWorkspace(user);
      onSessionChange?.(session, result);
    } catch (err) {
      console.warn('[XPlore Auth] Cloud hydration error:', err?.message || err);
      onSyncError?.('Signed in, but cloud sync encountered an error.');
      onSessionChange?.(session, { imported: false });
    }
  }

  supabase.auth.getSession().then(({ data }) => {
    applySession(data?.session || null, 'INITIAL');
  });

  const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
    applySession(session, event);
  });

  return () => {
    listener?.subscription?.unsubscribe();
  };
}
