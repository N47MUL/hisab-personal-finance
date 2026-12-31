/**
 * Dashboard View (Phase 3):
 * Displays Available Balance, Total Assets, Net Worth, Receivable, Payable,
 * Today's Income/Expense, This Month's Income/Expense, Date filter,
 * Quick Actions, Account Balance Overview, Income vs Expense Chart,
 * Monthly Financial Summary, and Recent Transactions.
 */

import Chart from 'chart.js/auto';
import { iconSvg } from '../icons.js';
import { escHtml, renderTransactionItem } from '../components.js';
import { formatBDT } from '../../utils/money.js';
import { getMonthName, pad2 } from '../../utils/date.js';

let dashboardChart = null;

export async function renderDashboardView(container, ctx) {
  const { db, state, t, navigate, openAddModal } = ctx;
  const lang = state.settings.language;
  const dateFormat = state.settings.date_format;
  const refDate = state.dashboardDate;

  const summary = await db.getDashboardSummary(refDate);
  const [year, month] = refDate.split('-').map(Number);
  const monthly = await db.getMonthlyReport(year, month);
  const recentTx = await db.getTransactions({ limit: 8 });

  const savingsRate = summary.monthIncome > 0
    ? Math.round(((summary.monthIncome - summary.monthExpense) / summary.monthIncome) * 100)
    : 0;

  container.innerHTML = `
    <!-- Hero Balance Card -->
    <section class="hero-card">
      <div class="hero-top">
        <div>
          <span class="hero-label">${escHtml(t('availableBalance'))}</span>
          <div class="hero-balance num">${escHtml(formatBDT(summary.availableBalance, { lang }))}</div>
        </div>
        <input type="date" id="dash-date-filter" class="hero-date-picker" value="${escHtml(refDate)}" aria-label="${escHtml(t('filterDate'))}" />
      </div>
      <div class="hero-metrics">
        <div>
          <span class="hero-metric-label">${escHtml(t('totalAssets'))}</span>
          <span class="hero-metric-val num">${escHtml(formatBDT(summary.totalAssets, { lang }))}</span>
        </div>
        <div>
          <span class="hero-metric-label">${escHtml(t('netWorth'))}</span>
          <span class="hero-metric-val num">${escHtml(formatBDT(summary.netWorth, { lang }))}</span>
        </div>
        <div>
          <span class="hero-metric-label">${escHtml(t('netCashFlow'))}</span>
          <span class="hero-metric-val num">${escHtml(formatBDT(summary.monthNet, { lang, showSign: true }))}</span>
        </div>
      </div>
    </section>

    <!-- Quick Actions -->
    <section class="quick-actions">
      <button type="button" class="quick-btn" id="qa-income">
        <span class="quick-icon income">${iconSvg('trending-up', 19)}</span>
        <span>${escHtml(t('quickIncome'))}</span>
      </button>
      <button type="button" class="quick-btn" id="qa-expense">
        <span class="quick-icon expense">${iconSvg('trending-down', 19)}</span>
        <span>${escHtml(t('quickExpense'))}</span>
      </button>
      <button type="button" class="quick-btn" id="qa-transfer">
        <span class="quick-icon transfer">${iconSvg('transactions', 19)}</span>
        <span>${escHtml(t('quickTransfer'))}</span>
      </button>
      <button type="button" class="quick-btn" id="qa-loan">
        <span class="quick-icon loan">${iconSvg('hand-coins', 19)}</span>
        <span>${escHtml(t('quickLoan'))}</span>
      </button>
    </section>

    <!-- Receivables & Payables -->
    <section class="grid-2">
      <button type="button" class="stat-card" id="card-receivable" style="text-align:left;">
        <span class="stat-label">${iconSvg('hand-coins', 14)} ${escHtml(t('receivable'))}</span>
        <span class="stat-value num text-receivable">${escHtml(formatBDT(summary.receivables, { lang }))}</span>
      </button>
      <button type="button" class="stat-card" id="card-payable" style="text-align:left;">
        <span class="stat-label">${iconSvg('hand-coins', 14)} ${escHtml(t('payable'))}</span>
        <span class="stat-value num text-payable">${escHtml(formatBDT(summary.payables, { lang }))}</span>
      </button>
    </section>

    <!-- Today & This Month Stats -->
    <section class="grid-2">
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('todayIncome'))}</span>
        <span class="stat-value num text-income">${escHtml(formatBDT(summary.todayIncome, { lang }))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('todayExpense'))}</span>
        <span class="stat-value num text-expense">${escHtml(formatBDT(summary.todayExpense, { lang }))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('monthIncome'))}</span>
        <span class="stat-value num text-income">${escHtml(formatBDT(summary.monthIncome, { lang }))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('monthExpense'))}</span>
        <span class="stat-value num text-expense">${escHtml(formatBDT(summary.monthExpense, { lang }))}</span>
      </div>
    </section>

    <!-- Account Balance Overview -->
    <section class="card">
      <div class="card-header">
        <h3 class="card-title">${escHtml(t('accountOverview'))}</h3>
        <button type="button" class="link-btn" id="dash-view-accounts">${escHtml(t('viewAll'))} ${iconSvg('chevron-right', 15)}</button>
      </div>
      <div class="account-strip">
        ${summary.activeAccounts.map((acc) => `
          <button type="button" class="account-chip" data-acc-filter="${escHtml(acc.id)}">
            <div class="account-chip-top">
              <span class="dot-badge" style="background:${escHtml(acc.color)};"></span>
              <span class="account-chip-name">${escHtml(acc.name)}</span>
            </div>
            <div class="account-chip-bal num ${acc.current_balance < 0 ? 'text-expense' : ''}">
              ${escHtml(formatBDT(acc.current_balance, { lang }))}
            </div>
          </button>
        `).join('')}
      </div>
    </section>

    <!-- Income vs Expense Chart + Monthly Summary -->
    <section class="card">
      <div class="card-header">
        <h3 class="card-title">${escHtml(t('incomeVsExpense'))} (${escHtml(getMonthName(month, lang, true))} ${year})</h3>
        <button type="button" class="link-btn" id="dash-view-reports">${escHtml(t('reports'))} ${iconSvg('chevron-right', 15)}</button>
      </div>
      <div class="chart-wrap-sm">
        <canvas id="dash-ie-chart"></canvas>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding-top:10px;border-top:1px solid var(--border);font-size:13px;">
        <span class="text-muted">${escHtml(t('monthlySummary'))} (${escHtml(t('savingsRate'))}: <strong>${savingsRate}%</strong>)</span>
        <strong class="num ${summary.monthNet >= 0 ? 'text-income' : 'text-expense'}">
          ${escHtml(formatBDT(summary.monthNet, { lang, showSign: true }))}
        </strong>
      </div>
    </section>

    <!-- Recent Transactions -->
    <section class="card">
      <div class="card-header">
        <h3 class="card-title">${escHtml(t('recentTransactions'))}</h3>
        <button type="button" class="link-btn" id="dash-view-tx">${escHtml(t('viewAll'))} ${iconSvg('chevron-right', 15)}</button>
      </div>
      ${recentTx.length === 0
        ? `<div class="empty-state">${escHtml(t('noTransactionsYet'))}</div>`
        : `<div class="list">${recentTx.map((tx) => renderTransactionItem(tx, { lang, dateFormat, t })).join('')}</div>`
      }
    </section>
  `;

  // Event bindings
  container.querySelector('#dash-date-filter').onchange = (e) => {
    if (e.target.value) {
      state.dashboardDate = e.target.value;
      ctx.render();
    }
  };

  container.querySelector('#qa-income').onclick = () => openAddModal('income');
  container.querySelector('#qa-expense').onclick = () => openAddModal('expense');
  container.querySelector('#qa-transfer').onclick = () => openAddModal('transfer');
  container.querySelector('#qa-loan').onclick = () => openAddModal('loan');

  container.querySelector('#card-receivable').onclick = () => navigate('loans', { loanTab: 'lent' });
  container.querySelector('#card-payable').onclick = () => navigate('loans', { loanTab: 'borrowed' });
  container.querySelector('#dash-view-accounts').onclick = () => navigate('accounts');
  container.querySelector('#dash-view-reports').onclick = () => navigate('reports');
  container.querySelector('#dash-view-tx').onclick = () => navigate('transactions');

  container.querySelectorAll('[data-acc-filter]').forEach((btn) => {
    btn.onclick = () => {
      state.txFilters.accountId = btn.dataset.accFilter;
      navigate('transactions');
    };
  });

  // Render Chart.js Income vs Expense bar chart (grouped into 4-5 weekly buckets for clean mobile readability)
  const canvas = container.querySelector('#dash-ie-chart');
  if (dashboardChart) {
    dashboardChart.destroy();
    dashboardChart = null;
  }

  const buckets = [
    { label: '1-7', inc: 0, exp: 0 },
    { label: '8-14', inc: 0, exp: 0 },
    { label: '15-21', inc: 0, exp: 0 },
    { label: `22-${pad2(monthly.dailySeries.length)}`, inc: 0, exp: 0 }
  ];
  for (const d of monthly.dailySeries) {
    const idx = d.day <= 7 ? 0 : d.day <= 14 ? 1 : d.day <= 21 ? 2 : 3;
    buckets[idx].inc += d.income;
    buckets[idx].exp += d.expense;
  }

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  dashboardChart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: buckets.map((b) => b.label),
      datasets: [
        {
          label: t('income'),
          data: buckets.map((b) => b.inc / 100),
          backgroundColor: '#10B981',
          borderRadius: 6,
          maxBarThickness: 26
        },
        {
          label: t('expense'),
          data: buckets.map((b) => b.exp / 100),
          backgroundColor: '#EF4444',
          borderRadius: 6,
          maxBarThickness: 26
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: tickColor, boxWidth: 12, font: { size: 12 } }
        },
        tooltip: {
          callbacks: {
            label: (c) => `${c.dataset.label}: ${formatBDT(Math.round(c.raw * 100), { lang })}`
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: tickColor } },
        y: {
          beginAtZero: true,
          grid: { color: gridColor },
          ticks: {
            color: tickColor,
            callback: (val) => `৳${val}`
          }
        }
      }
    }
  });
}
