/**
 * Reusable modal forms for:
 * - Add / Edit Transaction (Expense, Income, Transfer)
 * - Add / Edit Loan & Record Loan Repayment
 * - Add / Edit Account
 * - Add / Edit Category
 */

import { escHtml, openModal, closeModal, showToast, getCategoryLabel } from '../components.js';
import { toPoisha, poishaToInputString, formatBDT } from '../../utils/money.js';
import { todayISO, nowTimeHHMM } from '../../utils/date.js';

const COLOR_PALETTE = [
  '#2563EB', '#10B981', '#EF4444', '#F97316', '#E2136E',
  '#8B5CF6', '#0D9488', '#D97706', '#0284C7', '#64748B'
];

/**
 * Open the unified Add (+) Entry modal with tabs: Expense | Income | Transfer | Loan
 */
export async function openAddEntryModal(ctx, initialTab = 'expense') {
  const { db, state, t, render } = ctx;
  const lang = state.settings.language;
  const accounts = await db.getAccounts({ includeArchived: false });
  const incomeCats = await db.getCategories('income');
  const expenseCats = await db.getCategories('expense');

  let activeTab = initialTab;

  const buildContent = () => {
    const accOptions = accounts.map((a) =>
      `<option value="${escHtml(a.id)}">${escHtml(a.name)} (${escHtml(formatBDT(a.current_balance, { lang }))})</option>`
    ).join('');

    const cats = activeTab === 'income' ? incomeCats : expenseCats;
    const catOptions = cats.map((c) =>
      `<option value="${escHtml(c.id)}">${escHtml(getCategoryLabel(c, lang))}</option>`
    ).join('');

    const today = todayISO();
    const nowTime = nowTimeHHMM();

    if (activeTab === 'loan') {
      return `
        <div class="tabs" style="margin-bottom:14px;">
          <button type="button" class="tab-btn" data-entry-tab="expense">${escHtml(t('expense'))}</button>
          <button type="button" class="tab-btn" data-entry-tab="income">${escHtml(t('income'))}</button>
          <button type="button" class="tab-btn" data-entry-tab="transfer">${escHtml(t('transfer'))}</button>
          <button type="button" class="tab-btn active" data-entry-tab="loan">${escHtml(t('loan'))}</button>
        </div>
        <form id="entry-form" class="form-stack">
          <div class="field">
            <label>${escHtml(t('loan'))}</label>
            <select class="select" name="loanType">
              <option value="lent">${escHtml(t('moneyLent'))}</option>
              <option value="borrowed">${escHtml(t('moneyBorrowed'))}</option>
            </select>
          </div>
          <div class="field">
            <label>${escHtml(t('personName'))} *</label>
            <input class="input" type="text" name="personName" required placeholder="e.g. Rahim / করিম" />
          </div>
          <div class="field">
            <label>${escHtml(t('phone'))}</label>
            <input class="input" type="tel" name="phone" placeholder="01XXXXXXXXX" />
          </div>
          <div class="field">
            <label>${escHtml(t('principalAmount'))} *</label>
            <input class="input input-amount num" type="text" inputmode="decimal" name="amount" required placeholder="0.00" />
          </div>
          <div class="field">
            <label>${escHtml(t('account'))} *</label>
            <select class="select" name="accountId" required>${accOptions}</select>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>${escHtml(t('date'))} *</label>
              <input class="input" type="date" name="date" value="${today}" required />
            </div>
            <div class="field">
              <label>${escHtml(t('dueDate'))}</label>
              <input class="input" type="date" name="dueDate" />
            </div>
          </div>
          <div class="field">
            <label>${escHtml(t('description'))}</label>
            <input class="input" type="text" name="description" placeholder="${escHtml(t('descPlaceholder'))}" />
          </div>
          <div class="form-hint">${escHtml(t('loanAccountingNote'))}</div>
          <button type="submit" class="btn btn-primary btn-block">${escHtml(t('save'))}</button>
        </form>
      `;
    }

    const isTransfer = activeTab === 'transfer';
    const btnClass = activeTab === 'income' ? 'btn-income' : activeTab === 'expense' ? 'btn-expense' : 'btn-primary';

    return `
      <div class="tabs" style="margin-bottom:14px;">
        <button type="button" class="tab-btn ${activeTab === 'expense' ? 'active' : ''}" data-entry-tab="expense">${escHtml(t('expense'))}</button>
        <button type="button" class="tab-btn ${activeTab === 'income' ? 'active' : ''}" data-entry-tab="income">${escHtml(t('income'))}</button>
        <button type="button" class="tab-btn ${activeTab === 'transfer' ? 'active' : ''}" data-entry-tab="transfer">${escHtml(t('transfer'))}</button>
        <button type="button" class="tab-btn" data-entry-tab="loan">${escHtml(t('loan'))}</button>
      </div>
      <form id="entry-form" class="form-stack">
        <div class="field">
          <label>${escHtml(t('amount'))} *</label>
          <input class="input input-amount num" type="text" inputmode="decimal" name="amount" required placeholder="0.00" autofocus />
        </div>
        ${isTransfer ? `
          <div class="field">
            <label>${escHtml(t('fromAccount'))} *</label>
            <select class="select" name="accountId" required>${accOptions}</select>
          </div>
          <div class="field">
            <label>${escHtml(t('toAccount'))} *</label>
            <select class="select" name="toAccountId" required>${accOptions}</select>
          </div>
          <div class="form-hint">${escHtml(t('transferNote'))}</div>
        ` : `
          <div class="field">
            <label>${escHtml(t('category'))} *</label>
            <select class="select" name="categoryId" required>${catOptions}</select>
          </div>
          <div class="field">
            <label>${escHtml(t('account'))} *</label>
            <select class="select" name="accountId" required>${accOptions}</select>
          </div>
        `}
        <div class="grid-2">
          <div class="field">
            <label>${escHtml(t('date'))} *</label>
            <input class="input" type="date" name="date" value="${today}" required />
          </div>
          <div class="field">
            <label>${escHtml(t('time'))}</label>
            <input class="input" type="time" name="time" value="${nowTime}" />
          </div>
        </div>
        <div class="field">
          <label>${escHtml(t('description'))}</label>
          <input class="input" type="text" name="description" placeholder="${escHtml(t('descPlaceholder'))}" />
        </div>
        <div class="field">
          <label>${escHtml(t('note'))}</label>
          <textarea class="textarea" name="note" placeholder="${escHtml(t('notePlaceholder'))}"></textarea>
        </div>
        <button type="submit" class="btn ${btnClass} btn-block">${escHtml(t('save'))}</button>
      </form>
    `;
  };

  const mountBody = (body) => {
    // Default second account for transfer
    const toSel = body.querySelector('select[name="toAccountId"]');
    if (toSel && accounts.length > 1) {
      toSel.selectedIndex = 1;
    }

    body.querySelectorAll('[data-entry-tab]').forEach((btn) => {
      btn.onclick = () => {
        activeTab = btn.dataset.entryTab;
        body.innerHTML = buildContent();
        mountBody(body);
      };
    });

    const form = body.querySelector('#entry-form');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      try {
        const amountPoisha = toPoisha(fd.get('amount'));
        if (activeTab === 'loan') {
          await db.createLoan({
            type: fd.get('loanType'),
            person_name: fd.get('personName'),
            phone: fd.get('phone'),
            principal_amount: amountPoisha,
            account_id: fd.get('accountId'),
            date: fd.get('date'),
            due_date: fd.get('dueDate') || null,
            description: fd.get('description')
          });
          showToast(t('loanSaved'), 'success');
        } else {
          await db.addTransaction({
            type: activeTab,
            amount: amountPoisha,
            account_id: fd.get('accountId'),
            to_account_id: activeTab === 'transfer' ? fd.get('toAccountId') : null,
            category_id: activeTab === 'transfer' ? null : fd.get('categoryId'),
            date: fd.get('date'),
            time: fd.get('time') || nowTimeHHMM(),
            description: fd.get('description'),
            note: fd.get('note')
          });
          showToast(t('txSaved'), 'success');
        }
        closeModal();
        await render();
      } catch (err) {
        const msg = err.message === 'SAME_ACCOUNT' ? t('errSameAccount') : err.message;
        showToast(msg, 'error');
      }
    };
  };

  openModal({
    title: t('addTransaction'),
    contentHtml: buildContent(),
    onMount: mountBody
  });
}

/**
 * Edit an existing income, expense, or transfer transaction.
 */
export async function openEditTransactionModal(ctx, txId) {
  const { db, state, t, render } = ctx;
  const lang = state.settings.language;
  const tx = await db.getTransactionById(txId);
  if (!tx) return;
  if (tx.loan_id) {
    showToast(t('cannotEditLoanTx'), 'error');
    return;
  }

  const accounts = await db.getAccounts({ includeArchived: true });
  const cats = tx.type === 'transfer' ? [] : await db.getCategories(tx.type);

  const accOptions = (selectedId) => accounts.map((a) =>
    `<option value="${escHtml(a.id)}" ${a.id === selectedId ? 'selected' : ''}>${escHtml(a.name)}</option>`
  ).join('');

  const catOptions = cats.map((c) =>
    `<option value="${escHtml(c.id)}" ${c.id === tx.category_id ? 'selected' : ''}>${escHtml(getCategoryLabel(c, lang))}</option>`
  ).join('');

  openModal({
    title: t('editTransaction'),
    contentHtml: `
      <form id="edit-tx-form" class="form-stack">
        <div class="field">
          <label>${escHtml(t('amount'))} *</label>
          <input class="input input-amount num" type="text" inputmode="decimal" name="amount" required value="${escHtml(poishaToInputString(tx.amount))}" />
        </div>
        ${tx.type === 'transfer' ? `
          <div class="field">
            <label>${escHtml(t('fromAccount'))} *</label>
            <select class="select" name="accountId" required>${accOptions(tx.account_id)}</select>
          </div>
          <div class="field">
            <label>${escHtml(t('toAccount'))} *</label>
            <select class="select" name="toAccountId" required>${accOptions(tx.to_account_id)}</select>
          </div>
        ` : `
          <div class="field">
            <label>${escHtml(t('category'))}</label>
            <select class="select" name="categoryId">${catOptions}</select>
          </div>
          <div class="field">
            <label>${escHtml(t('account'))} *</label>
            <select class="select" name="accountId" required>${accOptions(tx.account_id)}</select>
          </div>
        `}
        <div class="grid-2">
          <div class="field">
            <label>${escHtml(t('date'))} *</label>
            <input class="input" type="date" name="date" value="${escHtml(tx.date)}" required />
          </div>
          <div class="field">
            <label>${escHtml(t('time'))}</label>
            <input class="input" type="time" name="time" value="${escHtml(tx.time)}" />
          </div>
        </div>
        <div class="field">
          <label>${escHtml(t('description'))}</label>
          <input class="input" type="text" name="description" value="${escHtml(tx.description)}" />
        </div>
        <div class="field">
          <label>${escHtml(t('note'))}</label>
          <textarea class="textarea" name="note">${escHtml(tx.note)}</textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-block">${escHtml(t('update'))}</button>
      </form>
    `,
    onMount: (body) => {
      body.querySelector('#edit-tx-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const amountPoisha = toPoisha(fd.get('amount'));
          await db.updateTransaction(tx.id, {
            amount: amountPoisha,
            account_id: fd.get('accountId'),
            to_account_id: tx.type === 'transfer' ? fd.get('toAccountId') : null,
            category_id: tx.type === 'transfer' ? null : fd.get('categoryId'),
            date: fd.get('date'),
            time: fd.get('time'),
            description: fd.get('description'),
            note: fd.get('note')
          });
          showToast(t('txUpdated'), 'success');
          closeModal();
          await render();
        } catch (err) {
          showToast(err.message === 'SAME_ACCOUNT' ? t('errSameAccount') : err.message, 'error');
        }
      };
    }
  });
}

/**
 * Add or Edit Account modal.
 */
export function openAccountModal(ctx, existing = null) {
  const { db, t, render } = ctx;
  let selectedColor = existing?.color || COLOR_PALETTE[0];

  openModal({
    title: existing ? t('editAccount') : t('addAccount'),
    contentHtml: `
      <form id="acc-form" class="form-stack">
        <div class="field">
          <label>${escHtml(t('accountName'))} *</label>
          <input class="input" type="text" name="name" required value="${escHtml(existing?.name || '')}" placeholder="e.g. Dutch-Bangla Bank" />
        </div>
        <div class="field">
          <label>${escHtml(t('accountType'))}</label>
          <select class="select" name="type">
            <option value="cash" ${existing?.type === 'cash' ? 'selected' : ''}>${escHtml(t('typeCash'))}</option>
            <option value="bank" ${existing?.type === 'bank' ? 'selected' : ''}>${escHtml(t('typeBank'))}</option>
            <option value="mobile_wallet" ${existing?.type === 'mobile_wallet' ? 'selected' : ''}>${escHtml(t('typeMobileWallet'))}</option>
            <option value="other" ${existing?.type === 'other' ? 'selected' : ''}>${escHtml(t('typeOther'))}</option>
          </select>
        </div>
        <div class="field">
          <label>${escHtml(t('openingBalance'))}</label>
          <input class="input num" type="text" inputmode="decimal" name="openingBalance" value="${escHtml(existing ? poishaToInputString(existing.opening_balance) : '0')}" />
        </div>
        <div class="field">
          <label>Color</label>
          <div class="color-row">
            ${COLOR_PALETTE.map((c) => `
              <button type="button" class="color-swatch ${c === selectedColor ? 'selected' : ''}" data-color="${c}" style="background:${c};"></button>
            `).join('')}
          </div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">${escHtml(existing ? t('update') : t('save'))}</button>
      </form>
    `,
    onMount: (body) => {
      body.querySelectorAll('[data-color]').forEach((sw) => {
        sw.onclick = () => {
          selectedColor = sw.dataset.color;
          body.querySelectorAll('[data-color]').forEach((el) => el.classList.remove('selected'));
          sw.classList.add('selected');
        };
      });

      body.querySelector('#acc-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const openingPoisha = toPoisha(fd.get('openingBalance') || '0', { allowZero: true, allowNegative: true });
          const type = fd.get('type');
          const icon = type === 'cash' ? 'banknote' : type === 'bank' ? 'landmark' : type === 'mobile_wallet' ? 'smartphone' : 'wallet';
          if (existing) {
            await db.updateAccount(existing.id, {
              name: fd.get('name'),
              type,
              icon,
              color: selectedColor,
              opening_balance: openingPoisha
            });
          } else {
            await db.createAccount({
              name: fd.get('name'),
              type,
              icon,
              color: selectedColor,
              opening_balance: openingPoisha
            });
          }
          showToast(t('accountSaved'), 'success');
          closeModal();
          await render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    }
  });
}

/**
 * Add or Edit Category modal.
 */
export function openCategoryModal(ctx, { type, existing = null }) {
  const { db, t, render } = ctx;
  let selectedColor = existing?.color || (type === 'income' ? '#10B981' : '#EF4444');

  openModal({
    title: existing ? t('editCategory') : t('addCategory'),
    contentHtml: `
      <form id="cat-form" class="form-stack">
        <div class="field">
          <label>${escHtml(t('categoryName'))} (English / বাংলা) *</label>
          <input class="input" type="text" name="name" required value="${escHtml(existing?.name || '')}" />
        </div>
        <div class="field">
          <label>${escHtml(t('categoryName'))} (বাংলা - Optional)</label>
          <input class="input" type="text" name="nameBn" value="${escHtml(existing?.name_bn || '')}" />
        </div>
        <div class="field">
          <label>Color</label>
          <div class="color-row">
            ${COLOR_PALETTE.map((c) => `
              <button type="button" class="color-swatch ${c === selectedColor ? 'selected' : ''}" data-color="${c}" style="background:${c};"></button>
            `).join('')}
          </div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">${escHtml(existing ? t('update') : t('save'))}</button>
      </form>
    `,
    onMount: (body) => {
      body.querySelectorAll('[data-color]').forEach((sw) => {
        sw.onclick = () => {
          selectedColor = sw.dataset.color;
          body.querySelectorAll('[data-color]').forEach((el) => el.classList.remove('selected'));
          sw.classList.add('selected');
        };
      });

      body.querySelector('#cat-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          if (existing) {
            await db.updateCategory(existing.id, {
              name: fd.get('name'),
              name_bn: fd.get('nameBn'),
              color: selectedColor
            });
          } else {
            await db.createCategory({
              name: fd.get('name'),
              name_bn: fd.get('nameBn'),
              type,
              color: selectedColor
            });
          }
          showToast(t('categorySaved'), 'success');
          closeModal();
          await render();
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    }
  });
}

/**
 * Record partial or full loan repayment modal (with optional interest).
 */
export async function openRepaymentModal(ctx, loan) {
  const { db, state, t, render } = ctx;
  const lang = state.settings.language;
  const accounts = await db.getAccounts({ includeArchived: false });
  const accOptions = accounts.map((a) =>
    `<option value="${escHtml(a.id)}" ${a.id === loan.account_id ? 'selected' : ''}>${escHtml(a.name)} (${escHtml(formatBDT(a.current_balance, { lang }))})</option>`
  ).join('');

  const interestHint = loan.type === 'lent' ? t('interestHintLent') : t('interestHintBorrowed');

  openModal({
    title: `${t('recordRepayment')} - ${loan.person_name}`,
    contentHtml: `
      <form id="repay-form" class="form-stack">
        <div class="stat-card">
          <span class="stat-label">${escHtml(t('outstanding'))}</span>
          <span class="stat-value num">${escHtml(formatBDT(loan.outstanding, { lang }))}</span>
        </div>
        <div class="field">
          <label>${escHtml(t('repaymentPrincipal'))}</label>
          <input class="input input-amount num" type="text" inputmode="decimal" name="principal" value="${escHtml(poishaToInputString(loan.outstanding))}" />
        </div>
        <div class="field">
          <label>${escHtml(t('repaymentInterest'))}</label>
          <input class="input num" type="text" inputmode="decimal" name="interest" value="0" />
          <small class="text-muted">${escHtml(interestHint)}</small>
        </div>
        <div class="field">
          <label>${escHtml(t('account'))} *</label>
          <select class="select" name="accountId" required>${accOptions}</select>
        </div>
        <div class="field">
          <label>${escHtml(t('date'))} *</label>
          <input class="input" type="date" name="date" value="${todayISO()}" required />
        </div>
        <div class="field">
          <label>${escHtml(t('note'))}</label>
          <input class="input" type="text" name="note" placeholder="${escHtml(t('notePlaceholder'))}" />
        </div>
        <button type="submit" class="btn btn-primary btn-block">${escHtml(t('save'))}</button>
      </form>
    `,
    onMount: (body) => {
      body.querySelector('#repay-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const principalPoisha = toPoisha(fd.get('principal') || '0', { allowZero: true });
          const interestPoisha = toPoisha(fd.get('interest') || '0', { allowZero: true });
          await db.recordLoanRepayment({
            loan_id: loan.id,
            account_id: fd.get('accountId'),
            principal_amount: principalPoisha,
            interest_amount: interestPoisha,
            date: fd.get('date'),
            note: fd.get('note')
          });
          showToast(t('repaymentSaved'), 'success');
          closeModal();
          await render();
        } catch (err) {
          const msg = err.message === 'EXCEEDS_OUTSTANDING' ? t('errExceedsOutstanding') : err.message;
          showToast(msg, 'error');
        }
      };
    }
  });
}
