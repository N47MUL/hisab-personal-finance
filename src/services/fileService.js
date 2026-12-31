/**
 * Native Android + Web file export, share, and safety-backup service.
 * Uses @capacitor/filesystem and @capacitor/share on Android,
 * and standard Blob download + localStorage on Web.
 */

import { Capacitor } from '@capacitor/core';

const SAFETY_BACKUP_KEY = 'hisab_last_safety_backup';

export async function exportAndShareFile({ filename, content, mimeType = 'application/json', shareTitle = 'HISAB Export' }) {
  const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform && Capacitor.isNativePlatform();

  if (isNative) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');

    const result = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8
    });

    await Share.share({
      title: shareTitle,
      text: filename,
      url: result.uri,
      dialogTitle: shareTitle
    });
    return { shared: true, uri: result.uri };
  }

  // Web fallback: trigger file download
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { shared: false, downloaded: true };
}

export async function saveSafetyBackup(backupObj) {
  const json = JSON.stringify(backupObj);
  try {
    localStorage.setItem(SAFETY_BACKUP_KEY, json);
  } catch (_) {
    // Ignore quota errors on web
  }

  const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform && Capacitor.isNativePlatform();
  if (isNative) {
    try {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      await Filesystem.writeFile({
        path: 'hisab-safety-backup-latest.json',
        data: json,
        directory: Directory.Data,
        encoding: Encoding.UTF8
      });
    } catch (_) {
      // Non-fatal
    }
  }
}

export async function loadSafetyBackup() {
  const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform && Capacitor.isNativePlatform();
  if (isNative) {
    try {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      const res = await Filesystem.readFile({
        path: 'hisab-safety-backup-latest.json',
        directory: Directory.Data,
        encoding: Encoding.UTF8
      });
      if (res?.data) return JSON.parse(res.data);
    } catch (_) {
      // fallback to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(SAFETY_BACKUP_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}
