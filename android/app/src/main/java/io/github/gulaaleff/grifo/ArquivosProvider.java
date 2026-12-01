package io.github.gulaaleff.grifo;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/** Entrega as imagens prontas (copiar/compartilhar) para outros apps, só leitura. */
public class ArquivosProvider extends ContentProvider {

    static File pasta(Context c) {
        File d = new File(c.getCacheDir(), "saida");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    static void limpar(Context c) {
        File[] fs = pasta(c).listFiles();
        if (fs == null) return;
        long limite = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
        for (File f : fs) if (f.lastModified() < limite) f.delete();
    }

    static Uri uri(Context c, File f) {
        return Uri.parse("content://" + c.getPackageName() + ".arquivos/" + f.getName());
    }

    private File arquivo(Uri u) throws FileNotFoundException {
        Context c = getContext();
        if (c == null || u.getLastPathSegment() == null) throw new FileNotFoundException();
        File base = pasta(c);
        File f = new File(base, u.getLastPathSegment());
        try {
            if (!f.getCanonicalPath().startsWith(base.getCanonicalPath() + File.separator)) throw new FileNotFoundException();
        } catch (IOException e) {
            throw new FileNotFoundException();
        }
        if (!f.exists()) throw new FileNotFoundException();
        return f;
    }

    @Override
    public boolean onCreate() { return true; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(arquivo(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public String getType(Uri uri) { return "image/png"; }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        File f;
        try { f = arquivo(uri); } catch (FileNotFoundException e) { return null; }
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        c.addRow(new Object[]{f.getName(), f.length()});
        return c;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) { return null; }

    @Override
    public int delete(Uri uri, String selection, String[] args) { return 0; }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] args) { return 0; }
}
