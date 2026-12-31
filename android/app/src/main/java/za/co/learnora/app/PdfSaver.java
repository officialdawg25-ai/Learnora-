package za.co.learnora.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Lets the web app save a PDF it made (a laboratory notebook), because an Android WebView ignores ordinary
 * downloads. It writes PDF files only, never reads anything, and needs no storage permission.
 */
final class PdfSaver {
    private static final int MAX_BASE64 = 60 * 1024 * 1024;
    private final Activity activity;

    PdfSaver(Activity activity) { this.activity = activity; }

    @JavascriptInterface
    public boolean savePdf(String base64, String name) {
        try {
            if (base64 == null || name == null || base64.length() > MAX_BASE64) return false;
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            if (data.length < 5 || data[0] != '%' || data[1] != 'P' || data[2] != 'D' || data[3] != 'F') return false;
            String safe = name.replaceAll("[^A-Za-z0-9._-]", "-");
            if (safe.length() > 90) safe = safe.substring(0, 86) + ".pdf";
            if (!safe.endsWith(".pdf")) safe = safe + ".pdf";
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? toDownloads(data, safe) : share(data, safe);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean toDownloads(byte[] data, String name) throws Exception {
        ContentResolver resolver = activity.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf");
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Learnora");
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) return false;
        try (OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) return false;
            out.write(data);
        }
        return true;
    }

    /** Before Android 10 the app has no permission-free way into Downloads, so the phone's own share sheet saves it. */
    private boolean share(byte[] data, String name) throws Exception {
        File file = new File(activity.getCacheDir(), name);
        try (FileOutputStream out = new FileOutputStream(file)) { out.write(data); }
        Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", file);
        Intent send = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        activity.runOnUiThread(() -> activity.startActivity(Intent.createChooser(send, name)));
        return true;
    }
}
