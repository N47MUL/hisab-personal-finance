/**
 * Categories Management View:
 * Create, edit, and delete custom income and expense categories.
 */

import { iconSvg } from '../icons.js';
import { escHtml, confirmDialog, showToast, getCategoryLabel } from '../components.js';
import { openCategoryModal } from './formsModal.js';

export async function renderCategoriesView(container, ctx) {
  const { db, state, t, render } = ctx;
  const lang = state.settings.language;
  const activeType = state.categoryTab || 'expense';
  const cats = await db.getCategories(activeType);

  container.innerHTML = `
    <section class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
        <div class="tabs" style="flex:1;">
          <button type="button" class="tab-btn ${activeType === 'expense' ? 'active' : ''}" data-cat-tab="expense">${escHtml(t('expenseCategories'))}</button>
          <button type="button" class="tab-btn ${activeType === 'income' ? 'active' : ''}" data-cat-tab="income">${escHtml(t('incomeCategories'))}</button>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="cat-add-btn">${iconSvg('plus', 15)} ${escHtml(t('addCategory'))}</button>
      </div>

      <div class="list">
        ${cats.map((c) => `
          <div class="list-item">
            <div class="item-icon" style="background:${escHtml(c.color)}22;color:${escHtml(c.color)};">
              ${iconSvg(c.icon || 'tag', 18)}
            </div>
            <div class="item-body">
              <div class="item-title">${escHtml(getCategoryLabel(c, lang))}</div>
              ${c.name_bn && lang === 'en' ? `<div class="item-meta">${escHtml(c.name_bn)}</div>` : ''}
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="icon-btn" style="width:32px;height:32px;" data-cat-edit="${escHtml(c.id)}" aria-label="${escHtml(t('edit'))}">${iconSvg('edit', 15)}</button>
              <button type="button" class="icon-btn danger" style="width:32px;height:32px;" data-cat-delete="${escHtml(c.id)}" aria-label="${escHtml(t('delete'))}">${iconSvg('trash', 15)}</button>
            </div>
          </div>
        `).join('')}
      </div>
    </section>
  `;

  container.querySelectorAll('[data-cat-tab]').forEach((btn) => {
    btn.onclick = () => {
      state.categoryTab = btn.dataset.catTab;
      render();
    };
  });

  container.querySelector('#cat-add-btn').onclick = () => openCategoryModal(ctx, { type: activeType });

  container.querySelectorAll('[data-cat-edit]').forEach((btn) => {
    btn.onclick = () => {
      const c = cats.find((x) => x.id === btn.dataset.catEdit);
      if (c) openCategoryModal(ctx, { type: activeType, existing: c });
    };
  });

  container.querySelectorAll('[data-cat-delete]').forEach((btn) => {
    btn.onclick = async () => {
      const ok = await confirmDialog({
        title: t('delete'),
        message: t('deleteCategoryConfirm'),
        confirmLabel: t('delete'),
        cancelLabel: t('cancel'),
        danger: true
      });
      if (!ok) return;
      await db.deleteCategory(btn.dataset.catDelete);
      showToast(t('txDeleted'), 'success');
      await render();
    };
  });
}
