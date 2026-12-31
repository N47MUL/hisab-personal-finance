/**
 * Unified SQLite Driver:
 * - On native Android (Capacitor): uses @capacitor-community/sqlite
 * - On Web browser: uses sql.js persisted to IndexedDB (100% offline via local wasm)
 * - In Node.js tests: uses sql.js in-memory
 */

import { Capacitor } from '@capacitor/core';

const DB_NAME = 'hisab_finance';
const IDB_NAME = 'hisab_sqlite_store';
const IDB_STORE = 'db_files';
const IDB_KEY = 'hisab_main_db';

function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const req = tx.objectStore(IDB_STORE).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Native Android SQLite driver via @capacitor-community/sqlite
 */
class CapacitorSqliteDriver {
  constructor() {
    this.sqlite = null;
    this.db = null;
    this.inTx = false;
  }

  async init() {
    const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
    this.sqlite = new SQLiteConnection(CapacitorSQLite);

    const ret = await this.sqlite.checkConnectionsConsistency();
    const isConn = (await this.sqlite.isConnection(DB_NAME, false)).result;
    if (ret.result && isConn) {
      this.db = await this.sqlite.retrieveConnection(DB_NAME, false);
    } else {
      this.db = await this.sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
    }
    await this.db.open();
    await this.db.execute('PRAGMA foreign_keys = ON;', false);
  }

  async execute(sql) {
    await this.db.execute(sql, !this.inTx);
  }

  async run(sql, params = []) {
    const res = await this.db.run(sql, params, !this.inTx);
    return { changes: res.changes?.changes ?? 0 };
  }

  async query(sql, params = []) {
    const res = await this.db.query(sql, params);
    return res.values || [];
  }

  async transaction(fn) {
    if (this.inTx) {
      return await fn();
    }
    this.inTx = true;
    await this.db.execute('BEGIN TRANSACTION;', false);
    try {
      const result = await fn();
      await this.db.execute('COMMIT;', false);
      this.inTx = false;
      return result;
    } catch (err) {
      try {
        await this.db.execute('ROLLBACK;', false);
      } catch (_) {
        // ignore rollback error
      }
      this.inTx = false;
      throw err;
    }
  }

  async close() {
    if (this.db) {
      await this.db.close();
      await this.sqlite.closeConnection(DB_NAME, false);
      this.db = null;
    }
  }
}

/**
 * sql.js SQLite driver (Web offline via IndexedDB + Node.js tests in-memory)
 */
export class SqlJsDriver {
  constructor({ persist = true } = {}) {
    this.persist = persist && typeof indexedDB !== 'undefined';
    this.db = null;
    this.inTx = false;
  }

  async init() {
    const initSqlJsModule = await import('sql.js');
    const initSqlJs = initSqlJsModule.default || initSqlJsModule;
    const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

    const SQL = await initSqlJs(
      isBrowser
        ? { locateFile: (file) => `./${file}` }
        : undefined
    );

    let savedBytes = null;
    if (this.persist) {
      try {
        savedBytes = await idbGet(IDB_KEY);
      } catch (_) {
        savedBytes = null;
      }
    }

    this.db = savedBytes ? new SQL.Database(new Uint8Array(savedBytes)) : new SQL.Database();
    this.db.run('PRAGMA foreign_keys = ON;');
  }

  async _save() {
    if (!this.persist || !this.db || this.inTx) return;
    const data = this.db.export();
    await idbSet(IDB_KEY, data);
  }

  async execute(sql) {
    this.db.run(sql);
    await this._save();
  }

  async run(sql, params = []) {
    this.db.run(sql, params);
    const changes = this.db.getRowsModified();
    await this._save();
    return { changes };
  }

  async query(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      if (params && params.length > 0) {
        stmt.bind(params);
      }
      const rows = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  async transaction(fn) {
    if (this.inTx) {
      return await fn();
    }
    this.inTx = true;
    this.db.run('BEGIN TRANSACTION;');
    try {
      const result = await fn();
      this.db.run('COMMIT;');
      this.inTx = false;
      await this._save();
      return result;
    } catch (err) {
      try {
        this.db.run('ROLLBACK;');
      } catch (_) {
        // ignore
      }
      this.inTx = false;
      throw err;
    }
  }

  async close() {
    if (this.db) {
      await this._save();
      this.db.close();
      this.db = null;
    }
  }
}

export async function createSqliteDriver(options = {}) {
  const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform && Capacitor.isNativePlatform();
  const driver = isNative && !options.forceSqlJs
    ? new CapacitorSqliteDriver()
    : new SqlJsDriver({ persist: options.persist ?? true });
  await driver.init();
  return driver;
}
