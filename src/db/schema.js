/**
 * SQLite schema, versioned migrations, and default seed definitions for HISAB (হিসাব).
 * All monetary columns are stored as INTEGER minor units (poisha: 1 BDT = 100 poisha).
 */

export const SCHEMA_VERSION = 1;

export const MIGRATIONS = [
  {
    version: 1,
    name: 'initial_schema',
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('cash', 'bank', 'mobile_wallet', 'other')),
        icon TEXT NOT NULL DEFAULT 'wallet',
        color TEXT NOT NULL DEFAULT '#2563EB',
        opening_balance INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_bn TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
        icon TEXT NOT NULL DEFAULT 'tag',
        color TEXT NOT NULL DEFAULT '#64748B',
        is_default INTEGER NOT NULL DEFAULT 0 CHECK(is_default IN (0, 1)),
        created_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS loans (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK(type IN ('lent', 'borrowed')),
        person_name TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        principal_amount INTEGER NOT NULL CHECK(principal_amount > 0),
        amount_repaid INTEGER NOT NULL DEFAULT 0 CHECK(amount_repaid >= 0),
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        date TEXT NOT NULL,
        due_date TEXT,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK(status IN ('pending', 'partially_paid', 'fully_paid')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK(type IN (
          'income',
          'expense',
          'transfer',
          'loan_lent',
          'loan_borrowed',
          'loan_repayment_in',
          'loan_repayment_out'
        )),
        amount INTEGER NOT NULL CHECK(amount > 0),
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        to_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        loan_id TEXT REFERENCES loans(id) ON DELETE CASCADE,
        description TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        date TEXT NOT NULL,
        time TEXT NOT NULL DEFAULT '00:00',
        timestamp INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS loan_repayments (
        id TEXT PRIMARY KEY,
        loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        principal_amount INTEGER NOT NULL CHECK(principal_amount >= 0),
        interest_amount INTEGER NOT NULL DEFAULT 0 CHECK(interest_amount >= 0),
        transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
        interest_transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`,

      `CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date);`,
      `CREATE INDEX IF NOT EXISTS idx_tx_timestamp ON transactions(timestamp DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);`,
      `CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);`,
      `CREATE INDEX IF NOT EXISTS idx_tx_to_account ON transactions(to_account_id);`,
      `CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id);`,
      `CREATE INDEX IF NOT EXISTS idx_tx_loan ON transactions(loan_id);`,
      `CREATE INDEX IF NOT EXISTS idx_loans_type_status ON loans(type, status);`,
      `CREATE INDEX IF NOT EXISTS idx_repayments_loan ON loan_repayments(loan_id);`
    ]
  }
];

export const DEFAULT_ACCOUNTS = [
  { id: 'acc-cash', name: 'Cash', type: 'cash', icon: 'banknote', color: '#10B981', opening_balance: 0 },
  { id: 'acc-bank', name: 'Bank Account', type: 'bank', icon: 'landmark', color: '#2563EB', opening_balance: 0 },
  { id: 'acc-bkash', name: 'bKash', type: 'mobile_wallet', icon: 'smartphone', color: '#E2136E', opening_balance: 0 },
  { id: 'acc-nagad', name: 'Nagad', type: 'mobile_wallet', icon: 'smartphone', color: '#F97316', opening_balance: 0 },
  { id: 'acc-rocket', name: 'Rocket', type: 'mobile_wallet', icon: 'smartphone', color: '#8B5CF6', opening_balance: 0 }
];

export const DEFAULT_CATEGORIES = [
  // Default Income Categories
  { id: 'cat-inc-tuition', name: 'Tuition Income', name_bn: 'টিউশন আয়', type: 'income', icon: 'graduation-cap', color: '#10B981' },
  { id: 'cat-inc-salary', name: 'Salary', name_bn: 'বেতন', type: 'income', icon: 'briefcase', color: '#059669' },
  { id: 'cat-inc-business', name: 'Business', name_bn: 'ব্যবসা', type: 'income', icon: 'store', color: '#0D9488' },
  { id: 'cat-inc-freelancing', name: 'Freelancing', name_bn: 'ফ্রিল্যান্সিং', type: 'income', icon: 'laptop', color: '#0284C7' },
  { id: 'cat-inc-gift', name: 'Gift', name_bn: 'উপহার', type: 'income', icon: 'gift', color: '#7C3AED' },
  { id: 'cat-inc-other', name: 'Other Income', name_bn: 'অন্যান্য আয়', type: 'income', icon: 'plus-circle', color: '#16A34A' },

  // Default Expense Categories
  { id: 'cat-exp-food', name: 'Food', name_bn: 'খাবার', type: 'expense', icon: 'utensils', color: '#EF4444' },
  { id: 'cat-exp-transport', name: 'Transport', name_bn: 'যাতায়াত', type: 'expense', icon: 'bus', color: '#F97316' },
  { id: 'cat-exp-shopping', name: 'Shopping', name_bn: 'কেনাকাটা', type: 'expense', icon: 'shopping-bag', color: '#EC4899' },
  { id: 'cat-exp-education', name: 'Education', name_bn: 'শিক্ষা', type: 'expense', icon: 'book-open', color: '#6366F1' },
  { id: 'cat-exp-medical', name: 'Medical', name_bn: 'চিকিৎসা', type: 'expense', icon: 'heart-pulse', color: '#DC2626' },
  { id: 'cat-exp-bills', name: 'Bills', name_bn: 'বিল', type: 'expense', icon: 'receipt', color: '#D97706' },
  { id: 'cat-exp-recharge', name: 'Mobile Recharge', name_bn: 'মোবাইল রিচার্জ', type: 'expense', icon: 'phone', color: '#0EA5E9' },
  { id: 'cat-exp-entertainment', name: 'Entertainment', name_bn: 'বিনোদন', type: 'expense', icon: 'film', color: '#8B5CF6' },
  { id: 'cat-exp-personal', name: 'Personal', name_bn: 'ব্যক্তিগত', type: 'expense', icon: 'user', color: '#14B8A6' },
  { id: 'cat-exp-family', name: 'Family', name_bn: 'পরিবার', type: 'expense', icon: 'users', color: '#E11D48' },
  { id: 'cat-exp-other', name: 'Other', name_bn: 'অন্যান্য', type: 'expense', icon: 'more-horizontal', color: '#64748B' }
];

export const DEFAULT_SETTINGS = {
  language: 'en',
  theme: 'system',
  currency: 'BDT',
  first_day_of_week: '6', // Saturday
  date_format: 'DD MMM YYYY',
  app_version: '1.0.3'
};
