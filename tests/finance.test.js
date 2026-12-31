import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { HisabDatabase } from '../src/db/database.js';
import { toPoisha, formatBDT, poishaToInputString } from '../src/utils/money.js';
import { iconSvg } from '../src/ui/icons.js';
import { compareVersions, pickApkAsset } from '../src/services/updateService.js';

describe('App Update version & APK selector', () => {
  it('compares semantic versions accurately', () => {
    expect(compareVersions('v1.0.2', '1.0.1')).toBe(1);
    expect(compareVersions('1.1.0', '1.0.9')).toBe(1);
    expect(compareVersions('1.0.2', 'v1.0.2')).toBe(0);
    expect(compareVersions('1.0.1', '1.0.2')).toBe(-1);
  });

  it('selects ABI-matched APK and prefers release over debug', () => {
    const assets = [
      { name: 'HISAB-arm64-v8a-debug.apk', browser_download_url: 'https://example/arm64-dbg.apk' },
      { name: 'HISAB-armeabi-v7a-debug.apk', browser_download_url: 'https://example/v7a-dbg.apk' },
      { name: 'HISAB-arm64-v8a-release.apk', browser_download_url: 'https://example/arm64-rel.apk' }
    ];
    expect(pickApkAsset(assets, 'arm64-v8a').name).toBe('HISAB-arm64-v8a-release.apk');
    expect(pickApkAsset(assets, 'armeabi-v7a').name).toBe('HISAB-armeabi-v7a-debug.apk');
  });
});

describe('UI Icon renderer (Lucide)', () => {
  it('renders valid inline SVG strings for all registered icons without throwing', () => {
    const names = ['home', 'transactions', 'plus', 'reports', 'more', 'wallet', 'banknote', 'hand-coins', 'calendar', 'tag', 'sun', 'moon', 'unknown-fallback'];
    for (const name of names) {
      const svg = iconSvg(name, 20);
      expect(svg).toContain('<svg ');
      expect(svg).toContain('</svg>');
      expect(svg.length).toBeGreaterThan(80);
    }
  });
});

describe('Monetary utilities (integer poisha)', () => {
  it('converts Taka strings to integer poisha without floating-point errors', () => {
    expect(toPoisha('0.10')).toBe(10);
    expect(toPoisha('0.20')).toBe(20);
    expect(toPoisha('0.10') + toPoisha('0.20')).toBe(30); // no 0.30000000000000004
    expect(toPoisha('1250.75')).toBe(125075);
    expect(toPoisha('10,000')).toBe(1000000);
    expect(toPoisha('৫০০.৫০')).toBe(50050); // Bengali digits supported
  });

  it('rejects negative, zero (by default), and >2 decimal inputs', () => {
    expect(() => toPoisha('-50')).toThrow();
    expect(() => toPoisha('0')).toThrow();
    expect(() => toPoisha('10.123')).toThrow();
    expect(() => toPoisha('abc')).toThrow();
    expect(toPoisha('0', { allowZero: true })).toBe(0);
    expect(toPoisha('-100', { allowNegative: true })).toBe(-10000);
  });

  it('formats BDT with South Asian grouping and Bengali digits', () => {
    expect(formatBDT(123456700, { lang: 'en' })).toBe('৳12,34,567');
    expect(formatBDT(125050, { lang: 'en' })).toBe('৳1,250.50');
    expect(formatBDT(50000, { lang: 'bn' })).toBe('৳৫০০');
    expect(poishaToInputString(125050)).toBe('1250.50');
    expect(poishaToInputString(125000)).toBe('1250');
  });
});

describe('HISAB SQLite Financial Engine', () => {
  /** @type {HisabDatabase} */
  let db;

  beforeEach(async () => {
    db = await HisabDatabase.open({ forceSqlJs: true, persist: false });
  });

  afterEach(async () => {
    await db.close();
  });

  it('seeds default accounts, categories, and settings cleanly', async () => {
    const accounts = await db.getAccounts();
    expect(accounts.map((a) => a.name)).toEqual(['Cash', 'Bank Account', 'bKash', 'Nagad', 'Rocket']);

    const incCats = await db.getCategories('income');
    const expCats = await db.getCategories('expense');
    expect(incCats.length).toBe(6);
    expect(expCats.length).toBe(11);

    const settings = await db.getSettings();
    expect(settings.currency).toBe('BDT');
    expect(settings.language).toBe('en');
  });

  it('tracks income, expenses, and account transfers without double-counting', async () => {
    // Opening balance: Cash ৳10,000
    await db.updateAccount('acc-cash', { opening_balance: toPoisha('10000') });

    // Income: Salary ৳50,000 into Bank
    await db.addTransaction({
      type: 'income',
      amount: toPoisha('50000'),
      account_id: 'acc-bank',
      category_id: 'cat-inc-salary',
      description: 'Monthly Salary',
      date: '2026-12-05',
      time: '10:00'
    });

    // Expense: Food ৳1,500.50 from Cash
    await db.addTransaction({
      type: 'expense',
      amount: toPoisha('1500.50'),
      account_id: 'acc-cash',
      category_id: 'cat-exp-food',
      description: 'Groceries',
      date: '2026-12-05',
      time: '12:30'
    });

    // Transfer: ৳15,000 from Bank to bKash (must NOT affect income or expense!)
    await db.addTransaction({
      type: 'transfer',
      amount: toPoisha('15000'),
      account_id: 'acc-bank',
      to_account_id: 'acc-bkash',
      description: 'Add money to bKash',
      date: '2026-12-05',
      time: '14:00'
    });

    const cash = await db.getAccountById('acc-cash');
    const bank = await db.getAccountById('acc-bank');
    const bkash = await db.getAccountById('acc-bkash');

    expect(cash.current_balance).toBe(toPoisha('8499.50'));
    expect(bank.current_balance).toBe(toPoisha('35000'));
    expect(bkash.current_balance).toBe(toPoisha('15000'));

    const summary = await db.getDashboardSummary('2026-12-05');
    // Total Available = 8499.50 + 35000 + 15000 = 58499.50
    expect(summary.availableBalance).toBe(toPoisha('58499.50'));
    expect(summary.totalAssets).toBe(toPoisha('58499.50'));
    expect(summary.netWorth).toBe(toPoisha('58499.50'));
    // Transfer is excluded from income/expense
    expect(summary.todayIncome).toBe(toPoisha('50000'));
    expect(summary.todayExpense).toBe(toPoisha('1500.50'));
  });

  it('prevents deleting accounts with transaction history', async () => {
    await db.addTransaction({
      type: 'expense',
      amount: toPoisha('200'),
      account_id: 'acc-cash',
      category_id: 'cat-exp-transport',
      date: '2026-12-10'
    });

    await expect(db.deleteAccount('acc-cash')).rejects.toThrow('ACCOUNT_HAS_HISTORY');

    const fresh = await db.createAccount({ name: 'Temp Wallet', type: 'other', opening_balance: 0 });
    await db.deleteAccount(fresh.id);
    expect(await db.getAccountById(fresh.id)).toBeNull();
  });

  it('enforces strict loan accounting rules (lent, borrowed, partial repayments, interest)', async () => {
    // Start with Cash ৳20,000
    await db.updateAccount('acc-cash', { opening_balance: toPoisha('20000') });

    // 1. Lend ৳5,000 to Rahim from Cash
    const lent = await db.createLoan({
      type: 'lent',
      person_name: 'Rahim',
      principal_amount: toPoisha('5000'),
      account_id: 'acc-cash',
      date: '2026-12-10',
      description: 'Emergency help'
    });

    let sum = await db.getDashboardSummary('2026-12-10');
    expect(sum.availableBalance).toBe(toPoisha('15000')); // Cash reduced
    expect(sum.receivables).toBe(toPoisha('5000'));
    expect(sum.totalAssets).toBe(toPoisha('20000')); // Unchanged!
    expect(sum.netWorth).toBe(toPoisha('20000')); // Unchanged!
    expect(sum.todayExpense).toBe(0); // Lending is NOT an expense!

    // 2. Borrow ৳3,000 from Karim into bKash
    const borrowed = await db.createLoan({
      type: 'borrowed',
      person_name: 'Karim',
      principal_amount: toPoisha('3000'),
      account_id: 'acc-bkash',
      date: '2026-12-10'
    });

    sum = await db.getDashboardSummary('2026-12-10');
    expect(sum.availableBalance).toBe(toPoisha('18000')); // 15k + 3k
    expect(sum.receivables).toBe(toPoisha('5000'));
    expect(sum.payables).toBe(toPoisha('3000'));
    expect(sum.totalAssets).toBe(toPoisha('23000')); // 18k + 5k
    expect(sum.netWorth).toBe(toPoisha('20000')); // 23k - 3k = unchanged!
    expect(sum.todayIncome).toBe(0); // Borrowing is NOT income!

    // 3. Partial repayment from Rahim: ৳2,000 principal + ৳100 interest into Cash
    const afterPartial = await db.recordLoanRepayment({
      loan_id: lent.id,
      account_id: 'acc-cash',
      principal_amount: toPoisha('2000'),
      interest_amount: toPoisha('100'),
      date: '2026-12-12'
    });
    expect(afterPartial.status).toBe('partially_paid');
    expect(afterPartial.outstanding).toBe(toPoisha('3000'));

    sum = await db.getDashboardSummary('2026-12-12');
    // Principal repayment (৳2,000) is NOT income; only interest (৳100) IS income!
    expect(sum.todayIncome).toBe(toPoisha('100'));
    expect(sum.availableBalance).toBe(toPoisha('20100')); // 18,000 + 2,000 + 100
    expect(sum.receivables).toBe(toPoisha('3000'));
    expect(sum.netWorth).toBe(toPoisha('20100')); // Net worth grew by ৳100 interest only!

    // 4. Reject overpayment above outstanding
    await expect(
      db.recordLoanRepayment({
        loan_id: lent.id,
        account_id: 'acc-cash',
        principal_amount: toPoisha('3500'),
        date: '2026-12-15'
      })
    ).rejects.toThrow('EXCEEDS_OUTSTANDING');

    // 5. Full repayment of borrowed loan with ৳50 interest paid
    const afterBorrowedPaid = await db.recordLoanRepayment({
      loan_id: borrowed.id,
      account_id: 'acc-bkash',
      principal_amount: toPoisha('3000'),
      interest_amount: toPoisha('50'),
      date: '2026-12-15'
    });
    expect(afterBorrowedPaid.status).toBe('fully_paid');
    expect(afterBorrowedPaid.outstanding).toBe(0);

    sum = await db.getDashboardSummary('2026-12-15');
    expect(sum.todayExpense).toBe(toPoisha('50')); // Only interest paid is expense!
    expect(sum.payables).toBe(0);
    expect(sum.netWorth).toBe(toPoisha('20050'));
  });

  it('computes daily, weekly, monthly, yearly, custom, and calendar reports accurately', async () => {
    await db.addTransaction({ type: 'income', amount: toPoisha('30000'), account_id: 'acc-bank', category_id: 'cat-inc-salary', date: '2026-11-10' });
    await db.addTransaction({ type: 'expense', amount: toPoisha('10000'), account_id: 'acc-bank', category_id: 'cat-exp-bills', date: '2026-11-12' });
    await db.addTransaction({ type: 'income', amount: toPoisha('40000'), account_id: 'acc-bank', category_id: 'cat-inc-salary', date: '2026-12-05' });
    await db.addTransaction({ type: 'expense', amount: toPoisha('2500'), account_id: 'acc-cash', category_id: 'cat-exp-food', date: '2026-12-05' });
    await db.addTransaction({ type: 'expense', amount: toPoisha('1500'), account_id: 'acc-cash', category_id: 'cat-exp-transport', date: '2026-12-06' });

    const daily = await db.getDailyReport('2026-12-05');
    expect(daily.income).toBe(toPoisha('40000'));
    expect(daily.expense).toBe(toPoisha('2500'));
    expect(daily.net).toBe(toPoisha('37500'));

    const monthly = await db.getMonthlyReport(2026, 12);
    expect(monthly.income).toBe(toPoisha('40000'));
    expect(monthly.expense).toBe(toPoisha('4000'));
    expect(monthly.prevMonth.income).toBe(toPoisha('30000'));
    expect(monthly.prevMonth.expense).toBe(toPoisha('10000'));
    expect(monthly.categories.length).toBe(2);

    const yearly = await db.getYearlyReport(2026);
    expect(yearly.income).toBe(toPoisha('70000'));
    expect(yearly.expense).toBe(toPoisha('14000'));
    expect(yearly.months.length).toBe(12);

    const cal = await db.getCalendarMonthData(2026, 12);
    expect(cal['2026-12-05'].income).toBe(toPoisha('40000'));
    expect(cal['2026-12-05'].expense).toBe(toPoisha('2500'));
    expect(cal['2026-12-06'].expense).toBe(toPoisha('1500'));
  });

  it('validates backups, rejects corrupted files, and restores safely with automatic safety backup', async () => {
    await db.addTransaction({
      type: 'income',
      amount: toPoisha('12000'),
      account_id: 'acc-cash',
      category_id: 'cat-inc-tuition',
      description: 'Tuition Batch A',
      date: '2026-12-01'
    });

    const backup1 = await db.exportFullBackup();
    expect(db.validateBackupPayload(backup1).valid).toBe(true);
    expect(backup1.counts.transactions).toBe(1);

    // Reject corrupted backups
    expect(db.validateBackupPayload({ app: 'OTHER' }).valid).toBe(false);
    expect(db.validateBackupPayload({ app: 'HISAB', formatVersion: 1, data: {} }).valid).toBe(false);

    // Add another transaction after backup1
    await db.addTransaction({
      type: 'expense',
      amount: toPoisha('500'),
      account_id: 'acc-cash',
      category_id: 'cat-exp-food',
      date: '2026-12-02'
    });
    expect((await db.getTransactions()).length).toBe(2);

    // Restore backup1 -> should return safetyBackup with 2 transactions and leave DB with 1 transaction
    const { safetyBackup } = await db.restoreFromBackup(backup1);
    expect(safetyBackup.counts.transactions).toBe(2);
    expect((await db.getTransactions()).length).toBe(1);

    // CSV exports
    const csv = await db.exportTransactionsCsv();
    expect(csv).toContain('Tuition Batch A');
    expect(csv).toContain('12000');
  });
});
