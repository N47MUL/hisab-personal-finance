/**
 * Reports, Analytics & Calendar View (Phase 6):
 * - Daily, Weekly, Monthly (with prev-month comparison & category breakdown),
 *   Yearly (12-month chart), Custom Date Range, and interactive Calendar View.
 */

import Chart from 'chart.js/auto';
import { iconSvg } from '../icons.js';
import { escHtml, renderTransactionItem } from '../components.js';
import { formatBDT, toBengaliDigits } from '../../utils/money.js';
import {
  formatDisplayDate,
  getMonthName,
  getDayShortNames,
  monthRange,
  todayISO,
  pad2
} from '../../utils/date.js';

let reportMainChart = null;
let reportCatChart = null;

function destroyCharts() {
  if (reportMainChart) {
    reportMainChart.destroy();
    reportMainChart = null;
  }
  if (reportCatChart) {
    reportCatChart.destroy();
    reportCatChart = null;
  }
}

function renderSummaryCards(income, expense, net, lang, t) {
  return `
    <section class="grid-3">
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('totalIncome'))}</span>
        <span class="stat-value num text-income" style="font-size:15px;">${escHtml(formatBDT(income, { lang }))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('totalExpense'))}</span>
        <span class="stat-value num text-expense" style="font-size:15px;">${escHtml(formatBDT(expense, { lang }))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">${escHtml(t('netCashFlow'))}</span>
        <span class="stat-value num ${net >= 0 ? 'text-income' : 'text-expense'}" style="font-size:15px;">${escHtml(formatBDT(net, { lang, showSign: true }))}</span>
      </div>
    </section>
  `;
}

function renderCategoryList(categories, totalExpense, lang, t) {
  if (!categories.length) {
    return `<div class="empty-state">${escHtml(t('noDataForPeriod'))}</div>`;
  }
  return `
    <div class="list" style="margin-top:12px;">
      ${categories.map((c) => {
        const pct = totalExpense > 0 ? Math.round((c.total / totalExpense) * 100) : 0;
        const label = lang === 'bn' && c.name_bn ? c.name_bn : c.name;
        return `
          <div class="list-item" style="flex-direction:column;align-items:stretch;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:14px;">
                <span class="dot-badge" style="background:${escHtml(c.color)};"></span>
                ${escHtml(label)}
              </span>
              <span class="num" style="font-weight:700;font-size:14px;">
                ${escHtml(formatBDT(c.total, { lang }))} <small class="text-muted">(${pct}%)</small>
              </span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%;background:${escHtml(c.color)};"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

export async function renderReportsView(container, ctx) {
  destroyCharts();
  const { db, state, t, render } = ctx;
  const lang = state.settings.language;
  const dateFormat = state.settings.date_format;
  const firstDay = Number(state.settings.first_day_of_week ?? 6);
  const tab = state.reportTab || 'monthly';
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  const tabsHtml = `
    <div class="tabs">
      <button type="button" class="tab-btn ${tab === 'daily' ? 'active' : ''}" data-rep-tab="daily">${escHtml(t('daily'))}</button>
      <button type="button" class="tab-btn ${tab === 'weekly' ? 'active' : ''}" data-rep-tab="weekly">${escHtml(t('weekly'))}</button>
      <button type="button" class="tab-btn ${tab === 'monthly' ? 'active' : ''}" data-rep-tab="monthly">${escHtml(t('monthly'))}</button>
      <button type="button" class="tab-btn ${tab === 'yearly' ? 'active' : ''}" data-rep-tab="yearly">${escHtml(t('yearly'))}</button>
      <button type="button" class="tab-btn ${tab === 'custom' ? 'active' : ''}" data-rep-tab="custom">${escHtml(t('customRange'))}</button>
      <button type="button" class="tab-btn ${tab === 'calendar' ? 'active' : ''}" data-rep-tab="calendar">${escHtml(t('calendar'))}</button>
    </div>
  `;

  if (tab === 'daily') {
    const rep = await db.getDailyReport(state.reportDate);
    container.innerHTML = `
      ${tabsHtml}
      <section class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <strong>${escHtml(formatDisplayDate(state.reportDate, dateFormat, lang))}</strong>
        <input type="date" id="rep-date-input" class="input" style="width:auto;" value="${escHtml(state.reportDate)}" />
      </section>
      ${renderSummaryCards(rep.income, rep.expense, rep.net, lang, t)}
      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('transactionsForDate'))} ${escHtml(formatDisplayDate(state.reportDate, dateFormat, lang))}</h3></div>
        ${rep.transactions.length === 0
          ? `<div class="empty-state">${escHtml(t('noDataForPeriod'))}</div>`
          : `<div class="list">${rep.transactions.map((tx) => renderTransactionItem(tx, { lang, dateFormat, t })).join('')}</div>`
        }
      </section>
    `;
    container.querySelector('#rep-date-input').onchange = (e) => {
      if (e.target.value) { state.reportDate = e.target.value; render(); }
    };
  } else if (tab === 'weekly') {
    const rep = await db.getWeeklyReport(state.reportDate, firstDay);
    container.innerHTML = `
      ${tabsHtml}
      <section class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <span style="font-size:13px;font-weight:600;">${escHtml(formatDisplayDate(rep.start, dateFormat, lang))} — ${escHtml(formatDisplayDate(rep.end, dateFormat, lang))}</span>
        <input type="date" id="rep-date-input" class="input" style="width:auto;" value="${escHtml(state.reportDate)}" />
      </section>
      ${renderSummaryCards(rep.income, rep.expense, rep.net, lang, t)}
      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('dayByDay'))}</h3></div>
        <div class="chart-wrap"><canvas id="rep-main-chart"></canvas></div>
        <div class="list" style="margin-top:12px;">
          ${rep.breakdown.map((d) => `
            <div class="list-item">
              <div class="item-body">
                <div class="item-title">${escHtml(formatDisplayDate(d.date, dateFormat, lang))}</div>
                <div class="item-meta">
                  <span class="text-income">+${escHtml(formatBDT(d.income, { lang }))}</span>
                  <span>•</span>
                  <span class="text-expense">-${escHtml(formatBDT(d.expense, { lang }))}</span>
                </div>
              </div>
              <div class="item-right num ${d.net >= 0 ? 'text-income' : 'text-expense'}" style="font-weight:700;">
                ${escHtml(formatBDT(d.net, { lang, showSign: true }))}
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    `;
    container.querySelector('#rep-date-input').onchange = (e) => {
      if (e.target.value) { state.reportDate = e.target.value; render(); }
    };
    reportMainChart = new Chart(container.querySelector('#rep-main-chart'), {
      type: 'bar',
      data: {
        labels: rep.breakdown.map((d) => d.date.slice(5)),
        datasets: [
          { label: t('income'), data: rep.breakdown.map((d) => d.income / 100), backgroundColor: '#10B981', borderRadius: 5 },
          { label: t('expense'), data: rep.breakdown.map((d) => d.expense / 100), backgroundColor: '#EF4444', borderRadius: 5 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { color: tickColor } } },
        scales: {
          x: { grid: { display: false }, ticks: { color: tickColor } },
          y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: tickColor, callback: (v) => `৳${v}` } }
        }
      }
    });
  } else if (tab === 'monthly') {
    const [year, month] = state.reportMonth.split('-').map(Number);
    const rep = await db.getMonthlyReport(year, month);
    const incDiff = rep.income - rep.prevMonth.income;
    const expDiff = rep.expense - rep.prevMonth.expense;

    container.innerHTML = `
      ${tabsHtml}
      <section class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <strong>${escHtml(getMonthName(month, lang, false))} ${year}</strong>
        <input type="month" id="rep-month-input" class="input" style="width:auto;" value="${escHtml(state.reportMonth)}" />
      </section>
      ${renderSummaryCards(rep.income, rep.expense, rep.net, lang, t)}

      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('vsPrevMonth'))} (${escHtml(getMonthName(rep.prevMonth.month, lang, true))})</h3></div>
        <div class="grid-2">
          <div class="stat-card">
            <span class="stat-label">${escHtml(t('income'))}</span>
            <span class="stat-value num ${incDiff >= 0 ? 'text-income' : 'text-expense'}" style="font-size:15px;">
              ${escHtml(formatBDT(incDiff, { lang, showSign: true }))}
            </span>
          </div>
          <div class="stat-card">
            <span class="stat-label">${escHtml(t('expense'))}</span>
            <span class="stat-value num ${expDiff <= 0 ? 'text-income' : 'text-expense'}" style="font-size:15px;">
              ${escHtml(formatBDT(expDiff, { lang, showSign: true }))}
            </span>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('incomeVsExpense'))}</h3></div>
        <div class="chart-wrap"><canvas id="rep-main-chart"></canvas></div>
      </section>

      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('categoryBreakdown'))}</h3></div>
        ${rep.categories.length > 0 ? `<div class="chart-wrap-sm"><canvas id="rep-cat-chart"></canvas></div>` : ''}
        ${renderCategoryList(rep.categories, rep.expense, lang, t)}
      </section>
    `;

    container.querySelector('#rep-month-input').onchange = (e) => {
      if (e.target.value) { state.reportMonth = e.target.value; render(); }
    };

    reportMainChart = new Chart(container.querySelector('#rep-main-chart'), {
      type: 'bar',
      data: {
        labels: [getMonthName(rep.prevMonth.month, lang, true), getMonthName(month, lang, true)],
        datasets: [
          { label: t('income'), data: [rep.prevMonth.income / 100, rep.income / 100], backgroundColor: '#10B981', borderRadius: 6, maxBarThickness: 38 },
          { label: t('expense'), data: [rep.prevMonth.expense / 100, rep.expense / 100], backgroundColor: '#EF4444', borderRadius: 6, maxBarThickness: 38 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { color: tickColor } } },
        scales: {
          x: { grid: { display: false }, ticks: { color: tickColor } },
          y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: tickColor, callback: (v) => `৳${v}` } }
        }
      }
    });

    if (rep.categories.length > 0) {
      reportCatChart = new Chart(container.querySelector('#rep-cat-chart'), {
        type: 'doughnut',
        data: {
          labels: rep.categories.map((c) => (lang === 'bn' && c.name_bn ? c.name_bn : c.name)),
          datasets: [{
            data: rep.categories.map((c) => c.total / 100),
            backgroundColor: rep.categories.map((c) => c.color),
            borderWidth: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '64%',
          plugins: {
            legend: { position: 'right', labels: { color: tickColor, boxWidth: 10, font: { size: 11 } } }
          }
        }
      });
    }
  } else if (tab === 'yearly') {
    const year = state.reportYear;
    const rep = await db.getYearlyReport(year);

    container.innerHTML = `
      ${tabsHtml}
      <section class="card" style="display:flex;align-items:center;justify-content:space-between;">
        <button type="button" class="icon-btn" id="rep-yr-prev">${iconSvg('chevron-left', 18)}</button>
        <strong style="font-size:17px;" class="num">${lang === 'bn' ? toBengaliDigits(year) : year}</strong>
        <button type="button" class="icon-btn" id="rep-yr-next">${iconSvg('chevron-right', 18)}</button>
      </section>
      ${renderSummaryCards(rep.income, rep.expense, rep.net, lang, t)}
      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('monthByMonth'))}</h3></div>
        <div class="chart-wrap"><canvas id="rep-main-chart"></canvas></div>
      </section>
      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('categoryBreakdown'))}</h3></div>
        ${renderCategoryList(rep.categories, rep.expense, lang, t)}
      </section>
    `;

    container.querySelector('#rep-yr-prev').onclick = () => { state.reportYear -= 1; render(); };
    container.querySelector('#rep-yr-next').onclick = () => { state.reportYear += 1; render(); };

    reportMainChart = new Chart(container.querySelector('#rep-main-chart'), {
      type: 'bar',
      data: {
        labels: rep.months.map((m) => getMonthName(m.month, lang, true)),
        datasets: [
          { label: t('income'), data: rep.months.map((m) => m.income / 100), backgroundColor: '#10B981', borderRadius: 4 },
          { label: t('expense'), data: rep.months.map((m) => m.expense / 100), backgroundColor: '#EF4444', borderRadius: 4 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { color: tickColor } } },
        scales: {
          x: { grid: { display: false }, ticks: { color: tickColor, font: { size: 10 } } },
          y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: tickColor, callback: (v) => `৳${v}` } }
        }
      }
    });
  } else if (tab === 'custom') {
    const rep = await db.getCustomRangeReport(state.customStart, state.customEnd);
    container.innerHTML = `
      ${tabsHtml}
      <section class="card">
        <div class="grid-2">
          <div class="field">
            <label>${escHtml(t('fromDate'))}</label>
            <input type="date" id="rep-c-start" class="input" value="${escHtml(state.customStart)}" />
          </div>
          <div class="field">
            <label>${escHtml(t('toDate'))}</label>
            <input type="date" id="rep-c-end" class="input" value="${escHtml(state.customEnd)}" />
          </div>
        </div>
      </section>
      ${renderSummaryCards(rep.income, rep.expense, rep.net, lang, t)}
      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('categoryBreakdown'))}</h3></div>
        ${renderCategoryList(rep.categories, rep.expense, lang, t)}
      </section>
      <section class="card">
        <div class="card-header"><h3 class="card-title">${escHtml(t('navTransactions'))} (${rep.transactions.length})</h3></div>
        ${rep.transactions.length === 0
          ? `<div class="empty-state">${escHtml(t('noDataForPeriod'))}</div>`
          : `<div class="list">${rep.transactions.map((tx) => renderTransactionItem(tx, { lang, dateFormat, t })).join('')}</div>`
        }
      </section>
    `;
    container.querySelector('#rep-c-start').onchange = (e) => { if (e.target.value) { state.customStart = e.target.value; render(); } };
    container.querySelector('#rep-c-end').onchange = (e) => { if (e.target.value) { state.customEnd = e.target.value; render(); } };
  } else if (tab === 'calendar') {
    const [year, month] = state.calendarMonth.split('-').map(Number);
    const calMap = await db.getCalendarMonthData(year, month);
    const { daysInMonth } = monthRange(year, month);
    const firstWeekday = new Date(year, month - 1, 1).getDay();
    const leadingBlanks = (firstWeekday - firstDay + 7) % 7;
    const dowNames = getDayShortNames(lang, firstDay);
    const today = todayISO();

    const selectedDate = state.calendarSelectedDate;
    const selectedTxs = selectedDate
      ? await db.getTransactions({ startDate: selectedDate, endDate: selectedDate, limit: 200 })
      : [];

    let cellsHtml = '';
    for (let i = 0; i < leadingBlanks; i++) {
      cellsHtml += '<div class="cal-cell empty"></div>';
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${pad2(month)}-${pad2(d)}`;
      const info = calMap[iso];
      const isToday = iso === today;
      const isSel = iso === selectedDate;
      cellsHtml += `
        <button type="button" class="cal-cell ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}" data-cal-date="${iso}">
          <span class="num">${lang === 'bn' ? toBengaliDigits(d) : d}</span>
          ${info ? `
            <div class="cal-dots">
              ${info.income > 0 ? '<span class="cal-dot inc"></span>' : ''}
              ${info.expense > 0 ? '<span class="cal-dot exp"></span>' : ''}
            </div>
            <span class="cal-net num ${info.net >= 0 ? 'text-income' : 'text-expense'}">
              ${escHtml(formatBDT(info.net, { lang, compact: true }))}
            </span>
          ` : '<span style="height:14px;"></span>'}
        </button>
      `;
    }

    container.innerHTML = `
      ${tabsHtml}
      <section class="card">
        <div class="calendar-header">
          <button type="button" class="icon-btn" id="cal-prev">${iconSvg('chevron-left', 18)}</button>
          <strong>${escHtml(getMonthName(month, lang, false))} ${lang === 'bn' ? toBengaliDigits(year) : year}</strong>
          <button type="button" class="icon-btn" id="cal-next">${iconSvg('chevron-right', 18)}</button>
        </div>
        <div class="calendar-grid">
          ${dowNames.map((n) => `<div class="cal-dow">${escHtml(n)}</div>`).join('')}
          ${cellsHtml}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">
            ${selectedDate
              ? `${escHtml(t('transactionsForDate'))} ${escHtml(formatDisplayDate(selectedDate, dateFormat, lang))}`
              : escHtml(t('selectDatePrompt'))
            }
          </h3>
        </div>
        ${selectedTxs.length === 0
          ? `<div class="empty-state">${escHtml(t('noDataForPeriod'))}</div>`
          : `<div class="list">${selectedTxs.map((tx) => renderTransactionItem(tx, { lang, dateFormat, t })).join('')}</div>`
        }
      </section>
    `;

    container.querySelector('#cal-prev').onclick = () => {
      const m = month === 1 ? 12 : month - 1;
      const y = month === 1 ? year - 1 : year;
      state.calendarMonth = `${y}-${pad2(m)}`;
      render();
    };
    container.querySelector('#cal-next').onclick = () => {
      const m = month === 12 ? 1 : month + 1;
      const y = month === 12 ? year + 1 : year;
      state.calendarMonth = `${y}-${pad2(m)}`;
      render();
    };
    container.querySelectorAll('[data-cal-date]').forEach((btn) => {
      btn.onclick = () => {
        state.calendarSelectedDate = btn.dataset.calDate;
        render();
      };
    });
  }

  // Bind report sub-tabs
  container.querySelectorAll('[data-rep-tab]').forEach((btn) => {
    btn.onclick = () => {
      state.reportTab = btn.dataset.repTab;
      render();
    };
  });
}
