/**
 * Dedicated Loan Management View (Phase 5):
 * - Money Lent (Receivable) & Money Borrowed (Payable)
 * - Partial and multiple repayments linked to loan & account
 * - Optional interest recorded as Income (for lent) or Expense (for borrowed)
 * - Repayment history inspection & deletion
 */

import { iconSvg } from '../icons.js';
import { escHtml, confirmDialog, showToast, openModal } from '../components.js';
import { openAddEntryModal, openRepaymentModal } from './formsModal.js';
import { formatBDT } from '../../utils/money.js';
import { formatDisplayDate } from '../../utils/date.js';

function statusBadge(status, t) {
  if (status === 'fully_paid') return `<span class="badge badge-paid">${escHtml(t('statusPaid'))}</span>`;
  if (status === 'partially_paid') return `<span class="badge badge-partial">${escHtml(t('statusPartial'))}</span>`;
  return `<span class="badge badge-pending">${escHtml(t('statusPending'))}</span>`;
}

export async function renderLoansView(container, ctx) {
  const { db, state, t, render } = ctx;
  const lang = state.settings.language;
  const dateFormat = state.settings.date_format;
  const activeTab = state.loanTab || 'lent';

  const allLoans = await db.getLoans();
  const lentLoans = allLoans.filter((l) => l.type === 'lent');
  const borrowedLoans = allLoans.filter((l) => l.type === 'borrowed');
  const visibleLoans = activeTab === 'lent' ? lentLoans : borrowedLoans;

  const totalReceivable = lentLoans.reduce((s, l) => s + l.outstanding, 0);
  const totalPayable = borrowedLoans.reduce((s, l) => s + l.outstanding, 0);

  container.innerHTML = `
    <section class="grid-2">
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('receivable'))}</span>
        <span class="stat-value num text-receivable">${escHtml(formatBDT(totalReceivable, { lang }))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('payable'))}</span>
        <span class="stat-value num text-payable">${escHtml(formatBDT(totalPayable, { lang }))}</span>
      </div>
    </section>

    <section class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;">
        <div class="tabs" style="flex:1;">
          <button type="button" class="tab-btn ${activeTab === 'lent' ? 'active' : ''}" data-loan-tab="lent">${escHtml(t('receivable'))} (${lentLoans.length})</button>
          <button type="button" class="tab-btn ${activeTab === 'borrowed' ? 'active' : ''}" data-loan-tab="borrowed">${escHtml(t('payable'))} (${borrowedLoans.length})</button>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="loan-add-btn">${iconSvg('plus', 15)} ${escHtml(t('addLoan'))}</button>
      </div>

      ${visibleLoans.length === 0
        ? `<div class="empty-state">${escHtml(t('noLoansYet'))}</div>`
        : `<div class="list">
            ${visibleLoans.map((l) => {
              const pct = Math.min(100, Math.round((l.amount_repaid / l.principal_amount) * 100));
              return `
                <div class="list-item" style="flex-direction:column;align-items:stretch;gap:10px;">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                    <div>
                      <div class="item-title" style="display:flex;align-items:center;gap:8px;">
                        <span>${escHtml(l.person_name)}</span>
                        ${statusBadge(l.status, t)}
                      </div>
                      <div class="item-meta">
                        <span>${escHtml(formatDisplayDate(l.date, dateFormat, lang))}</span>
                        ${l.due_date ? `<span>• ${escHtml(t('dueDate'))}: ${escHtml(formatDisplayDate(l.due_date, dateFormat, lang))}</span>` : ''}
                        ${l.phone ? `<span>• ${escHtml(l.phone)}</span>` : ''}
                      </div>
                      ${l.description ? `<div class="item-meta">${escHtml(l.description)}</div>` : ''}
                    </div>
                    <div class="item-right">
                      <div class="item-amount num ${l.type === 'lent' ? 'text-receivable' : 'text-payable'}">
                        ${escHtml(formatBDT(l.outstanding, { lang }))}
                      </div>
                      <div class="item-sub">${escHtml(t('outstanding'))}</div>
                    </div>
                  </div>

                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted);margin-bottom:4px;">
                      <span>${escHtml(t('amountRepaid'))}: <strong class="num">${escHtml(formatBDT(l.amount_repaid, { lang }))}</strong></span>
                      <span>${escHtml(t('principalAmount'))}: <strong class="num">${escHtml(formatBDT(l.principal_amount, { lang }))}</strong> (${pct}%)</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill" style="width:${pct}%;background:${l.type === 'lent' ? 'var(--receivable)' : 'var(--payable)'};"></div>
                    </div>
                  </div>

                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    ${l.status !== 'fully_paid' ? `
                      <button type="button" class="btn btn-primary btn-sm" data-loan-repay="${escHtml(l.id)}">
                        ${escHtml(t('recordRepayment'))}
                      </button>
                    ` : ''}
                    <button type="button" class="btn btn-secondary btn-sm" data-loan-history="${escHtml(l.id)}">
                      ${escHtml(t('repaymentHistory'))}
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" data-loan-delete="${escHtml(l.id)}">
                      ${escHtml(t('delete'))}
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>`
      }
    </section>

    <div class="form-hint">${escHtml(t('loanAccountingNote'))}</div>
  `;

  container.querySelectorAll('[data-loan-tab]').forEach((btn) => {
    btn.onclick = () => {
      state.loanTab = btn.dataset.loanTab;
      render();
    };
  });

  container.querySelector('#loan-add-btn').onclick = () => openAddEntryModal(ctx, 'loan');

  container.querySelectorAll('[data-loan-repay]').forEach((btn) => {
    btn.onclick = () => {
      const loan = allLoans.find((l) => l.id === btn.dataset.loanRepay);
      if (loan) openRepaymentModal(ctx, loan);
    };
  });

  container.querySelectorAll('[data-loan-history]').forEach((btn) => {
    btn.onclick = async () => {
      const detail = await db.getLoanById(btn.dataset.loanHistory);
      if (!detail) return;
      openModal({
        title: `${detail.person_name} - ${t('repaymentHistory')}`,
        contentHtml: detail.repayments.length === 0
          ? `<div class="empty-state">${escHtml(t('noTransactionsYet'))}</div>`
          : `<div class="list">
              ${detail.repayments.map((r) => `
                <div class="list-item">
                  <div class="item-body">
                    <div class="item-title num">
                      ${escHtml(formatBDT(r.principal_amount, { lang }))}
                      ${r.interest_amount > 0 ? `<span class="text-muted" style="font-size:12px;"> (+ ${escHtml(formatBDT(r.interest_amount, { lang }))} interest)</span>` : ''}
                    </div>
                    <div class="item-meta">
                      <span>${escHtml(formatDisplayDate(r.date, dateFormat, lang))}</span>
                      <span>•</span>
                      <span>${escHtml(r.account_name || '')}</span>
                      ${r.note ? `<span>• ${escHtml(r.note)}</span>` : ''}
                    </div>
                  </div>
                  <button type="button" class="icon-btn danger" style="width:32px;height:32px;" data-del-rep="${escHtml(r.id)}" aria-label="${escHtml(t('delete'))}">
                    ${iconSvg('trash', 15)}
                  </button>
                </div>
              `).join('')}
            </div>`,
        onMount: (body) => {
          body.querySelectorAll('[data-del-rep]').forEach((delBtn) => {
            delBtn.onclick = async () => {
              await db.deleteLoanRepayment(delBtn.dataset.delRep);
              showToast(t('txDeleted'), 'success');
              await render();
              body.closest('.modal-root')?.click();
            };
          });
        }
      });
    };
  });

  container.querySelectorAll('[data-loan-delete]').forEach((btn) => {
    btn.onclick = async () => {
      const ok = await confirmDialog({
        title: t('delete'),
        message: t('deleteLoanConfirm'),
        confirmLabel: t('delete'),
        cancelLabel: t('cancel'),
        danger: true
      });
      if (!ok) return;
      await db.deleteLoan(btn.dataset.loanDelete);
      showToast(t('txDeleted'), 'success');
      await render();
    };
  });
}
