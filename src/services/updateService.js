/**
 * HISAB In-App Update Service
 * - Checks GitHub Releases API (with raw version.json fallback) silently in the background.
 * - Never blocks offline startup.
 * - Prompts user with "Not Now" / "Update Now".
 * - On Android, downloads the ABI-matched APK via native HisabUpdater plugin with live progress
 *   and triggers Android's native Package Installer prompt.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { escHtml, openModal, closeModal, showToast } from '../ui/components.js';

export const APP_VERSION = '1.0.3';
const GITHUB_OWNER = 'N47MUL';
const GITHUB_REPO = 'hisab-personal-finance';
const RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const VERSION_JSON_URL = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/version.json`;

const HisabUpdater = registerPlugin('HisabUpdater');

/**
 * Compare two semver strings (e.g. "v1.0.2" vs "1.0.1").
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareVersions(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

/**
 * Pick the best matching APK asset for the device ABI, preferring signed release over debug.
 */
export function pickApkAsset(assets = [], deviceAbi = 'arm64-v8a') {
  const apks = assets.filter((a) => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk'));
  if (apks.length === 0) return null;

  const abiLower = String(deviceAbi || 'arm64-v8a').toLowerCase();
  const abiMatches = apks.filter((a) => a.name.toLowerCase().includes(abiLower));
  const pool = abiMatches.length > 0 ? abiMatches : apks;

  const releaseApk = pool.find((a) => a.name.toLowerCase().includes('release'));
  return releaseApk || pool[0];
}

function formatMB(bytes) {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function fetchJsonWithTimeout(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getInstalledInfo() {
  const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform && Capacitor.isNativePlatform();
  if (isNative) {
    try {
      const info = await HisabUpdater.getDeviceInfo();
      return {
        version: info.versionName || APP_VERSION,
        abi: info.abi || 'arm64-v8a',
        isNative: true
      };
    } catch (_) {
      return { version: APP_VERSION, abi: 'arm64-v8a', isNative: true };
    }
  }
  return { version: APP_VERSION, abi: 'arm64-v8a', isNative: false };
}

/**
 * Check GitHub Releases for a newer HISAB APK version.
 * Never throws on offline/network errors unless `throwOnError` is true.
 */
export async function checkForAppUpdate({ throwOnError = false } = {}) {
  try {
    const installed = await getInstalledInfo();
    let latestVersion = null;
    let releaseNotes = '';
    let releasePageUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
    let downloadUrl = null;
    let apkSize = 0;

    try {
      const rel = await fetchJsonWithTimeout(RELEASES_API_URL, 6500);
      latestVersion = String(rel.tag_name || '').replace(/^v/i, '');
      releaseNotes = rel.body || '';
      releasePageUrl = rel.html_url || releasePageUrl;
      const asset = pickApkAsset(rel.assets || [], installed.abi);
      if (asset) {
        downloadUrl = asset.browser_download_url;
        apkSize = Number(asset.size || 0);
      }
    } catch (apiErr) {
      // Fallback to raw version.json on GitHub main branch
      const meta = await fetchJsonWithTimeout(VERSION_JSON_URL, 5000);
      latestVersion = String(meta.version || '').replace(/^v/i, '');
      releaseNotes = meta.notes || '';
      releasePageUrl = meta.releaseUrl || releasePageUrl;
      downloadUrl = meta.apkUrl || releasePageUrl;
      if (!latestVersion) throw apiErr;
    }

    const available = Boolean(latestVersion && compareVersions(latestVersion, installed.version) > 0);
    return {
      available,
      currentVersion: installed.version,
      latestVersion,
      releaseNotes,
      releasePageUrl,
      downloadUrl: downloadUrl || releasePageUrl,
      apkSize,
      isNative: installed.isNative
    };
  } catch (err) {
    if (throwOnError) throw err;
    return { available: false, error: err?.message || 'Offline' };
  }
}

/**
 * Show the "Update Available" modal with "Not Now" and "Update Now" buttons.
 */
export function showUpdatePromptModal(info, t) {
  const sizeLabel = info.apkSize ? ` (${formatMB(info.apkSize)})` : '';
  const notesSnippet = info.releaseNotes
    ? info.releaseNotes.replace(/[#*`]/g, '').trim().slice(0, 320)
    : '';

  openModal({
    title: t('updateAvailableTitle'),
    contentHtml: `
      <div id="upd-prompt-view" class="form-stack">
        <div class="stat-card">
          <span class="stat-label">${escHtml(t('version'))}</span>
          <span class="stat-value num text-primary">v${escHtml(info.currentVersion)} → v${escHtml(info.latestVersion)}${escHtml(sizeLabel)}</span>
        </div>
        ${notesSnippet ? `<p style="margin:0;font-size:13px;color:var(--text-secondary);white-space:pre-line;">${escHtml(notesSnippet)}</p>` : ''}
        <div class="grid-2" style="margin-top:6px;">
          <button type="button" class="btn btn-secondary" id="upd-not-now">${escHtml(t('notNow'))}</button>
          <button type="button" class="btn btn-primary" id="upd-now">${escHtml(t('updateNow'))}</button>
        </div>
      </div>

      <div id="upd-progress-view" class="form-stack" style="display:none;">
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;">
          <span id="upd-status-text">${escHtml(t('downloadingUpdate'))}</span>
          <span id="upd-pct" class="num">0%</span>
        </div>
        <div class="progress-track" style="height:10px;">
          <div id="upd-bar" class="progress-fill" style="width:0%;transition:width 0.15s linear;"></div>
        </div>
        <div id="upd-bytes" class="text-muted num" style="font-size:12px;"></div>
        <div id="upd-perm-box" style="display:none;" class="form-stack">
          <div class="form-hint">${escHtml(t('allowUnknownAppsHint'))}</div>
          <button type="button" class="btn btn-primary btn-block" id="upd-install-btn">${escHtml(t('installUpdate'))}</button>
        </div>
      </div>
    `,
    onMount: (body) => {
      body.querySelector('#upd-not-now').onclick = () => closeModal();

      body.querySelector('#upd-now').onclick = async () => {
        if (!info.isNative || !info.downloadUrl.toLowerCase().endsWith('.apk')) {
          window.open(info.downloadUrl || info.releasePageUrl, '_blank', 'noopener');
          closeModal();
          return;
        }

        body.querySelector('#upd-prompt-view').style.display = 'none';
        body.querySelector('#upd-progress-view').style.display = 'flex';

        const pctEl = body.querySelector('#upd-pct');
        const barEl = body.querySelector('#upd-bar');
        const bytesEl = body.querySelector('#upd-bytes');
        const statusEl = body.querySelector('#upd-status-text');
        const permBox = body.querySelector('#upd-perm-box');

        let progressListener = null;
        try {
          progressListener = await HisabUpdater.addListener('downloadProgress', (ev) => {
            const p = typeof ev.progress === 'number' && ev.progress >= 0 ? ev.progress : 0;
            pctEl.textContent = `${p}%`;
            barEl.style.width = `${p}%`;
            if (ev.totalBytes > 0) {
              bytesEl.textContent = `${formatMB(ev.downloadedBytes)} / ${formatMB(ev.totalBytes)}`;
            } else if (ev.downloadedBytes > 0) {
              bytesEl.textContent = formatMB(ev.downloadedBytes);
            }
          });

          const res = await HisabUpdater.downloadAndInstall({ url: info.downloadUrl });
          if (progressListener) progressListener.remove();

          if (res?.status === 'permission_required') {
            statusEl.textContent = t('downloadComplete');
            pctEl.textContent = '100%';
            barEl.style.width = '100%';
            permBox.style.display = 'flex';
            body.querySelector('#upd-install-btn').onclick = async () => {
              try {
                const retry = await HisabUpdater.installDownloaded();
                if (retry?.status === 'installing') closeModal();
              } catch (e) {
                showToast(e?.message || t('updateFailed'), 'error');
              }
            };
          } else {
            closeModal();
          }
        } catch (err) {
          if (progressListener) progressListener.remove();
          showToast(err?.message || t('updateFailed'), 'error', 4000);
          closeModal();
        }
      };
    }
  });
}
