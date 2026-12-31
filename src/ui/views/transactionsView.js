/**
 * Transaction History View:
 * Search, filter by type/account/category/date range, sort newest/oldest,
 * edit and delete with confirmation.
 */

import { escHtml, renderTransactionItem, confirmDialog, showToast, getCategoryLabel } from '../components.js';
import { openEditTransactionModal } from './formsModal.js';

export async function renderTransactionsView(container, ctx) {
  const { db, state, t, render } = ctx;
  const lang = state.settings.language;
  const dateFormat = state.settings.date_format;
  const f = state.txFilters;

  const [accounts, categories, transactions] = await Promise.all([
    db.getAccounts({ includeArchived: true }),
    db.getCategories(),
    db.getTransactions(f)
  ]);

  container.innerHTML = `
    <section class="card filter-bar">
      <input type="search" id="tx-search" class="input" placeholder="${escHtml(t('searchPlaceholder'))}" value="${escHtml(f.search)}" />
      <div class="filter-row">
        <select id="tx-type" class="select">
          <option value="all" ${f.type === 'all' ? 'selected' : ''}>${escHtml(t('allTypes'))}</option>
          <option value="income" ${f.type === 'income' ? 'selected' : ''}>${escHtml(t('income'))}</option>
          <option value="expense" ${f.type === 'expense' ? 'selected' : ''}>${escHtml(t('expense'))}</option>
          <option value="transfer" ${f.type === 'transfer' ? 'selected' : ''}>${escHtml(t('transfer'))}</option>
          <option value="loan" ${f.type === 'loan' ? 'selected' : ''}>${escHtml(t('loan'))}</option>
        </select>
        <select id="tx-account" class="select">
          <option value="all" ${f.accountId === 'all' ? 'selected' : ''}>${escHtml(t('allAccounts'))}</option>
          ${accounts.map((a) => `<option value="${escHtml(a.id)}" ${f.accountId === a.id ? 'selected' : ''}>${escHtml(a.name)}</option>`).join('')}
        </select>
      </div>
      <div class="filter-row">
        <select id="tx-category" class="select">
          <option value="all" ${f.categoryId === 'all' ? 'selected' : ''}>${escHtml(t('allCategories'))}</option>
          ${categories.map((c) => `<option value="${escHtml(c.id)}" ${f.categoryId === c.id ? 'selected' : ''}>${escHtml(getCategoryLabel(c, lang))}</option>`).join('')}
        </select>
        <select id="tx-sort" class="select">
          <option value="newest" ${f.sort === 'newest' ? 'selected' : ''}>${escHtml(t('newestFirst'))}</option>
          <option value="oldest" ${f.sort === 'oldest' ? 'selected' : ''}>${escHtml(t('oldestFirst'))}</option>
        </select>
      </div>
      <div class="filter-row">
        <input type="date" id="tx-start" class="input" value="${escHtml(f.startDate)}" aria-label="${escHtml(t('fromDate'))}" />
        <input type="date" id="tx-end" class="input" value="${escHtml(f.endDate)}" aria-label="${escHtml(t('toDate'))}" />
        <button type="button" id="tx-reset" class="btn btn-secondary" style="flex:0 0 auto;">${escHtml(t('resetFilters'))}</button>
      </div>
    </section>

    <section class="card">
      ${transactions.length === 0
        ? `<div class="empty-state">${escHtml(t('noTransactionsYet'))}</div>`
        : `<div class="list">${transactions.map((tx) => renderTransactionItem(tx, { lang, dateFormat, t, showActions: true })).join('')}</div>`
      }
    </section>
  `;

  let searchTimer = null;
  container.querySelector('#tx-search').oninput = (e) => {
    f.search = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => render(), 220);
  };

  container.querySelector('#tx-type').onchange = (e) => { f.type = e.target.value; render(); };
  container.querySelector('#tx-account').onchange = (e) => { f.accountId = e.target.value; render(); };
  container.querySelector('#tx-category').onchange = (e) => { f.categoryId = e.target.value; render(); };
  container.querySelector('#tx-sort').onchange = (e) => { f.sort = e.target.value; render(); };
  container.querySelector('#tx-start').onchange = (e) => { f.startDate = e.target.value; render(); };
  container.querySelector('#tx-end').onchange = (e) => { f.endDate = e.target.value; render(); };

  container.querySelector('#tx-reset').onclick = () => {
    state.txFilters = {
      search: '',
      type: 'all',
      accountId: 'all',
      categoryId: 'all',
      startDate: '',
      endDate: '',
      sort: 'newest'
    };
    render();
  };

  container.querySelectorAll('[data-edit-tx]').forEach((btn) => {
    btn.onclick = () => openEditTransactionModal(ctx, btn.dataset.editTx);
  });

  container.querySelectorAll('[data-delete-tx]').forEach((btn) => {
    btn.onclick = async () => {
      const ok = await confirmDialog({
        title: t('delete'),
        message: t('deleteTxConfirm'),
        confirmLabel: t('delete'),
        cancelLabel: t('cancel'),
        danger: true
      });
      if (!ok) return;
      try {
        await db.deleteTransaction(btn.dataset.deleteTx);
        showToast(t('txDeleted'), 'success');
        await render();
      } catch (err) {
        showToast(err.message === 'LOAN_MANAGED_TX' ? t('cannotEditLoanTx') : err.message, 'error');
      }
    };
  });
}
