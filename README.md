# HISAB (হিসাব) — Personal Finance Tracker Android App

**Your Money, Your Control.**

HISAB (হিসাব) is a 100% offline, privacy-first personal finance management Android application built with **HTML5, CSS3, JavaScript, Capacitor, SQLite, Chart.js, and Lucide Icons**. Designed specifically for Bangladeshi Taka (**৳ / BDT**) with full **English and বাংলা (Bengali)** support.

---

## Key Features

- **100% Offline & Local Privacy**: All data is stored exclusively in a local SQLite database on your device. No accounts, no cloud servers, no analytics, no ads.
- **Exact Financial Accounting (Integer Poisha)**: All monetary values are stored in integer minor units (1 ৳ = 100 poisha) to eliminate floating-point rounding errors.
  - `Available Balance = Sum of all account balances`
  - `Total Assets = Available Balance + Outstanding Receivables`
  - `Net Worth = Total Assets - Outstanding Payables`
  - Account transfers and loan principal movements are never double-counted as income or expense.
- **Dashboard**: Available Balance, Total Assets, Net Worth, Money Lent (Receivable), Money Borrowed (Payable), Today's & This Month's Income/Expense, Date filter, Quick Actions, Account Balance strip, Income vs Expense chart, and Recent Transactions.
- **Income & Expense Management**: Default Bangladeshi categories (Tuition Income, Salary, Business, Freelancing, Gift, Food, Transport, Mobile Recharge, Bills, Medical, etc.) plus full custom category CRUD.
- **Multi-Account Management**: Cash, Bank Account, bKash, Nagad, Rocket + custom accounts, opening balance editing, account-wise history, archiving, safe deletion protection, and zero-double-count account transfers.
- **Loan Management**: Track Money Lent (Receivable) and Money Borrowed (Payable) with partial/multiple repayments, optional interest (recorded accurately as income/expense), due dates, and repayment history.
- **Transaction History**: Search by description, filter by type/account/category/date range, sort newest/oldest, edit, and delete with confirmation.
- **Reports, Analytics & Calendar View**: Daily, Weekly, Monthly (with previous-month comparison & category breakdown), Yearly (12-month chart), Custom Date Range, and an interactive Calendar View showing daily income, expense, and net activity.
- **Backup, Restore & CSV Exports**: Full JSON backup & validated restore (with automatic safety backup before destructive restore), CSV exports for Transactions/Accounts/Loans, and native Android Share integration.
- **Bilingual & Themeable**: English / বাংলা language toggle and Light / Dark / System theme support.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | HTML5, CSS3, Vanilla ES Modules JavaScript (bundled via Vite) |
| Android Runtime | Capacitor 7 |
| Local Database | SQLite (`@capacitor-community/sqlite` on Android, `sql.js` + IndexedDB on Web) |
| Charts & Icons | Chart.js & Lucide Icons (100% locally bundled, zero CDN dependencies) |
| Build & CI/CD | Gradle + GitHub Actions |

---

## Installing the Android APK

1. Go to the **Releases** page of this repository (or the latest **Actions** workflow run artifacts).
2. Download `HISAB-release.apk` (or `HISAB-debug.apk`).
3. Open the APK on your Android device and allow installation from your browser/file manager if prompted.

---

## Local Development & Building from Source

### Prerequisites
- Node.js 20+
- Java JDK 21
- Android SDK (via Android Studio or Android Command Line Tools)

### Commands

```bash
# 1. Install dependencies
npm install

# 2. Run automated SQLite & financial calculation tests
npm test

# 3. Start local web preview
npm run dev

# 4. Build production web bundle & sync to Android
npm run cap:build

# 5. Build Android Debug APK locally
cd android
./gradlew assembleDebug
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```

---

## Configuring Secure Production APK Signing (GitHub Actions)

Never commit `.jks` / `.keystore` files or passwords to Git. Instead, configure these 4 encrypted **GitHub Repository Secrets** (`Settings → Secrets and variables → Actions`):

1. Generate a release keystore locally:
   ```bash
   keytool -genkey -v -keystore hisab-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias hisab
   ```
2. Base64-encode the keystore:
   ```bash
   # macOS / Linux
   base64 -w 0 hisab-release.jks
   # PowerShell (Windows)
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("hisab-release.jks"))
   ```
3. Add these secrets in GitHub:
   - `HISAB_KEYSTORE_BASE64`: The base64 string of `hisab-release.jks`
   - `HISAB_KEYSTORE_PASSWORD`: Your keystore password
   - `HISAB_KEY_ALIAS`: Your key alias (e.g. `hisab`)
   - `HISAB_KEY_PASSWORD`: Your key password

When these secrets are present, pushing a tag (e.g., `git tag v1.0.0 && git push origin v1.0.0`) automatically builds a signed `HISAB-release.apk` and attaches it to the GitHub Release.

---

## License

MIT License — see [LICENSE](LICENSE).
