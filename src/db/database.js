/**
 * HISAB (হিসাব) Financial Database & Accounting Engine.
 * All amounts are strictly integer minor units (poisha: 1 BDT = 100 poisha).
 * Multi-step operations execute atomically inside SQLite transactions.
 */

import { createSqliteDriver } from './driver.js';
import {
  SCHEMA_VERSION,
  MIGRATIONS,
  DEFAULT_ACCOUNTS,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS
} from './schema.js';
import { generateId } from '../utils/id.js';
import {
  todayISO,
  nowTimeHHMM,
  toTimestamp,
  monthRange,
  prevMonth,
  weekRange,
  yearRange,
  pad2
} from '../utils/date.js';
import { poishaToInputString } from '../utils/money.js';

function assertPositiveInt(val, label = 'Amount') {
  if (!Number.isInteger(val) || val <= 0) {
    throw new Error(`${label} must be a positive integer (in poisha)`);
  }
}

function assertNonNegativeInt(val, label = 'Amount') {
  if (!Number.isInteger(val) || val < 0) {
    throw new Error(`${label} must be a non-negative integer (in poisha)`);
  }
}

function csvEscape(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export class HisabDatabase {
  constructor(driver) {
    this.driver = driver;
    this._cache = new Map();
  }

  _invalidateCache() {
    this._cache.clear();
  }

  static async open(options = {}) {
    const driver = await createSqliteDriver(options);
    const instance = new HisabDatabase(driver);
    await instance.migrateAndSeed();
    return instance;
  }

  async close() {
    await this.driver.close();
  }

  async migrateAndSeed() {
    // Ensure schema_migrations table exists first
    await this.driver.execute(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );`
    );

    const appliedRows = await this.driver.query('SELECT version FROM schema_migrations;');
    const applied = new Set(appliedRows.map((r) => Number(r.version)));

    for (const mig of MIGRATIONS) {
      if (!applied.has(mig.version)) {
        await this.driver.transaction(async () => {
          for (const stmt of mig.statements) {
            await this.driver.execute(stmt);
          }
          await this.driver.run(
            'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);',
            [mig.version, mig.name, new Date().toISOString()]
          );
        });
      }
    }

    await this._seedDefaultsIfEmpty();
  }

  async _seedDefaultsIfEmpty() {
    const now = new Date().toISOString();

    const accCount = await this.driver.query('SELECT COUNT(*) AS cnt FROM accounts;');
    if (Number(accCount[0]?.cnt || 0) === 0) {
      await this.driver.transaction(async () => {
        for (const a of DEFAULT_ACCOUNTS) {
          await this.driver.run(
            `INSERT INTO accounts (id, name, type, icon, color, opening_balance, is_archived, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?);`,
            [a.id, a.name, a.type, a.icon, a.color, a.opening_balance, now, now]
          );
        }
      });
    }

    const catCount = await this.driver.query('SELECT COUNT(*) AS cnt FROM categories;');
    if (Number(catCount[0]?.cnt || 0) === 0) {
      await this.driver.transaction(async () => {
        for (const c of DEFAULT_CATEGORIES) {
          await this.driver.run(
            `INSERT INTO categories (id, name, name_bn, type, icon, color, is_default, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, ?);`,
            [c.id, c.name, c.name_bn, c.type, c.icon, c.color, now]
          );
        }
      });
    }

    const setCount = await this.driver.query('SELECT COUNT(*) AS cnt FROM settings;');
    if (Number(setCount[0]?.cnt || 0) === 0) {
      await this.driver.transaction(async () => {
        for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
          await this.driver.run(
            'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?);',
            [k, String(v)]
          );
        }
      });
    }
  }

  // ==================== SETTINGS ====================

  async getSettings() {
    if (this._cache.has('settings')) return { ...this._cache.get('settings') };
    const rows = await this.driver.query('SELECT key, value FROM settings;');
    const result = { ...DEFAULT_SETTINGS };
    for (const r of rows) {
      result[r.key] = r.value;
    }
    this._cache.set('settings', result);
    return { ...result };
  }

  async setSetting(key, value) {
    await this.driver.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value;',
      [key, String(value)]
    );
    this._invalidateCache();
  }

  // ==================== ACCOUNTS ====================

  async getAccounts({ includeArchived = false } = {}) {
    const cacheKey = includeArchived ? 'accounts:all' : 'accounts:active';
    if (this._cache.has(cacheKey)) return this._cache.get(cacheKey);
    const whereClause = includeArchived ? '' : 'WHERE a.is_archived = 0';
    const rows = await this.driver.query(
      `SELECT
        a.*,
        (
          a.opening_balance
          + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id = a.id AND t.type IN ('income', 'loan_borrowed', 'loan_repayment_in')), 0)
          + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.to_account_id = a.id AND t.type = 'transfer'), 0)
          - COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id = a.id AND t.type IN ('expense', 'transfer', 'loan_lent', 'loan_repayment_out')), 0)
        ) AS current_balance,
        (
          COALESCE((SELECT COUNT(*) FROM transactions t WHERE t.account_id = a.id OR t.to_account_id = a.id), 0)
        ) AS tx_count
       FROM accounts a
       ${whereClause}
       ORDER BY a.is_archived ASC, a.created_at ASC;`
    );
    const mapped = rows.map((r) => ({
      ...r,
      opening_balance: Number(r.opening_balance),
      current_balance: Number(r.current_balance),
      is_archived: Number(r.is_archived),
      tx_count: Number(r.tx_count)
    }));
    this._cache.set(cacheKey, mapped);
    return mapped;
  }

  async getAccountById(id) {
    const all = await this.getAccounts({ includeArchived: true });
    return all.find((a) => a.id === id) || null;
  }

  async createAccount({ name, type = 'other', icon = 'wallet', color = '#2563EB', opening_balance = 0 }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Account name is required');
    if (!Number.isInteger(opening_balance)) {
      throw new Error('Opening balance must be an integer (in poisha)');
    }
    const id = generateId();
    const now = new Date().toISOString();
    await this.driver.run(
      `INSERT INTO accounts (id, name, type, icon, color, opening_balance, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?);`,
      [id, cleanName, type, icon, color, opening_balance, now, now]
    );
    this._invalidateCache();
    return this.getAccountById(id);
  }

  async updateAccount(id, { name, type, icon, color, opening_balance }) {
    const existing = await this.getAccountById(id);
    if (!existing) throw new Error('Account not found');
    const cleanName = name !== undefined ? String(name).trim() : existing.name;
    if (!cleanName) throw new Error('Account name is required');
    const nextOpening = opening_balance !== undefined ? opening_balance : existing.opening_balance;
    if (!Number.isInteger(nextOpening)) {
      throw new Error('Opening balance must be an integer (in poisha)');
    }
    const now = new Date().toISOString();
    await this.driver.run(
      `UPDATE accounts
       SET name = ?, type = ?, icon = ?, color = ?, opening_balance = ?, updated_at = ?
       WHERE id = ?;`,
      [
        cleanName,
        type ?? existing.type,
        icon ?? existing.icon,
        color ?? existing.color,
        nextOpening,
        now,
        id
      ]
    );
    this._invalidateCache();
    return this.getAccountById(id);
  }

  async setAccountArchived(id, archived) {
    const now = new Date().toISOString();
    await this.driver.run(
      'UPDATE accounts SET is_archived = ?, updated_at = ? WHERE id = ?;',
      [archived ? 1 : 0, now, id]
    );
    this._invalidateCache();
    return this.getAccountById(id);
  }

  async deleteAccount(id) {
    const txCnt = await this.driver.query(
      'SELECT COUNT(*) AS cnt FROM transactions WHERE account_id = ? OR to_account_id = ?;',
      [id, id]
    );
    const loanCnt = await this.driver.query(
      'SELECT COUNT(*) AS cnt FROM loans WHERE account_id = ?;',
      [id]
    );
    const repCnt = await this.driver.query(
      'SELECT COUNT(*) AS cnt FROM loan_repayments WHERE account_id = ?;',
      [id]
    );
    if (
      Number(txCnt[0]?.cnt || 0) > 0 ||
      Number(loanCnt[0]?.cnt || 0) > 0 ||
      Number(repCnt[0]?.cnt || 0) > 0
    ) {
      throw new Error('ACCOUNT_HAS_HISTORY');
    }
    await this.driver.run('DELETE FROM accounts WHERE id = ?;', [id]);
    this._invalidateCache();
  }

  // ==================== CATEGORIES ====================

  async getCategories(type = null) {
    const cacheKey = `categories:${type || 'all'}`;
    if (this._cache.has(cacheKey)) return this._cache.get(cacheKey);
    const rows = type
      ? await this.driver.query(
          'SELECT * FROM categories WHERE type = ? ORDER BY is_default DESC, name ASC;',
          [type]
        )
      : await this.driver.query(
          'SELECT * FROM categories ORDER BY type ASC, is_default DESC, name ASC;'
        );
    this._cache.set(cacheKey, rows);
    return rows;
  }

  async createCategory({ name, name_bn = '', type, icon = 'tag', color = '#64748B' }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Category name is required');
    if (type !== 'income' && type !== 'expense') {
      throw new Error('Invalid category type');
    }
    const id = generateId();
    const now = new Date().toISOString();
    await this.driver.run(
      `INSERT INTO categories (id, name, name_bn, type, icon, color, is_default, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?);`,
      [id, cleanName, String(name_bn || '').trim(), type, icon, color, now]
    );
    this._invalidateCache();
    const rows = await this.driver.query('SELECT * FROM categories WHERE id = ?;', [id]);
    return rows[0];
  }

  async updateCategory(id, { name, name_bn, icon, color }) {
    const rows = await this.driver.query('SELECT * FROM categories WHERE id = ?;', [id]);
    if (!rows[0]) throw new Error('Category not found');
    const c = rows[0];
    const cleanName = name !== undefined ? String(name).trim() : c.name;
    if (!cleanName) throw new Error('Category name is required');
    await this.driver.run(
      'UPDATE categories SET name = ?, name_bn = ?, icon = ?, color = ? WHERE id = ?;',
      [cleanName, name_bn !== undefined ? String(name_bn).trim() : c.name_bn, icon ?? c.icon, color ?? c.color, id]
    );
    this._invalidateCache();
    const updated = await this.driver.query('SELECT * FROM categories WHERE id = ?;', [id]);
    return updated[0];
  }

  async deleteCategory(id) {
    await this.driver.run('DELETE FROM categories WHERE id = ?;', [id]);
    this._invalidateCache();
  }

  // ==================== TRANSACTIONS ====================

  async addTransaction({
    type,
    amount,
    account_id,
    to_account_id = null,
    category_id = null,
    description = '',
    note = '',
    date = todayISO(),
    time = nowTimeHHMM()
  }) {
    if (!['income', 'expense', 'transfer'].includes(type)) {
      throw new Error('Use loan methods for loan transactions');
    }
    assertPositiveInt(amount, 'Amount');
    if (!account_id) throw new Error('Account is required');

    if (type === 'transfer') {
      if (!to_account_id) throw new Error('Destination account is required');
      if (account_id === to_account_id) throw new Error('SAME_ACCOUNT');
      category_id = null;
    } else {
      to_account_id = null;
    }

    const id = generateId();
    const now = new Date().toISOString();
    const ts = toTimestamp(date, time);

    await this.driver.run(
      `INSERT INTO transactions
        (id, type, amount, account_id, to_account_id, category_id, loan_id, description, note, date, time, timestamp, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        type,
        amount,
        account_id,
        to_account_id,
        category_id || null,
        String(description || '').trim(),
        String(note || '').trim(),
        date,
        time,
        ts,
        now,
        now
      ]
    );
    this._invalidateCache();
    return this.getTransactionById(id);
  }

  async updateTransaction(id, fields) {
    const existing = await this.getTransactionById(id);
    if (!existing) throw new Error('Transaction not found');
    if (existing.loan_id) {
      throw new Error('LOAN_MANAGED_TX');
    }

    const nextType = fields.type ?? existing.type;
    if (!['income', 'expense', 'transfer'].includes(nextType)) {
      throw new Error('Invalid transaction type');
    }
    const nextAmount = fields.amount !== undefined ? fields.amount : existing.amount;
    assertPositiveInt(nextAmount, 'Amount');

    const nextAccount = fields.account_id ?? existing.account_id;
    let nextToAccount = fields.to_account_id !== undefined ? fields.to_account_id : existing.to_account_id;
    let nextCategory = fields.category_id !== undefined ? fields.category_id : existing.category_id;

    if (nextType === 'transfer') {
      if (!nextToAccount) throw new Error('Destination account is required');
      if (nextAccount === nextToAccount) throw new Error('SAME_ACCOUNT');
      nextCategory = null;
    } else {
      nextToAccount = null;
    }

    const nextDate = fields.date ?? existing.date;
    const nextTime = fields.time ?? existing.time;
    const nextDesc = fields.description !== undefined ? String(fields.description).trim() : existing.description;
    const nextNote = fields.note !== undefined ? String(fields.note).trim() : existing.note;
    const ts = toTimestamp(nextDate, nextTime);
    const now = new Date().toISOString();

    await this.driver.run(
      `UPDATE transactions
       SET type = ?, amount = ?, account_id = ?, to_account_id = ?, category_id = ?,
           description = ?, note = ?, date = ?, time = ?, timestamp = ?, updated_at = ?
       WHERE id = ?;`,
      [
        nextType,
        nextAmount,
        nextAccount,
        nextToAccount,
        nextCategory || null,
        nextDesc,
        nextNote,
        nextDate,
        nextTime,
        ts,
        now,
        id
      ]
    );
    this._invalidateCache();
    return this.getTransactionById(id);
  }

  async deleteTransaction(id) {
    const existing = await this.getTransactionById(id);
    if (!existing) return;
    if (existing.loan_id) {
      throw new Error('LOAN_MANAGED_TX');
    }
    await this.driver.run('DELETE FROM transactions WHERE id = ?;', [id]);
    this._invalidateCache();
  }

  async getTransactionById(id) {
    const rows = await this.driver.query(
      `SELECT t.*,
              a.name AS account_name,
              a.color AS account_color,
              ta.name AS to_account_name,
              c.name AS category_name,
              c.name_bn AS category_name_bn,
              c.icon AS category_icon,
              c.color AS category_color
       FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.id = ?;`,
      [id]
    );
    if (!rows[0]) return null;
    return { ...rows[0], amount: Number(rows[0].amount), timestamp: Number(rows[0].timestamp) };
  }

  async getTransactions(filters = {}) {
    const {
      search = '',
      type = 'all',
      accountId = 'all',
      categoryId = 'all',
      startDate = '',
      endDate = '',
      sort = 'newest',
      limit = 500,
      offset = 0
    } = filters;

    const where = [];
    const params = [];

    if (search && search.trim()) {
      where.push('(LOWER(t.description) LIKE ? OR LOWER(t.note) LIKE ? OR LOWER(COALESCE(c.name, \'\')) LIKE ?)');
      const q = `%${search.trim().toLowerCase()}%`;
      params.push(q, q, q);
    }

    if (type && type !== 'all') {
      if (type === 'loan') {
        where.push("t.type IN ('loan_lent', 'loan_borrowed', 'loan_repayment_in', 'loan_repayment_out')");
      } else {
        where.push('t.type = ?');
        params.push(type);
      }
    }

    if (accountId && accountId !== 'all') {
      where.push('(t.account_id = ? OR t.to_account_id = ?)');
      params.push(accountId, accountId);
    }

    if (categoryId && categoryId !== 'all') {
      where.push('t.category_id = ?');
      params.push(categoryId);
    }

    if (startDate) {
      where.push('t.date >= ?');
      params.push(startDate);
    }

    if (endDate) {
      where.push('t.date <= ?');
      params.push(endDate);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const orderSql = sort === 'oldest' ? 'ORDER BY t.timestamp ASC, t.created_at ASC' : 'ORDER BY t.timestamp DESC, t.created_at DESC';

    params.push(limit, offset);
    const rows = await this.driver.query(
      `SELECT t.*,
              a.name AS account_name,
              a.color AS account_color,
              ta.name AS to_account_name,
              c.name AS category_name,
              c.name_bn AS category_name_bn,
              c.icon AS category_icon,
              c.color AS category_color
       FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       ${whereSql}
       ${orderSql}
       LIMIT ? OFFSET ?;`,
      params
    );

    return rows.map((r) => ({
      ...r,
      amount: Number(r.amount),
      timestamp: Number(r.timestamp)
    }));
  }

  // ==================== LOANS & REPAYMENTS ====================

  async createLoan({
    type,
    person_name,
    phone = '',
    principal_amount,
    account_id,
    date = todayISO(),
    due_date = null,
    description = ''
  }) {
    if (type !== 'lent' && type !== 'borrowed') {
      throw new Error('Loan type must be lent or borrowed');
    }
    const cleanPerson = String(person_name || '').trim();
    if (!cleanPerson) throw new Error('Person name is required');
    assertPositiveInt(principal_amount, 'Principal amount');
    if (!account_id) throw new Error('Account is required');

    const loanId = generateId();
    const txId = generateId();
    const now = new Date().toISOString();
    const time = nowTimeHHMM();
    const ts = toTimestamp(date, time);
    const txType = type === 'lent' ? 'loan_lent' : 'loan_borrowed';
    const txDesc = description.trim()
      ? `${cleanPerson} - ${description.trim()}`
      : (type === 'lent' ? `Lent to ${cleanPerson}` : `Borrowed from ${cleanPerson}`);

    await this.driver.transaction(async () => {
      await this.driver.run(
        `INSERT INTO loans
          (id, type, person_name, phone, principal_amount, amount_repaid, account_id, date, due_date, description, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'pending', ?, ?);`,
        [
          loanId,
          type,
          cleanPerson,
          String(phone || '').trim(),
          principal_amount,
          account_id,
          date,
          due_date || null,
          String(description || '').trim(),
          now,
          now
        ]
      );

      await this.driver.run(
        `INSERT INTO transactions
          (id, type, amount, account_id, to_account_id, category_id, loan_id, description, note, date, time, timestamp, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, '', ?, ?, ?, ?, ?);`,
        [txId, txType, principal_amount, account_id, loanId, txDesc, date, time, ts, now, now]
      );
    });

    this._invalidateCache();
    return this.getLoanById(loanId);
  }

  async updateLoan(id, { person_name, phone, due_date, description }) {
    const loan = await this.getLoanById(id);
    if (!loan) throw new Error('Loan not found');
    const cleanPerson = person_name !== undefined ? String(person_name).trim() : loan.person_name;
    if (!cleanPerson) throw new Error('Person name is required');
    const now = new Date().toISOString();
    await this.driver.run(
      `UPDATE loans SET person_name = ?, phone = ?, due_date = ?, description = ?, updated_at = ? WHERE id = ?;`,
      [
        cleanPerson,
        phone !== undefined ? String(phone).trim() : loan.phone,
        due_date !== undefined ? (due_date || null) : loan.due_date,
        description !== undefined ? String(description).trim() : loan.description,
        now,
        id
      ]
    );
    return this.getLoanById(id);
  }

  async recordLoanRepayment({
    loan_id,
    account_id,
    principal_amount = 0,
    interest_amount = 0,
    date = todayISO(),
    note = ''
  }) {
    const loan = await this.getLoanById(loan_id);
    if (!loan) throw new Error('Loan not found');
    if (!account_id) throw new Error('Account is required');

    assertNonNegativeInt(principal_amount, 'Principal repayment');
    assertNonNegativeInt(interest_amount, 'Interest amount');
    if (principal_amount + interest_amount <= 0) {
      throw new Error('Repayment amount must be greater than zero');
    }

    const outstanding = loan.principal_amount - loan.amount_repaid;
    if (principal_amount > outstanding) {
      throw new Error('EXCEEDS_OUTSTANDING');
    }

    const repId = generateId();
    const now = new Date().toISOString();
    const time = nowTimeHHMM();
    const ts = toTimestamp(date, time);
    const cleanNote = String(note || '').trim();

    let principalTxId = null;
    let interestTxId = null;

    await this.driver.transaction(async () => {
      if (principal_amount > 0) {
        principalTxId = generateId();
        const txType = loan.type === 'lent' ? 'loan_repayment_in' : 'loan_repayment_out';
        const desc = loan.type === 'lent'
          ? `Repayment from ${loan.person_name}`
          : `Repayment to ${loan.person_name}`;
        await this.driver.run(
          `INSERT INTO transactions
            (id, type, amount, account_id, to_account_id, category_id, loan_id, description, note, date, time, timestamp, created_at, updated_at)
           VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [principalTxId, txType, principal_amount, account_id, loan.id, desc, cleanNote, date, time, ts, now, now]
        );
      }

      if (interest_amount > 0) {
        interestTxId = generateId();
        const intType = loan.type === 'lent' ? 'income' : 'expense';
        const intCat = loan.type === 'lent' ? 'cat-inc-other' : 'cat-exp-other';
        const desc = loan.type === 'lent'
          ? `Interest received from ${loan.person_name}`
          : `Interest paid to ${loan.person_name}`;
        // Ensure category exists or null
        const catCheck = await this.driver.query('SELECT id FROM categories WHERE id = ?;', [intCat]);
        const safeCat = catCheck[0] ? intCat : null;

        await this.driver.run(
          `INSERT INTO transactions
            (id, type, amount, account_id, to_account_id, category_id, loan_id, description, note, date, time, timestamp, created_at, updated_at)
           VALUES (?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?);`,
          [interestTxId, intType, interest_amount, account_id, safeCat, desc, cleanNote, date, time, ts + 1, now, now]
        );
      }

      await this.driver.run(
        `INSERT INTO loan_repayments
          (id, loan_id, account_id, principal_amount, interest_amount, transaction_id, interest_transaction_id, date, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [repId, loan.id, account_id, principal_amount, interest_amount, principalTxId, interestTxId, date, cleanNote, now]
      );

      const newRepaid = loan.amount_repaid + principal_amount;
      let newStatus = 'pending';
      if (newRepaid >= loan.principal_amount) newStatus = 'fully_paid';
      else if (newRepaid > 0) newStatus = 'partially_paid';

      await this.driver.run(
        'UPDATE loans SET amount_repaid = ?, status = ?, updated_at = ? WHERE id = ?;',
        [newRepaid, newStatus, now, loan.id]
      );
    });

    this._invalidateCache();
    return this.getLoanById(loan.id);
  }

  async deleteLoanRepayment(repaymentId) {
    const rows = await this.driver.query('SELECT * FROM loan_repayments WHERE id = ?;', [repaymentId]);
    if (!rows[0]) return;
    const rep = rows[0];
    const loan = await this.getLoanById(rep.loan_id);
    if (!loan) return;

    await this.driver.transaction(async () => {
      await this.driver.run('DELETE FROM loan_repayments WHERE id = ?;', [repaymentId]);
      if (rep.transaction_id) {
        await this.driver.run('DELETE FROM transactions WHERE id = ?;', [rep.transaction_id]);
      }
      if (rep.interest_transaction_id) {
        await this.driver.run('DELETE FROM transactions WHERE id = ?;', [rep.interest_transaction_id]);
      }
      const newRepaid = Math.max(0, loan.amount_repaid - Number(rep.principal_amount));
      let newStatus = 'pending';
      if (newRepaid >= loan.principal_amount) newStatus = 'fully_paid';
      else if (newRepaid > 0) newStatus = 'partially_paid';

      await this.driver.run(
        'UPDATE loans SET amount_repaid = ?, status = ?, updated_at = ? WHERE id = ?;',
        [newRepaid, newStatus, new Date().toISOString(), loan.id]
      );
    });
    this._invalidateCache();
  }

  async deleteLoan(loanId) {
    await this.driver.transaction(async () => {
      // Delete any interest transactions linked via loan_repayments
      const reps = await this.driver.query('SELECT interest_transaction_id FROM loan_repayments WHERE loan_id = ?;', [loanId]);
      for (const r of reps) {
        if (r.interest_transaction_id) {
          await this.driver.run('DELETE FROM transactions WHERE id = ?;', [r.interest_transaction_id]);
        }
      }
      // CASCADE deletes loan_repayments and principal transactions with loan_id = loanId
      await this.driver.run('DELETE FROM loans WHERE id = ?;', [loanId]);
    });
    this._invalidateCache();
  }

  async getLoans({ type = 'all', status = 'all' } = {}) {
    const where = [];
    const params = [];
    if (type !== 'all') {
      where.push('l.type = ?');
      params.push(type);
    }
    if (status !== 'all') {
      where.push('l.status = ?');
      params.push(status);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.driver.query(
      `SELECT l.*, a.name AS account_name
       FROM loans l
       LEFT JOIN accounts a ON a.id = l.account_id
       ${whereSql}
       ORDER BY
         CASE l.status WHEN 'pending' THEN 0 WHEN 'partially_paid' THEN 1 ELSE 2 END ASC,
         l.date DESC, l.created_at DESC;`,
      params
    );
    return rows.map((r) => ({
      ...r,
      principal_amount: Number(r.principal_amount),
      amount_repaid: Number(r.amount_repaid),
      outstanding: Number(r.principal_amount) - Number(r.amount_repaid)
    }));
  }

  async getLoanById(id) {
    const rows = await this.driver.query(
      `SELECT l.*, a.name AS account_name
       FROM loans l
       LEFT JOIN accounts a ON a.id = l.account_id
       WHERE l.id = ?;`,
      [id]
    );
    if (!rows[0]) return null;
    const loan = rows[0];
    const repayments = await this.driver.query(
      `SELECT r.*, a.name AS account_name
       FROM loan_repayments r
       LEFT JOIN accounts a ON a.id = r.account_id
       WHERE r.loan_id = ?
       ORDER BY r.date DESC, r.created_at DESC;`,
      [id]
    );
    return {
      ...loan,
      principal_amount: Number(loan.principal_amount),
      amount_repaid: Number(loan.amount_repaid),
      outstanding: Number(loan.principal_amount) - Number(loan.amount_repaid),
      repayments: repayments.map((r) => ({
        ...r,
        principal_amount: Number(r.principal_amount),
        interest_amount: Number(r.interest_amount)
      }))
    };
  }

  // ==================== DASHBOARD & ACCOUNTING SUMMARY ====================

  /**
   * Strict accounting formulas:
   * - Available Balance = Sum of all account balances
   * - Total Assets = Available Balance + Outstanding Receivables
   * - Net Worth = Total Assets - Outstanding Payables
   * Never double-counts transfers or loan principal.
   */
  async getDashboardSummary(referenceDate = todayISO()) {
    const allAccounts = await this.getAccounts({ includeArchived: true });
    const availableBalance = allAccounts.reduce((acc, a) => acc + a.current_balance, 0);

    const loanTotals = await this.driver.query(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'lent' THEN principal_amount - amount_repaid ELSE 0 END), 0) AS receivables,
        COALESCE(SUM(CASE WHEN type = 'borrowed' THEN principal_amount - amount_repaid ELSE 0 END), 0) AS payables
       FROM loans;`
    );
    const receivables = Number(loanTotals[0]?.receivables || 0);
    const payables = Number(loanTotals[0]?.payables || 0);
    const totalAssets = availableBalance + receivables;
    const netWorth = totalAssets - payables;

    const todayTotals = await this.driver.query(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
       FROM transactions
       WHERE date = ?;`,
      [referenceDate]
    );

    const [y, m] = referenceDate.split('-').map(Number);
    const { start: monthStart, end: monthEnd } = monthRange(y, m);
    const monthTotals = await this.driver.query(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
       FROM transactions
       WHERE date >= ? AND date <= ?;`,
      [monthStart, monthEnd]
    );

    const todayIncome = Number(todayTotals[0]?.income || 0);
    const todayExpense = Number(todayTotals[0]?.expense || 0);
    const monthIncome = Number(monthTotals[0]?.income || 0);
    const monthExpense = Number(monthTotals[0]?.expense || 0);

    return {
      referenceDate,
      availableBalance,
      receivables,
      payables,
      totalAssets,
      netWorth,
      todayIncome,
      todayExpense,
      monthIncome,
      monthExpense,
      monthNet: monthIncome - monthExpense,
      activeAccounts: allAccounts.filter((a) => !a.is_archived)
    };
  }

  // ==================== REPORTS & ANALYTICS ====================

  async _periodTotals(startDate, endDate) {
    const rows = await this.driver.query(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
       FROM transactions
       WHERE date >= ? AND date <= ?;`,
      [startDate, endDate]
    );
    const income = Number(rows[0]?.income || 0);
    const expense = Number(rows[0]?.expense || 0);
    return { income, expense, net: income - expense };
  }

  async _categoryBreakdown(startDate, endDate, txType = 'expense') {
    const rows = await this.driver.query(
      `SELECT
        COALESCE(c.id, 'uncategorized') AS category_id,
        COALESCE(c.name, 'Uncategorized') AS name,
        COALESCE(c.name_bn, 'অশ্রেণীবদ্ধ') AS name_bn,
        COALESCE(c.color, '#64748B') AS color,
        COALESCE(c.icon, 'tag') AS icon,
        SUM(t.amount) AS total,
        COUNT(*) AS count
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.type = ? AND t.date >= ? AND t.date <= ?
       GROUP BY COALESCE(c.id, 'uncategorized')
       ORDER BY total DESC;`,
      [txType, startDate, endDate]
    );
    return rows.map((r) => ({
      ...r,
      total: Number(r.total),
      count: Number(r.count)
    }));
  }

  async getDailyReport(dateStr) {
    const totals = await this._periodTotals(dateStr, dateStr);
    const transactions = await this.getTransactions({ startDate: dateStr, endDate: dateStr, limit: 500 });
    return { date: dateStr, ...totals, transactions };
  }

  async getWeeklyReport(dateStr, firstDayOfWeek = 6) {
    const { start, end, days } = weekRange(dateStr, firstDayOfWeek);
    const totals = await this._periodTotals(start, end);
    const rows = await this.driver.query(
      `SELECT date,
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
       FROM transactions
       WHERE date >= ? AND date <= ?
       GROUP BY date;`,
      [start, end]
    );
    const byDate = new Map(rows.map((r) => [r.date, { income: Number(r.income), expense: Number(r.expense) }]));
    const breakdown = days.map((d) => {
      const entry = byDate.get(d) || { income: 0, expense: 0 };
      return { date: d, income: entry.income, expense: entry.expense, net: entry.income - entry.expense };
    });
    return { start, end, ...totals, breakdown };
  }

  async getMonthlyReport(year, month) {
    const { start, end, daysInMonth } = monthRange(year, month);
    const totals = await this._periodTotals(start, end);
    const categories = await this._categoryBreakdown(start, end, 'expense');

    const prev = prevMonth(year, month);
    const prevRange = monthRange(prev.year, prev.month);
    const prevTotals = await this._periodTotals(prevRange.start, prevRange.end);

    const rows = await this.driver.query(
      `SELECT date,
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
       FROM transactions
       WHERE date >= ? AND date <= ?
       GROUP BY date;`,
      [start, end]
    );
    const byDate = new Map(rows.map((r) => [r.date, { income: Number(r.income), expense: Number(r.expense) }]));
    const dailySeries = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${pad2(month)}-${pad2(d)}`;
      const entry = byDate.get(iso) || { income: 0, expense: 0 };
      dailySeries.push({ day: d, date: iso, income: entry.income, expense: entry.expense });
    }

    return {
      year,
      month,
      start,
      end,
      ...totals,
      prevMonth: { year: prev.year, month: prev.month, ...prevTotals },
      categories,
      dailySeries
    };
  }

  async getYearlyReport(year) {
    const { start, end } = yearRange(year);
    const totals = await this._periodTotals(start, end);
    const rows = await this.driver.query(
      `SELECT SUBSTR(date, 1, 7) AS ym,
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
       FROM transactions
       WHERE date >= ? AND date <= ?
       GROUP BY ym;`,
      [start, end]
    );
    const byYm = new Map(rows.map((r) => [r.ym, { income: Number(r.income), expense: Number(r.expense) }]));
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const ym = `${year}-${pad2(m)}`;
      const entry = byYm.get(ym) || { income: 0, expense: 0 };
      months.push({ month: m, ym, income: entry.income, expense: entry.expense, net: entry.income - entry.expense });
    }
    const categories = await this._categoryBreakdown(start, end, 'expense');
    return { year, ...totals, months, categories };
  }

  async getCustomRangeReport(startDate, endDate) {
    const totals = await this._periodTotals(startDate, endDate);
    const categories = await this._categoryBreakdown(startDate, endDate, 'expense');
    const transactions = await this.getTransactions({ startDate, endDate, limit: 1000 });
    return { startDate, endDate, ...totals, categories, transactions };
  }

  async getCalendarMonthData(year, month) {
    const { start, end } = monthRange(year, month);
    const rows = await this.driver.query(
      `SELECT date,
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense,
        COUNT(*) AS count
       FROM transactions
       WHERE date >= ? AND date <= ?
       GROUP BY date;`,
      [start, end]
    );
    const map = {};
    for (const r of rows) {
      const income = Number(r.income);
      const expense = Number(r.expense);
      map[r.date] = { income, expense, net: income - expense, count: Number(r.count) };
    }
    return map;
  }

  // ==================== BACKUP, RESTORE & CSV EXPORTS ====================

  async exportFullBackup() {
    const accounts = await this.driver.query('SELECT * FROM accounts ORDER BY created_at ASC;');
    const categories = await this.driver.query('SELECT * FROM categories ORDER BY created_at ASC;');
    const loans = await this.driver.query('SELECT * FROM loans ORDER BY created_at ASC;');
    const transactions = await this.driver.query('SELECT * FROM transactions ORDER BY timestamp ASC;');
    const loan_repayments = await this.driver.query('SELECT * FROM loan_repayments ORDER BY created_at ASC;');
    const settings = await this.driver.query('SELECT * FROM settings ORDER BY key ASC;');

    return {
      app: 'HISAB',
      formatVersion: 1,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      counts: {
        accounts: accounts.length,
        categories: categories.length,
        loans: loans.length,
        transactions: transactions.length,
        loan_repayments: loan_repayments.length,
        settings: settings.length
      },
      data: {
        accounts,
        categories,
        loans,
        transactions,
        loan_repayments,
        settings
      }
    };
  }

  validateBackupPayload(payload) {
    if (!payload || typeof payload !== 'object') {
      return { valid: false, error: 'Backup is not a valid JSON object.' };
    }
    if (payload.app !== 'HISAB' || payload.formatVersion !== 1) {
      return { valid: false, error: 'Unrecognized HISAB backup format.' };
    }
    const d = payload.data;
    if (!d || typeof d !== 'object') {
      return { valid: false, error: 'Backup data section is missing.' };
    }
    const requiredArrays = ['accounts', 'categories', 'loans', 'transactions', 'loan_repayments', 'settings'];
    for (const key of requiredArrays) {
      if (!Array.isArray(d[key])) {
        return { valid: false, error: `Missing or invalid "${key}" array.` };
      }
    }
    const accIds = new Set();
    for (const a of d.accounts) {
      if (!a.id || !a.name || !Number.isInteger(Number(a.opening_balance))) {
        return { valid: false, error: 'Corrupted account entry in backup.' };
      }
      if (accIds.has(a.id)) {
        return { valid: false, error: 'Duplicate account ID detected in backup.' };
      }
      accIds.add(a.id);
    }
    const txIds = new Set();
    for (const t of d.transactions) {
      if (!t.id || !t.type || !t.account_id || !t.date || Number(t.amount) <= 0 || !Number.isInteger(Number(t.amount))) {
        return { valid: false, error: 'Corrupted transaction entry in backup.' };
      }
      if (txIds.has(t.id)) {
        return { valid: false, error: 'Duplicate transaction ID detected in backup.' };
      }
      if (!accIds.has(t.account_id)) {
        return { valid: false, error: 'Transaction references a missing account.' };
      }
      txIds.add(t.id);
    }
    for (const l of d.loans) {
      if (!l.id || !l.person_name || !accIds.has(l.account_id) || Number(l.principal_amount) <= 0) {
        return { valid: false, error: 'Corrupted loan entry in backup.' };
      }
    }
    return { valid: true };
  }

  /**
   * Restores from a validated backup payload.
   * Always generates and returns an automatic safety backup of the pre-restore state.
   */
  async restoreFromBackup(payload) {
    const check = this.validateBackupPayload(payload);
    if (!check.valid) {
      throw new Error(check.error);
    }

    const safetyBackup = await this.exportFullBackup();
    const { accounts, categories, loans, transactions, loan_repayments, settings } = payload.data;

    await this.driver.transaction(async () => {
      // Delete in foreign-key-safe child-to-parent order
      await this.driver.run('DELETE FROM loan_repayments;');
      await this.driver.run('DELETE FROM transactions;');
      await this.driver.run('DELETE FROM loans;');
      await this.driver.run('DELETE FROM categories;');
      await this.driver.run('DELETE FROM accounts;');
      await this.driver.run('DELETE FROM settings;');

      for (const a of accounts) {
        await this.driver.run(
          `INSERT INTO accounts (id, name, type, icon, color, opening_balance, is_archived, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [a.id, a.name, a.type || 'other', a.icon || 'wallet', a.color || '#2563EB', Number(a.opening_balance), Number(a.is_archived || 0), a.created_at || new Date().toISOString(), a.updated_at || new Date().toISOString()]
        );
      }

      for (const c of categories) {
        await this.driver.run(
          `INSERT INTO categories (id, name, name_bn, type, icon, color, is_default, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
          [c.id, c.name, c.name_bn || '', c.type, c.icon || 'tag', c.color || '#64748B', Number(c.is_default || 0), c.created_at || new Date().toISOString()]
        );
      }

      for (const l of loans) {
        await this.driver.run(
          `INSERT INTO loans (id, type, person_name, phone, principal_amount, amount_repaid, account_id, date, due_date, description, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [l.id, l.type, l.person_name, l.phone || '', Number(l.principal_amount), Number(l.amount_repaid || 0), l.account_id, l.date, l.due_date || null, l.description || '', l.status || 'pending', l.created_at || new Date().toISOString(), l.updated_at || new Date().toISOString()]
        );
      }

      for (const t of transactions) {
        await this.driver.run(
          `INSERT INTO transactions (id, type, amount, account_id, to_account_id, category_id, loan_id, description, note, date, time, timestamp, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [t.id, t.type, Number(t.amount), t.account_id, t.to_account_id || null, t.category_id || null, t.loan_id || null, t.description || '', t.note || '', t.date, t.time || '00:00', Number(t.timestamp || toTimestamp(t.date, t.time || '00:00')), t.created_at || new Date().toISOString(), t.updated_at || new Date().toISOString()]
        );
      }

      for (const r of loan_repayments) {
        await this.driver.run(
          `INSERT INTO loan_repayments (id, loan_id, account_id, principal_amount, interest_amount, transaction_id, interest_transaction_id, date, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [r.id, r.loan_id, r.account_id, Number(r.principal_amount), Number(r.interest_amount || 0), r.transaction_id || null, r.interest_transaction_id || null, r.date, r.note || '', r.created_at || new Date().toISOString()]
        );
      }

      for (const s of settings) {
        await this.driver.run(
          'INSERT INTO settings (key, value) VALUES (?, ?);',
          [s.key, String(s.value)]
        );
      }
    });
    this._invalidateCache();

    return { safetyBackup };
  }

  async exportTransactionsCsv() {
    const txs = await this.getTransactions({ limit: 100000, sort: 'oldest' });
    const header = ['Date', 'Time', 'Type', 'Amount (BDT)', 'Category', 'Account', 'To Account', 'Description', 'Note'];
    const lines = [header.map(csvEscape).join(',')];
    for (const t of txs) {
      lines.push([
        t.date,
        t.time,
        t.type,
        poishaToInputString(t.amount),
        t.category_name || '',
        t.account_name || '',
        t.to_account_name || '',
        t.description || '',
        t.note || ''
      ].map(csvEscape).join(','));
    }
    return lines.join('\r\n');
  }

  async exportAccountsCsv() {
    const accounts = await this.getAccounts({ includeArchived: true });
    const header = ['Name', 'Type', 'Opening Balance (BDT)', 'Current Balance (BDT)', 'Archived'];
    const lines = [header.map(csvEscape).join(',')];
    for (const a of accounts) {
      lines.push([
        a.name,
        a.type,
        poishaToInputString(a.opening_balance),
        poishaToInputString(a.current_balance),
        a.is_archived ? 'Yes' : 'No'
      ].map(csvEscape).join(','));
    }
    return lines.join('\r\n');
  }

  async exportLoansCsv() {
    const loans = await this.getLoans();
    const header = ['Type', 'Person', 'Phone', 'Principal (BDT)', 'Repaid (BDT)', 'Outstanding (BDT)', 'Status', 'Date', 'Due Date', 'Account', 'Description'];
    const lines = [header.map(csvEscape).join(',')];
    for (const l of loans) {
      lines.push([
        l.type,
        l.person_name,
        l.phone || '',
        poishaToInputString(l.principal_amount),
        poishaToInputString(l.amount_repaid),
        poishaToInputString(l.outstanding),
        l.status,
        l.date,
        l.due_date || '',
        l.account_name || '',
        l.description || ''
      ].map(csvEscape).join(','));
    }
    return lines.join('\r\n');
  }
}
