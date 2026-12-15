package com.shadowsdistant.gradienthealth;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.regex.Pattern;

/**
 * Progress photos, kept on the phone: noBackupFilesDir/photos/&lt;id&gt;.jpg and a small copy of each,
 * &lt;id&gt;.t.jpg (the page's src/photos.js names them: the day, the pose and when it was added).
 *
 * Where they are is the point. The folder is the app's own, which no other app can read; it's
 * storage, not cache, so neither Android nor the WebView ever sweeps it and it stays across
 * updates; and it's the no-backup folder, so Android's backups (cloud and phone to phone) never
 * hold a photo, on any Android version, whatever the backup rules say. Nothing here reaches the
 * network, and the saved state never holds a photo.
 *
 * The page hands each picture over as base64 (Bridge.photoSave) and reads it back the same way.
 * Only JPEGs are taken, ids are lowercase letters and digits, and every path is built here, so
 * nothing the page sends can name another file. Calls come on the bridge's thread and are quick
 * (a photo is a few hundred KB); they take turns on one lock.
 *
 * saveToGallery is the other way out of the app for a picture, and only when the person taps
 * Save: a post or a copy of a photo into the phone's shared Pictures, through MediaStore, which
 * needs no permission from Android 10.
 */
final class PhotoStore {
    static final String DIR = "photos";
    /** A photo is 1080 x 1440 at most (about 400 KB); these leave room and stop anything else. */
    static final int MAX_PHOTO_BYTES = 4 * 1024 * 1024;
    static final int MAX_THUMB_BYTES = 256 * 1024;
    static final int MAX_PHOTOS = 3000;
    /** What saveToGallery takes: a post is a PNG of 1080 x 1920 at most. */
    static final int MAX_SAVE_BYTES = 12 * 1024 * 1024;
    static final int GALLERY_MIN_SDK = 29; // Android 10: MediaStore takes a picture without a permission

    private static final Pattern ID = Pattern.compile("[0-9a-z]{8,32}");
    private static final Pattern SAVE_NAME = Pattern.compile("[A-Za-z0-9._-]{1,80}\\.(png|jpg)");
    private static final String FULL = ".jpg";
    private static final String THUMB = ".t.jpg";
    private static final Object LOCK = new Object();

    private PhotoStore() {
    }

    private static File dir(Context context) {
        return new File(context.getNoBackupFilesDir(), DIR);
    }

    static boolean validId(String id) {
        return id != null && ID.matcher(id).matches();
    }

    private static boolean isJpeg(byte[] data) {
        return data != null && data.length > 16 && (data[0] & 0xff) == 0xff && (data[1] & 0xff) == 0xd8 && (data[2] & 0xff) == 0xff;
    }

    private static byte[] decode(String b64, int max) {
        if (b64 == null || b64.isEmpty() || b64.length() > (max / 3 + 1) * 4 + 64) {
            return null;
        }
        try {
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            return data.length <= max ? data : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** Keeps a photo and its small copy. False for anything that isn't two JPEGs within the sizes. */
    static boolean save(Context context, String id, String fullB64, String thumbB64) {
        if (!validId(id)) {
            return false;
        }
        byte[] full = decode(fullB64, MAX_PHOTO_BYTES);
        byte[] thumb = decode(thumbB64, MAX_THUMB_BYTES);
        if (!isJpeg(full) || !isJpeg(thumb)) {
            return false;
        }
        synchronized (LOCK) {
            File dir = dir(context);
            if (!dir.isDirectory() && !dir.mkdirs()) {
                return false;
            }
            String[] names = dir.list();
            if (names != null && names.length >= MAX_PHOTOS * 2 && !new File(dir, id + FULL).exists()) {
                return false;
            }
            // The small copy first: a photo only counts once its picture is there (list reads those).
            if (!write(dir, id + THUMB, thumb) || !write(dir, id + FULL, full)) {
                //noinspection ResultOfMethodCallIgnored
                new File(dir, id + THUMB).delete();
                //noinspection ResultOfMethodCallIgnored
                new File(dir, id + FULL).delete();
                return false;
            }
            return true;
        }
    }

    /** Writes name whole or not at all: a temporary file, synced, then renamed over it. */
    private static boolean write(File dir, String name, byte[] data) {
        File tmp = new File(dir, name + ".tmp");
        FileOutputStream out = null;
        try {
            out = new FileOutputStream(tmp);
            out.write(data);
            out.flush();
            try {
                out.getFD().sync();
            } catch (IOException ignored) {
                // Still better to keep it than to fail.
            }
            out.close();
            out = null;
            return tmp.renameTo(new File(dir, name));
        } catch (Throwable t) {
            return false;
        } finally {
            if (out != null) {
                try {
                    out.close();
                } catch (IOException ignored) {
                }
            }
            if (tmp.exists()) {
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
            }
        }
    }

    /** A photo (or its small copy) as base64, or "" when there's none. */
    static String read(Context context, String id, boolean thumb) {
        if (!validId(id)) {
            return "";
        }
        synchronized (LOCK) {
            File file = new File(dir(context), id + (thumb ? THUMB : FULL));
            if (!file.isFile() || file.length() > MAX_PHOTO_BYTES) {
                return "";
            }
            InputStream in = null;
            try {
                in = new FileInputStream(file);
                ByteArrayOutputStream buffer = new ByteArrayOutputStream((int) file.length() + 16);
                byte[] chunk = new byte[64 * 1024];
                int n;
                while ((n = in.read(chunk)) != -1) {
                    buffer.write(chunk, 0, n);
                }
                return Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP);
            } catch (Throwable t) {
                return "";
            } finally {
                if (in != null) {
                    try {
                        in.close();
                    } catch (IOException ignored) {
                    }
                }
            }
        }
    }

    /** The ids of the photos kept, as a JSON array, in name order (which is by day). */
    static String list(Context context) {
        JSONArray out = new JSONArray();
        synchronized (LOCK) {
            String[] names = dir(context).list();
            if (names == null) {
                return "[]";
            }
            Arrays.sort(names);
            for (String name : names) {
                if (name.endsWith(FULL) && !name.endsWith(THUMB)) {
                    String id = name.substring(0, name.length() - FULL.length());
                    if (validId(id)) {
                        out.put(id);
                    }
                }
            }
        }
        return out.toString();
    }

    /** Deletes one photo, with its small copy. True when it's gone. */
    static boolean delete(Context context, String id) {
        if (!validId(id)) {
            return false;
        }
        synchronized (LOCK) {
            File dir = dir(context);
            File full = new File(dir, id + FULL);
            //noinspection ResultOfMethodCallIgnored
            new File(dir, id + THUMB).delete();
            return !full.exists() || full.delete();
        }
    }

    /** Deletes every photo (Delete all, and Reset everything). True when none is left. */
    static boolean clear(Context context) {
        synchronized (LOCK) {
            File dir = dir(context);
            File[] files = dir.listFiles();
            boolean ok = true;
            if (files != null) {
                for (File f : files) {
                    ok &= f.delete() || !f.exists();
                }
            }
            //noinspection ResultOfMethodCallIgnored
            dir.delete();
            return ok;
        }
    }

    // ---------------------------------------------------------------- saving a picture to the gallery

    static boolean canSaveToGallery() {
        return Build.VERSION.SDK_INT >= GALLERY_MIN_SDK;
    }

    /**
     * Puts a picture (a PNG or a JPEG, as base64) in the phone's Pictures/Gradient Health, where the
     * gallery shows it. Only what the person just tapped Save on comes here. False on Android 9 and
     * older (it would take the storage permission, which the app doesn't ask for), for anything
     * that isn't a picture, and when the phone can't keep it.
     */
    static boolean saveToGallery(Context context, String b64, String name) {
        if (!canSaveToGallery() || name == null || !SAVE_NAME.matcher(name).matches()) {
            return false;
        }
        byte[] data = decode(b64, MAX_SAVE_BYTES);
        boolean png = Bridge.isPng(data);
        if (!png && !isJpeg(data)) {
            return false;
        }
        if (png != name.endsWith(".png")) {
            return false;
        }
        return Api29.insert(context, data, name, png ? "image/png" : "image/jpeg");
    }

    /** MediaStore's scoped storage (Android 10), kept apart so older phones never load it. */
    private static final class Api29 {
        static boolean insert(Context context, byte[] data, String name, String type) {
            ContentResolver resolver = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            values.put(MediaStore.MediaColumns.MIME_TYPE, type);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Gradient Health");
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = null;
            OutputStream out = null;
            try {
                uri = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
                if (uri == null) {
                    return false;
                }
                out = resolver.openOutputStream(uri);
                if (out == null) {
                    throw new IOException("no stream");
                }
                out.write(data);
                out.flush();
                out.close();
                out = null;
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, done, null, null);
                return true;
            } catch (Throwable t) {
                if (uri != null) {
                    try {
                        resolver.delete(uri, null, null);
                    } catch (Throwable ignored) {
                    }
                }
                return false;
            } finally {
                if (out != null) {
                    try {
                        out.close();
                    } catch (IOException ignored) {
                    }
                }
            }
        }
    }
}
