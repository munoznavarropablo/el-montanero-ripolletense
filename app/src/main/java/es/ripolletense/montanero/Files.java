package es.ripolletense.montanero;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Presta a otras apps un fichero de la carpeta "shared" de la cache (GPX a compartir, foto de la camara). */
public class Files extends ContentProvider {
    static final String AUTH = "es.ripolletense.montanero.files";

    static Uri uri(String name) {
        return new Uri.Builder().scheme("content").authority(AUTH).appendPath(name).build();
    }

    static File dir(android.content.Context c) {
        File d = new File(c.getCacheDir(), "shared");
        d.mkdirs();
        return d;
    }

    private File file(Uri u) throws FileNotFoundException {
        String n = u.getLastPathSegment();
        if (n == null || n.contains("/") || n.contains("..")) throw new FileNotFoundException();
        return new File(dir(getContext()), n);
    }

    @Override public boolean onCreate() { return true; }

    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.parseMode(mode));
    }

    @Override public Cursor query(Uri u, String[] proj, String s, String[] a, String o) {
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        try {
            File f = file(u);
            c.addRow(new Object[]{f.getName(), f.length()});
        } catch (FileNotFoundException ignored) { }
        return c;
    }

    @Override public String getType(Uri u) {
        String n = String.valueOf(u.getLastPathSegment());
        return n.endsWith(".gpx") ? "application/gpx+xml" : n.endsWith(".json") ? "application/json" : n.endsWith(".zip") ? "application/zip" : n.endsWith(".apk") ? "application/vnd.android.package-archive" : n.endsWith(".mp4") ? "video/mp4" : n.endsWith(".webm") ? "video/webm" : "image/jpeg";
    }

    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
