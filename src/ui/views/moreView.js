/**
 * More Hub, Backup & Restore View, and Settings View (Phase 7).
 */

import { iconSvg } from '../icons.js';
import { escHtml, confirmDialog, showToast } from '../components.js';
import { exportAndShareFile, saveSafetyBackup, loadSafetyBackup } from '../../services/fileService.js';
import { checkForAppUpdate, showUpdatePromptModal } from '../../services/updateService.js';
import { todayISO } from '../../utils/date.js';

export async function renderMoreView(container, ctx) {
  const { state, t, navigate } = ctx;
  const sub = state.moreSubView || 'menu';

  if (sub === 'backup') {
    await renderBackupView(container, ctx);
    return;
  }
  if (sub === 'settings') {
    await renderSettingsView(container, ctx);
    return;
  }

  container.innerHTML = `
    <section class="card">
      <button type="button" class="menu-item" data-go="accounts">
        <span class="menu-left">
          <span class="item-icon" style="background:var(--primary-soft);color:var(--primary);">${iconSvg('wallet', 19)}</span>
          <span>
            <div class="item-title">${escHtml(t('accounts'))}</div>
            <div class="item-meta">Cash, Bank, bKash, Nagad, Rocket</div>
          </span>
        </span>
        ${iconSvg('chevron-right', 18)}
      </button>

      <button type="button" class="menu-item" data-go="loans">
        <span class="menu-left">
          <span class="item-icon" style="background:var(--payable-soft);color:var(--payable);">${iconSvg('hand-coins', 19)}</span>
          <span>
            <div class="item-title">${escHtml(t('loans'))}</div>
            <div class="item-meta">${escHtml(t('receivable'))} & ${escHtml(t('payable'))}</div>
          </span>
        </span>
        ${iconSvg('chevron-right', 18)}
      </button>

      <button type="button" class="menu-item" data-go="calendar">
        <span class="menu-left">
          <span class="item-icon" style="background:var(--receivable-soft);color:var(--receivable);">${iconSvg('calendar', 19)}</span>
          <span>
            <div class="item-title">${escHtml(t('calendar'))}</div>
            <div class="item-meta">${escHtml(t('selectDatePrompt'))}</div>
          </span>
        </span>
        ${iconSvg('chevron-right', 18)}
      </button>

      <button type="button" class="menu-item" data-go="categories">
        <span class="menu-left">
          <span class="item-icon" style="background:var(--income-soft);color:var(--income-dark);">${iconSvg('tag', 19)}</span>
          <span>
            <div class="item-title">${escHtml(t('categories'))}</div>
            <div class="item-meta">${escHtml(t('incomeCategories'))} & ${escHtml(t('expenseCategories'))}</div>
          </span>
        </span>
        ${iconSvg('chevron-right', 18)}
      </button>

      <button type="button" class="menu-item" data-sub="backup">
        <span class="menu-left">
          <span class="item-icon" style="background:var(--primary-soft);color:var(--primary);">${iconSvg('download', 19)}</span>
          <span>
            <div class="item-title">${escHtml(t('backupRestore'))}</div>
            <div class="item-meta">JSON Backup, Restore & CSV Export</div>
          </span>
        </span>
        ${iconSvg('chevron-right', 18)}
      </button>

      <button type="button" class="menu-item" data-sub="settings">
        <span class="menu-left">
          <span class="item-icon">${iconSvg('settings', 19)}</span>
          <span>
            <div class="item-title">${escHtml(t('settings'))}</div>
            <div class="item-meta">${escHtml(t('language'))}, ${escHtml(t('theme'))}, ${escHtml(t('dateFormat'))}</div>
          </span>
        </span>
        ${iconSvg('chevron-right', 18)}
      </button>
    </section>

    <section class="card">
      <div style="display:flex;gap:12px;align-items:flex-start;">
        <span class="item-icon" style="background:var(--income-soft);color:var(--income-dark);">${iconSvg('shield', 20)}</span>
        <div>
          <div class="item-title">${escHtml(t('privacyTitle'))}</div>
          <p style="margin:6px 0 0;font-size:13px;color:var(--text-secondary);line-height:1.5;">
            ${escHtml(t('privacyDesc'))}
          </p>
          <div style="margin-top:8px;font-size:12px;color:var(--text-muted);">
            <strong>${escHtml(t('appName'))} (${escHtml(t('appNameBn'))})</strong> • ${escHtml(t('version'))} ${escHtml(state.settings.app_version || '1.0.0')}
          </div>
        </div>
      </div>
    </section>
  `;

  container.querySelectorAll('[data-go]').forEach((btn) => {
    btn.onclick = () => {
      const target = btn.dataset.go;
      if (target === 'calendar') {
        state.reportTab = 'calendar';
        navigate('reports');
      } else {
        navigate(target);
      }
    };
  });

  container.querySelectorAll('[data-sub]').forEach((btn) => {
    btn.onclick = () => {
      state.moreSubView = btn.dataset.sub;
      ctx.render();
    };
  });
}

async function renderBackupView(container, ctx) {
  const { db, t, reloadSettingsAndRender } = ctx;
  const safety = await loadSafetyBackup();

  container.innerHTML = `
    <section class="card form-stack">
      <div class="card-header" style="margin-bottom:0;">
        <h3 class="card-title">${escHtml(t('exportJson'))}</h3>
      </div>
      <p style="margin:0;font-size:13px;color:var(--text-secondary);">${escHtml(t('exportJsonDesc'))}</p>
      <button type="button" class="btn btn-primary btn-block" id="btn-export-json">
        ${iconSvg('json', 18)} ${escHtml(t('exportJson'))} / ${escHtml(t('shareBackup'))}
      </button>
    </section>

    <section class="card form-stack">
      <div class="card-header" style="margin-bottom:0;">
        <h3 class="card-title">${escHtml(t('restoreJson'))}</h3>
      </div>
      <p style="margin:0;font-size:13px;color:var(--text-secondary);">${escHtml(t('restoreJsonDesc'))}</p>
      <input type="file" id="restore-file-input" accept=".json,application/json" style="display:none;" />
      <button type="button" class="btn btn-secondary btn-block" id="btn-restore-json">
        ${iconSvg('upload', 18)} ${escHtml(t('restoreJson'))}
      </button>
      <div class="form-hint">${escHtml(t('safetyBackupNote'))}</div>
      ${safety ? `
        <button type="button" class="btn btn-secondary btn-sm" id="btn-restore-safety">
          ${iconSvg('restore', 15)} ${escHtml(t('lastSafetyBackup'))} (${escHtml(safety.exportedAt?.slice(0, 10) || '')})
        </button>
      ` : ''}
    </section>

    <section class="card form-stack">
      <div class="card-header" style="margin-bottom:0;">
        <h3 class="card-title">CSV Exports</h3>
      </div>
      <button type="button" class="btn btn-secondary btn-block" id="btn-csv-tx">
        ${iconSvg('csv', 18)} ${escHtml(t('exportCsvTx'))}
      </button>
      <button type="button" class="btn btn-secondary btn-block" id="btn-csv-acc">
        ${iconSvg('csv', 18)} ${escHtml(t('exportCsvAccounts'))}
      </button>
      <button type="button" class="btn btn-secondary btn-block" id="btn-csv-loans">
        ${iconSvg('csv', 18)} ${escHtml(t('exportCsvLoans'))}
      </button>
    </section>
  `;

  container.querySelector('#btn-export-json').onclick = async () => {
    try {
      const payload = await db.exportFullBackup();
      const filename = `hisab-backup-${todayISO()}.json`;
      await exportAndShareFile({
        filename,
        content: JSON.stringify(payload, null, 2),
        mimeType: 'application/json',
        shareTitle: 'HISAB Backup'
      });
      showToast(t('backupCreated'), 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const fileInput = container.querySelector('#restore-file-input');
  container.querySelector('#btn-restore-json').onclick = () => fileInput.click();

  fileInput.onchange = async (e) => {
    const file = e.target.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const check = db.validateBackupPayload(parsed);
      if (!check.valid) {
        showToast(`${t('invalidBackup')} (${check.error})`, 'error', 4000);
        return;
      }
      const ok = await confirmDialog({
        title: t('restoreConfirmTitle'),
        message: t('restoreConfirmMsg'),
        confirmLabel: t('confirm'),
        cancelLabel: t('cancel'),
        danger: true
      });
      if (!ok) return;

      const { safetyBackup } = await db.restoreFromBackup(parsed);
      await saveSafetyBackup(safetyBackup);
      showToast(t('restoreSuccess'), 'success', 3500);
      await reloadSettingsAndRender();
    } catch (_) {
      showToast(t('invalidBackup'), 'error', 4000);
    }
  };

  const safetyBtn = container.querySelector('#btn-restore-safety');
  if (safetyBtn && safety) {
    safetyBtn.onclick = async () => {
      const ok = await confirmDialog({
        title: t('lastSafetyBackup'),
        message: t('restoreConfirmMsg'),
        confirmLabel: t('confirm'),
        cancelLabel: t('cancel'),
        danger: true
      });
      if (!ok) return;
      try {
        const { safetyBackup } = await db.restoreFromBackup(safety);
        await saveSafetyBackup(safetyBackup);
        showToast(t('restoreSuccess'), 'success');
        await reloadSettingsAndRender();
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  }

  container.querySelector('#btn-csv-tx').onclick = async () => {
    const csv = await db.exportTransactionsCsv();
    await exportAndShareFile({ filename: `hisab-transactions-${todayISO()}.csv`, content: csv, mimeType: 'text/csv', shareTitle: 'HISAB Transactions CSV' });
    showToast(t('backupCreated'), 'success');
  };
  container.querySelector('#btn-csv-acc').onclick = async () => {
    const csv = await db.exportAccountsCsv();
    await exportAndShareFile({ filename: `hisab-accounts-${todayISO()}.csv`, content: csv, mimeType: 'text/csv', shareTitle: 'HISAB Accounts CSV' });
    showToast(t('backupCreated'), 'success');
  };
  container.querySelector('#btn-csv-loans').onclick = async () => {
    const csv = await db.exportLoansCsv();
    await exportAndShareFile({ filename: `hisab-loans-${todayISO()}.csv`, content: csv, mimeType: 'text/csv', shareTitle: 'HISAB Loans CSV' });
    showToast(t('backupCreated'), 'success');
  };
}

async function renderSettingsView(container, ctx) {
  const { db, state, t, reloadSettingsAndRender } = ctx;
  const s = state.settings;

  container.innerHTML = `
    <section class="card form-stack">
      <div class="field">
        <label>${escHtml(t('language'))}</label>
        <select id="set-lang" class="select">
          <option value="en" ${s.language === 'en' ? 'selected' : ''}>English</option>
          <option value="bn" ${s.language === 'bn' ? 'selected' : ''}>বাংলা (Bengali)</option>
        </select>
      </div>

      <div class="field">
        <label>${escHtml(t('theme'))}</label>
        <select id="set-theme" class="select">
          <option value="system" ${s.theme === 'system' ? 'selected' : ''}>${escHtml(t('themeSystem'))}</option>
          <option value="light" ${s.theme === 'light' ? 'selected' : ''}>${escHtml(t('themeLight'))}</option>
          <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>${escHtml(t('themeDark'))}</option>
        </select>
      </div>

      <div class="field">
        <label>${escHtml(t('currency'))}</label>
        <input type="text" class="input" value="BDT (৳) - Bangladeshi Taka" disabled />
      </div>

      <div class="field">
        <label>${escHtml(t('firstDayOfWeek'))}</label>
        <select id="set-dow" class="select">
          <option value="6" ${s.first_day_of_week === '6' ? 'selected' : ''}>${escHtml(t('daySat'))}</option>
          <option value="0" ${s.first_day_of_week === '0' ? 'selected' : ''}>${escHtml(t('daySun'))}</option>
          <option value="1" ${s.first_day_of_week === '1' ? 'selected' : ''}>${escHtml(t('dayMon'))}</option>
        </select>
      </div>

      <div class="field">
        <label>${escHtml(t('dateFormat'))}</label>
        <select id="set-datefmt" class="select">
          <option value="DD MMM YYYY" ${s.date_format === 'DD MMM YYYY' ? 'selected' : ''}>31 Dec 2026</option>
          <option value="DD/MM/YYYY" ${s.date_format === 'DD/MM/YYYY' ? 'selected' : ''}>31/12/2026</option>
          <option value="YYYY-MM-DD" ${s.date_format === 'YYYY-MM-DD' ? 'selected' : ''}>2026-12-31</option>
          <option value="MM/DD/YYYY" ${s.date_format === 'MM/DD/YYYY' ? 'selected' : ''}>12/31/2026</option>
        </select>
      </div>
    </section>

    <section class="card form-stack">
      <div class="card-header" style="margin-bottom:0;">
        <h3 class="card-title">${escHtml(t('aboutApp'))}</h3>
      </div>
      <div style="font-size:13px;color:var(--text-secondary);line-height:1.6;">
        <div><strong>HISAB (হিসাব)</strong> — ${escHtml(t('tagline'))}</div>
        <div>${escHtml(t('version'))}: <strong>v${escHtml(s.app_version || '1.0.2')}</strong></div>
        <div style="margin-top:8px;">${escHtml(t('privacyDesc'))}</div>
      </div>
      <button type="button" class="btn btn-secondary btn-block" id="btn-check-updates">
        ${iconSvg('download', 17)} ${escHtml(t('checkForUpdates'))}
      </button>
    </section>
  `;

  container.querySelector('#btn-check-updates').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    showToast(t('checkingUpdates'));
    try {
      const info = await checkForAppUpdate({ throwOnError: true });
      if (info.available) {
        showUpdatePromptModal(info, t);
      } else {
        showToast(t('upToDate'), 'success');
      }
    } catch (_) {
      showToast(t('updateFailed'), 'error');
    } finally {
      btn.disabled = false;
    }
  };

  container.querySelector('#set-lang').onchange = async (e) => {
    await db.setSetting('language', e.target.value);
    await reloadSettingsAndRender();
  };
  container.querySelector('#set-theme').onchange = async (e) => {
    await db.setSetting('theme', e.target.value);
    await reloadSettingsAndRender();
  };
  container.querySelector('#set-dow').onchange = async (e) => {
    await db.setSetting('first_day_of_week', e.target.value);
    await reloadSettingsAndRender();
  };
  container.querySelector('#set-datefmt').onchange = async (e) => {
    await db.setSetting('date_format', e.target.value);
    await reloadSettingsAndRender();
  };
}
