package com.hisab.personalfinance;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "HisabUpdater")
public class HisabUpdaterPlugin extends Plugin {
    private static final String UPDATE_DIR = "updates";
    private static final String UPDATE_FILENAME = "hisab-update.apk";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo pInfo = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            String versionName = pInfo.versionName != null ? pInfo.versionName : "1.0.0";
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? pInfo.getLongVersionCode()
                    : pInfo.versionCode;

            JSArray abis = new JSArray();
            String primaryAbi = "arm64-v8a";
            if (Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0) {
                primaryAbi = Build.SUPPORTED_ABIS[0];
                for (String abi : Build.SUPPORTED_ABIS) {
                    abis.put(abi);
                }
            }

            JSObject ret = new JSObject();
            ret.put("versionName", versionName);
            ret.put("versionCode", versionCode);
            ret.put("abi", primaryAbi);
            ret.put("supportedAbis", abis);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to read device info: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("url");
        if (downloadUrl == null || downloadUrl.trim().isEmpty()) {
            call.reject("Download URL is required");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File dir = new File(getContext().getCacheDir(), UPDATE_DIR);
                if (!dir.exists()) {
                    dir.mkdirs();
                }
                File apkFile = new File(dir, UPDATE_FILENAME);
                if (apkFile.exists()) {
                    apkFile.delete();
                }

                // Follow up to 5 HTTP redirects (GitHub Releases redirects to objects.githubusercontent.com)
                String currentUrl = downloadUrl;
                int redirects = 0;
                while (redirects < 5) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "HISAB-Android-Updater");
                    conn.connect();

                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (location == null) {
                            throw new Exception("Redirect location missing");
                        }
                        currentUrl = location;
                        redirects++;
                    } else if (code >= 200 && code < 300) {
                        break;
                    } else {
                        throw new Exception("Download failed with HTTP " + code);
                    }
                }

                long totalBytes = conn.getContentLengthLong();
                long downloadedBytes = 0;
                int lastPercent = -1;
                long lastNotifyTime = 0;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(apkFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloadedBytes += read;
                        long now = System.currentTimeMillis();
                        int percent = totalBytes > 0
                                ? (int) Math.min(100, (downloadedBytes * 100L) / totalBytes)
                                : -1;
                        if (percent != lastPercent && (now - lastNotifyTime >= 150 || percent == 100)) {
                            lastPercent = percent;
                            lastNotifyTime = now;
                            JSObject progressObj = new JSObject();
                            progressObj.put("progress", percent);
                            progressObj.put("downloadedBytes", downloadedBytes);
                            progressObj.put("totalBytes", totalBytes);
                            notifyListeners("downloadProgress", progressObj);
                        }
                    }
                    out.flush();
                }

                if (apkFile.length() < 100 * 1024) {
                    apkFile.delete();
                    call.reject("Downloaded file appears invalid or incomplete.");
                    return;
                }

                JSObject result = launchInstaller(apkFile);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Update download failed: " + e.getMessage(), e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installDownloaded(PluginCall call) {
        try {
            File apkFile = new File(new File(getContext().getCacheDir(), UPDATE_DIR), UPDATE_FILENAME);
            if (!apkFile.exists()) {
                call.reject("No downloaded update APK found.");
                return;
            }
            JSObject result = launchInstaller(apkFile);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Failed to launch installer: " + e.getMessage(), e);
        }
    }

    private JSObject launchInstaller(File apkFile) {
        Context ctx = getContext();
        JSObject ret = new JSObject();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            PackageManager pm = ctx.getPackageManager();
            if (!pm.canRequestPackageInstalls()) {
                Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + ctx.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);
                ret.put("status", "permission_required");
                return ret;
            }
        }

        Uri apkUri = FileProvider.getUriForFile(
                ctx,
                ctx.getPackageName() + ".fileprovider",
                apkFile
        );

        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(installIntent);

        ret.put("status", "installing");
        return ret;
    }
}
