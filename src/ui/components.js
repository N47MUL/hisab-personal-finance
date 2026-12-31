/**
 * Shared UI helpers: HTML escaping, toasts, bottom-sheet modal, confirmation dialog,
 * and reusable transaction row rendering.
 */

import { iconSvg } from './icons.js';
import { formatBDT } from '../utils/money.js';
import { formatDisplayDate, formatDisplayTime } from '../utils/date.js';

export function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, variant = 'default', durationMs = 2800) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${variant}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, durationMs);
}

export function openModal({ title, contentHtml, onMount }) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = `
    <div class="modal-sheet" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h2 class="modal-title">${escHtml(title)}</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Close">
          ${iconSvg('close', 18)}
        </button>
      </div>
      <div class="modal-body">${contentHtml}</div>
    </div>
  `;
  root.classList.add('open');
  root.setAttribute('aria-hidden', 'false');

  const closeHandler = (e) => {
    if (e.target === root || e.target.closest('[data-close-modal]')) {
      closeModal();
    }
  };
  root.onclick = closeHandler;

  if (typeof onMount === 'function') {
    onMount(root.querySelector('.modal-body'));
  }
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.remove('open');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = '';
  root.onclick = null;
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    openModal({
      title,
      contentHtml: `
        <p style="margin:0 0 18px;color:var(--text-secondary);line-height:1.5;">${escHtml(message)}</p>
        <div class="grid-2">
          <button type="button" class="btn btn-secondary" id="dlg-cancel">${escHtml(cancelLabel)}</button>
          <button type="button" class="btn ${danger ? 'btn-expense' : 'btn-primary'}" id="dlg-confirm">${escHtml(confirmLabel)}</button>
        </div>
      `,
      onMount: (body) => {
        body.querySelector('#dlg-cancel').onclick = () => {
          closeModal();
          resolve(false);
        };
        body.querySelector('#dlg-confirm').onclick = () => {
          closeModal();
          resolve(true);
        };
      }
    });
  });
}

export function getCategoryLabel(item, lang = 'en', fallback = 'Uncategorized') {
  if (!item) return fallback;
  if (lang === 'bn' && item.name_bn) return item.name_bn;
  return item.name || fallback;
}

export function getTxTypeLabel(type, t) {
  switch (type) {
    case 'income': return t('income');
    case 'expense': return t('expense');
    case 'transfer': return t('transfer');
    case 'loan_lent': return t('loanLent');
    case 'loan_borrowed': return t('loanBorrowed');
    case 'loan_repayment_in': return t('loanRepaymentIn');
    case 'loan_repayment_out': return t('loanRepaymentOut');
    default: return type;
  }
}

export function renderTransactionItem(tx, { lang, dateFormat, t, showActions = false }) {
  const isIncome = tx.type === 'income';
  const isExpense = tx.type === 'expense';
  const isTransfer = tx.type === 'transfer';
  const isInflow = isIncome || tx.type === 'loan_borrowed' || tx.type === 'loan_repayment_in';
  const isOutflow = isExpense || tx.type === 'loan_lent' || tx.type === 'loan_repayment_out';

  let amountClass = 'text-primary';
  let prefix = '';
  if (isIncome) {
    amountClass = 'text-income';
    prefix = '+';
  } else if (isExpense) {
    amountClass = 'text-expense';
    prefix = '-';
  } else if (isInflow) {
    amountClass = 'text-receivable';
    prefix = '+';
  } else if (isOutflow) {
    amountClass = 'text-payable';
    prefix = '-';
  }

  let iconName = tx.category_icon || 'tag';
  let iconBg = tx.category_color ? `${tx.category_color}22` : 'var(--surface-alt)';
  let iconColor = tx.category_color || 'var(--text-secondary)';

  if (isTransfer) {
    iconName = 'transactions';
    iconBg = 'var(--primary-soft)';
    iconColor = 'var(--primary)';
  } else if (tx.type.startsWith('loan_')) {
    iconName = 'hand-coins';
    iconBg = isInflow ? 'var(--receivable-soft)' : 'var(--payable-soft)';
    iconColor = isInflow ? 'var(--receivable)' : 'var(--payable)';
  }

  const catName = isTransfer
    ? `${tx.account_name || ''} → ${tx.to_account_name || ''}`
    : tx.type.startsWith('loan_')
      ? getTxTypeLabel(tx.type, t)
      : (lang === 'bn' && tx.category_name_bn ? tx.category_name_bn : (tx.category_name || t('uncategorized')));

  const title = tx.description || catName;
  const subAccount = isTransfer ? t('transfer') : (tx.account_name || '');
  const formattedAmt = `${prefix}${formatBDT(tx.amount, { lang })}`;

  return `
    <div class="list-item" data-tx-id="${escHtml(tx.id)}">
      <div class="item-icon" style="background:${iconBg};color:${iconColor};">
        ${iconSvg(iconName, 19)}
      </div>
      <div class="item-body">
        <div class="item-title">${escHtml(title)}</div>
        <div class="item-meta">
          <span>${escHtml(catName)}</span>
          <span>•</span>
          <span>${escHtml(subAccount)}</span>
        </div>
        <div class="item-meta">
          <span>${escHtml(formatDisplayDate(tx.date, dateFormat, lang))}</span>
          ${tx.time ? `<span>${escHtml(formatDisplayTime(tx.time, lang))}</span>` : ''}
        </div>
      </div>
      <div class="item-right">
        <div class="item-amount num ${amountClass}">${escHtml(formattedAmt)}</div>
        ${showActions && !tx.loan_id ? `
          <div style="display:flex;gap:6px;justify-content:flex-end;margin-top:6px;">
            <button type="button" class="icon-btn" style="width:28px;height:28px;" data-edit-tx="${escHtml(tx.id)}" aria-label="${escHtml(t('edit'))}">
              ${iconSvg('edit', 14)}
            </button>
            <button type="button" class="icon-btn danger" style="width:28px;height:28px;" data-delete-tx="${escHtml(tx.id)}" aria-label="${escHtml(t('delete'))}">
              ${iconSvg('trash', 14)}
            </button>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}
