/**
 * HISAB (হিসাব) Application Entry Point.
 * Initializes SQLite, applies theme & native Capacitor integrations,
 * manages navigation across the 5-tab bottom bar and sub-views.
 */

import { Capacitor } from '@capacitor/core';
import { HisabDatabase } from './db/database.js';
import { createTranslator } from './i18n/translations.js';
import { iconSvg } from './ui/icons.js';
import { escHtml, closeModal, showToast } from './ui/components.js';
import { renderDashboardView } from './ui/views/dashboardView.js';
import { renderTransactionsView } from './ui/views/transactionsView.js';
import { renderReportsView } from './ui/views/reportsView.js';
import { renderMoreView } from './ui/views/moreView.js';
import { renderAccountsView } from './ui/views/accountsView.js';
import { renderLoansView } from './ui/views/loansView.js';
import { renderCategoriesView } from './ui/views/categoriesView.js';
import { openAddEntryModal } from './ui/views/formsModal.js';
import { todayISO, monthRange, pad2 } from './utils/date.js';
import { APP_VERSION, checkForAppUpdate, showUpdatePromptModal } from './services/updateService.js';

const THEME_CACHE_KEY = 'hisab_theme_cache';
const LANG_CACHE_KEY = 'hisab_lang_cache';
const DASH_HTML_CACHE_KEY = 'hisab_dash_html_cache';

const today = todayISO();
const [initYear, initMonth] = today.split('-').map(Number);
const initMonthBounds = monthRange(initYear, initMonth);

const state = {
  route: 'home', // 'home' | 'transactions' | 'reports' | 'more' | 'accounts' | 'loans' | 'categories'
  moreSubView: 'menu', // 'menu' | 'backup' | 'settings'
  settings: {
    language: (() => { try { return localStorage.getItem(LANG_CACHE_KEY) || 'en'; } catch (_) { return 'en'; } })(),
    theme: (() => { try { return localStorage.getItem(THEME_CACHE_KEY) || 'system'; } catch (_) { return 'system'; } })(),
    currency: 'BDT',
    first_day_of_week: '6',
    date_format: 'DD MMM YYYY',
    app_version: APP_VERSION
  },
  dashboardDate: today,
  txFilters: {
    search: '',
    type: 'all',
    accountId: 'all',
    categoryId: 'all',
    startDate: '',
    endDate: '',
    sort: 'newest'
  },
  loanTab: 'lent',
  categoryTab: 'expense',
  reportTab: 'monthly',
  reportDate: today,
  reportMonth: `${initYear}-${pad2(initMonth)}`,
  reportYear: initYear,
  customStart: initMonthBounds.start,
  customEnd: initMonthBounds.end,
  calendarMonth: `${initYear}-${pad2(initMonth)}`,
  calendarSelectedDate: today
};

let db = null;

function applyTheme(themePref) {
  try { localStorage.setItem(THEME_CACHE_KEY, themePref); } catch (_) {}
  let effective = themePref;
  if (themePref === 'system') {
    effective = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', effective);

  // Sync native Android StatusBar if running on Capacitor
  if (Capacitor.isNativePlatform && Capacitor.isNativePlatform()) {
    import('@capacitor/status-bar').then(({ StatusBar, Style }) => {
      StatusBar.setStyle({ style: effective === 'dark' ? Style.Dark : Style.Light }).catch(() => {});
      StatusBar.setBackgroundColor({ color: effective === 'dark' ? '#0B1120' : '#FFFFFF' }).catch(() => {});
    }).catch(() => {});
  }
}

function getHeaderTitle(t) {
  if (state.route === 'transactions') return t('navTransactions');
  if (state.route === 'reports') return t('reports');
  if (state.route === 'accounts') return t('accounts');
  if (state.route === 'loans') return t('loans');
  if (state.route === 'categories') return t('categories');
  if (state.route === 'more') {
    if (state.moreSubView === 'backup') return t('backupRestore');
    if (state.moreSubView === 'settings') return t('settings');
    return t('navMore');
  }
  return `${t('appName')} (${t('appNameBn')})`;
}

function isSubRoute() {
  return (
    state.route === 'accounts' ||
    state.route === 'loans' ||
    state.route === 'categories' ||
    (state.route === 'more' && state.moreSubView !== 'menu')
  );
}

function renderHeader(t) {
  const header = document.getElementById('app-header');
  const showBack = isSubRoute();
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

  header.innerHTML = `
    <div class="header-brand">
      ${showBack
        ? `<button type="button" class="icon-btn" id="hdr-back" aria-label="Back">${iconSvg('chevron-left', 20)}</button>`
        : `<img src="./icon.png" alt="HISAB" class="brand-mark-img" />`
      }
      <div>
        <h1 class="header-title">${escHtml(getHeaderTitle(t))}</h1>
        ${state.route === 'home' ? `<span class="header-subtitle">${escHtml(t('tagline'))}</span>` : ''}
      </div>
    </div>
    <div class="header-actions">
      <button type="button" class="icon-btn" id="hdr-lang-toggle" title="Switch Language" style="font-size:12px;font-weight:700;">
        ${state.settings.language === 'bn' ? 'EN' : 'বাং'}
      </button>
      <button type="button" class="icon-btn" id="hdr-theme-toggle" aria-label="Toggle Theme">
        ${iconSvg(isDark ? 'sun' : 'moon', 18)}
      </button>
    </div>
  `;

  if (showBack) {
    header.querySelector('#hdr-back').onclick = goBack;
  }

  header.querySelector('#hdr-lang-toggle').onclick = async () => {
    const next = state.settings.language === 'bn' ? 'en' : 'bn';
    await db.setSetting('language', next);
    await reloadSettingsAndRender();
  };

  header.querySelector('#hdr-theme-toggle').onclick = async () => {
    const next = isDark ? 'light' : 'dark';
    await db.setSetting('theme', next);
    await reloadSettingsAndRender();
  };
}

function renderBottomNav(t) {
  const nav = document.getElementById('bottom-nav');
  const activeNav = ['accounts', 'loans', 'categories'].includes(state.route) ? 'more' : state.route;

  nav.innerHTML = `
    <button type="button" class="nav-item ${activeNav === 'home' ? 'active' : ''}" data-nav="home">
      ${iconSvg('home', 21)}
      <span>${escHtml(t('navHome'))}</span>
    </button>
    <button type="button" class="nav-item ${activeNav === 'transactions' ? 'active' : ''}" data-nav="transactions">
      ${iconSvg('transactions', 21)}
      <span>${escHtml(t('navTransactions'))}</span>
    </button>
    <div class="nav-add-wrap">
      <button type="button" class="nav-add-btn" id="nav-add-fab" aria-label="${escHtml(t('navAdd'))}">
        ${iconSvg('plus', 26)}
      </button>
    </div>
    <button type="button" class="nav-item ${activeNav === 'reports' ? 'active' : ''}" data-nav="reports">
      ${iconSvg('reports', 21)}
      <span>${escHtml(t('navReports'))}</span>
    </button>
    <button type="button" class="nav-item ${activeNav === 'more' ? 'active' : ''}" data-nav="more">
      ${iconSvg('more', 21)}
      <span>${escHtml(t('navMore'))}</span>
    </button>
  `;

  nav.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.onclick = () => {
      const target = btn.dataset.nav;
      state.moreSubView = 'menu';
      navigate(target);
    };
  });

  nav.querySelector('#nav-add-fab').onclick = () => openAddEntryModal(buildContext(), 'expense');
}

function goBack() {
  if (state.route === 'more' && state.moreSubView !== 'menu') {
    state.moreSubView = 'menu';
    render();
    return;
  }
  if (['accounts', 'loans', 'categories'].includes(state.route)) {
    state.route = 'more';
    state.moreSubView = 'menu';
    render();
    return;
  }
  state.route = 'home';
  render();
}

function navigate(route, extra = {}) {
  Object.assign(state, extra);
  state.route = route;
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function buildContext() {
  const t = createTranslator(state.settings.language);
  return {
    db,
    state,
    t,
    navigate,
    render,
    reloadSettingsAndRender,
    openAddModal: (tab = 'expense') => openAddEntryModal(buildContext(), tab)
  };
}

async function render() {
  const ctx = buildContext();
  const { t } = ctx;
  renderHeader(t);
  renderBottomNav(t);

  const main = document.getElementById('app-main');
  try {
    if (state.route === 'home') {
      await renderDashboardView(main, ctx);
      try { localStorage.setItem(DASH_HTML_CACHE_KEY, main.innerHTML); } catch (_) {}
    } else if (state.route === 'transactions') {
      await renderTransactionsView(main, ctx);
    } else if (state.route === 'reports') {
      await renderReportsView(main, ctx);
    } else if (state.route === 'more') {
      await renderMoreView(main, ctx);
    } else if (state.route === 'accounts') {
      await renderAccountsView(main, ctx);
    } else if (state.route === 'loans') {
      await renderLoansView(main, ctx);
    } else if (state.route === 'categories') {
      await renderCategoriesView(main, ctx);
    }
  } catch (err) {
    console.error('Render error:', err);
    showToast(err.message || 'An error occurred', 'error');
  }
}

async function reloadSettingsAndRender() {
  state.settings = await db.getSettings();
  state.settings.app_version = APP_VERSION;
  try { localStorage.setItem(LANG_CACHE_KEY, state.settings.language); } catch (_) {}
  applyTheme(state.settings.theme);
  await render();
}

function paintCachedShellImmediately() {
  try {
    const t = createTranslator(state.settings.language);
    renderHeader(t);
    renderBottomNav(t);
    const cachedHtml = localStorage.getItem(DASH_HTML_CACHE_KEY);
    if (cachedHtml) {
      const main = document.getElementById('app-main');
      if (main) main.innerHTML = cachedHtml;
    }
  } catch (_) {
    // Ignore cache read issues
  }
}

async function runBackgroundUpdateCheck() {
  try {
    const info = await checkForAppUpdate();
    if (info.available) {
      const t = createTranslator(state.settings.language);
      showUpdatePromptModal(info, t);
    }
  } catch (_) {
    // Silent when offline
  }
}

async function bootstrap() {
  // 1. Paint cached UI immediately so app opens instantaneously
  paintCachedShellImmediately();

  if (Capacitor.isNativePlatform && Capacitor.isNativePlatform()) {
    import('@capacitor/splash-screen').then(({ SplashScreen }) => {
      SplashScreen.hide().catch(() => {});
    }).catch(() => {});
  }

  try {
    // 2. Open SQLite database & hydrate live data
    db = await HisabDatabase.open();
    state.settings = await db.getSettings();
    state.settings.app_version = APP_VERSION;
    try { localStorage.setItem(LANG_CACHE_KEY, state.settings.language); } catch (_) {}
    applyTheme(state.settings.theme);

    // Watch OS theme changes when set to 'system'
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (state.settings.theme === 'system') applyTheme('system');
      });
    }

    // Android hardware back button support
    if (Capacitor.isNativePlatform && Capacitor.isNativePlatform()) {
      import('@capacitor/app').then(({ App }) => {
        App.addListener('backButton', () => {
          const modal = document.getElementById('modal-root');
          if (modal && modal.classList.contains('open')) {
            closeModal();
            return;
          }
          if (isSubRoute()) {
            goBack();
            return;
          }
          if (state.route !== 'home') {
            navigate('home');
            return;
          }
          App.exitApp();
        });
      }).catch(() => {});
    }

    await render();

    // 3. Silently check GitHub for APK updates without blocking UI
    setTimeout(() => runBackgroundUpdateCheck(), 1200);
  } catch (err) {
    console.error('Bootstrap failed:', err);
    document.getElementById('app-main').innerHTML = `
      <div class="card empty-state">
        <strong>Failed to start HISAB</strong>
        <p>${escHtml(err?.message || String(err))}</p>
      </div>
    `;
  }
}

bootstrap();
