/**
 * Accounts Management View:
 * Create, rename, edit opening balance, view account-wise transaction history,
 * archive/unarchive, delete safely (blocks deletion when history exists), and quick transfer.
 */

import { iconSvg } from '../icons.js';
import { escHtml, confirmDialog, showToast, openModal, renderTransactionItem } from '../components.js';
import { openAccountModal, openAddEntryModal } from './formsModal.js';
import { formatBDT } from '../../utils/money.js';

export async function renderAccountsView(container, ctx) {
  const { db, state, t, render } = ctx;
  const lang = state.settings.language;
  const dateFormat = state.settings.date_format;
  const allAccounts = await db.getAccounts({ includeArchived: true });
  const active = allAccounts.filter((a) => !a.is_archived);
  const archived = allAccounts.filter((a) => a.is_archived);
  const totalBalance = allAccounts.reduce((s, a) => s + a.current_balance, 0);

  const renderCard = (acc) => `
    <div class="list-item" style="align-items:flex-start;">
      <div class="item-icon" style="background:${escHtml(acc.color)}22;color:${escHtml(acc.color)};">
        ${iconSvg(acc.icon || 'wallet', 19)}
      </div>
      <div class="item-body">
        <div class="item-title">
          ${escHtml(acc.name)}
          ${acc.is_archived ? `<span class="badge badge-archived" style="margin-left:6px;">${escHtml(t('archiveAccount'))}</span>` : ''}
        </div>
        <div class="item-meta">
          <span>${escHtml(t('openingBalance'))}: <strong class="num">${escHtml(formatBDT(acc.opening_balance, { lang }))}</strong></span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
          <button type="button" class="btn btn-secondary btn-sm" data-acc-history="${escHtml(acc.id)}">${escHtml(t('accountHistory'))} (${acc.tx_count})</button>
          <button type="button" class="btn btn-secondary btn-sm" data-acc-edit="${escHtml(acc.id)}">${escHtml(t('edit'))}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-acc-archive="${escHtml(acc.id)}" data-archived="${acc.is_archived}">
            ${escHtml(acc.is_archived ? t('unarchiveAccount') : t('archiveAccount'))}
          </button>
          <button type="button" class="btn btn-danger btn-sm" data-acc-delete="${escHtml(acc.id)}">${escHtml(t('delete'))}</button>
        </div>
      </div>
      <div class="item-right">
        <div class="item-amount num ${acc.current_balance < 0 ? 'text-expense' : 'text-primary'}">
          ${escHtml(formatBDT(acc.current_balance, { lang }))}
        </div>
        <div class="item-sub">${escHtml(t('currentBalance'))}</div>
      </div>
    </div>
  `;

  container.innerHTML = `
    <section class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
      <div>
        <div class="text-muted" style="font-size:12px;">${escHtml(t('availableBalance'))}</div>
        <div class="stat-value num" style="font-size:22px;">${escHtml(formatBDT(totalBalance, { lang }))}</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn btn-secondary btn-sm" id="acc-transfer-btn">${iconSvg('transactions', 15)} ${escHtml(t('transfer'))}</button>
        <button type="button" class="btn btn-primary btn-sm" id="acc-add-btn">${iconSvg('plus', 15)} ${escHtml(t('addAccount'))}</button>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">${escHtml(t('accounts'))}</h3>
      </div>
      <div class="list">${active.map(renderCard).join('')}</div>
    </section>

    ${archived.length > 0 ? `
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">${escHtml(t('archivedAccounts'))}</h3>
        </div>
        <div class="list">${archived.map(renderCard).join('')}</div>
      </section>
    ` : ''}
  `;

  container.querySelector('#acc-add-btn').onclick = () => openAccountModal(ctx, null);
  container.querySelector('#acc-transfer-btn').onclick = () => openAddEntryModal(ctx, 'transfer');

  container.querySelectorAll('[data-acc-edit]').forEach((btn) => {
    btn.onclick = () => {
      const acc = allAccounts.find((a) => a.id === btn.dataset.accEdit);
      if (acc) openAccountModal(ctx, acc);
    };
  });

  container.querySelectorAll('[data-acc-archive]').forEach((btn) => {
    btn.onclick = async () => {
      const isCurrentlyArchived = btn.dataset.archived === '1';
      await db.setAccountArchived(btn.dataset.accArchive, !isCurrentlyArchived);
      await render();
    };
  });

  container.querySelectorAll('[data-acc-delete]').forEach((btn) => {
    btn.onclick = async () => {
      const ok = await confirmDialog({
        title: t('delete'),
        message: t('deleteAccountConfirm'),
        confirmLabel: t('delete'),
        cancelLabel: t('cancel'),
        danger: true
      });
      if (!ok) return;
      try {
        await db.deleteAccount(btn.dataset.accDelete);
        showToast(t('txDeleted'), 'success');
        await render();
      } catch (err) {
        showToast(err.message === 'ACCOUNT_HAS_HISTORY' ? t('accountHasHistory') : err.message, 'error', 4000);
      }
    };
  });

  container.querySelectorAll('[data-acc-history]').forEach((btn) => {
    btn.onclick = async () => {
      const acc = allAccounts.find((a) => a.id === btn.dataset.accHistory);
      if (!acc) return;
      const txs = await db.getTransactions({ accountId: acc.id, limit: 200 });
      openModal({
        title: `${acc.name} - ${t('accountHistory')}`,
        contentHtml: txs.length === 0
          ? `<div class="empty-state">${escHtml(t('noTransactionsYet'))}</div>`
          : `<div class="list">${txs.map((tx) => renderTransactionItem(tx, { lang, dateFormat, t })).join('')}</div>`
      });
    };
  });
}
