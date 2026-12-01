package io.github.gulaaleff.grifo;

import android.content.Context;
import android.graphics.Bitmap;
import android.net.Uri;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Arquivos temporários das capturas, entregues ao editor por captura/NOME. */
final class Capturas {

    private Capturas() { }

    static File pasta(Context c) {
        File d = new File(c.getCacheDir(), "capturas");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    static void limpar(Context c) {
        File[] fs = pasta(c).listFiles();
        if (fs == null) return;
        long limite = System.currentTimeMillis() - 6L * 60 * 60 * 1000;
        for (File f : fs) if (f.lastModified() < limite) f.delete();
    }

    static String salvarBitmap(Context c, Bitmap b) throws IOException {
        limpar(c);
        String nome = "c" + System.currentTimeMillis() + ".png";
        try (FileOutputStream o = new FileOutputStream(new File(pasta(c), nome))) {
            b.compress(Bitmap.CompressFormat.PNG, 100, o);
        }
        return nome;
    }

    static String copiarDeUri(Context c, Uri u) {
        limpar(c);
        String nome = "c" + System.currentTimeMillis() + ".img";
        try (InputStream in = c.getContentResolver().openInputStream(u);
             OutputStream o = new FileOutputStream(new File(pasta(c), nome))) {
            if (in == null) return null;
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            return nome;
        } catch (Exception e) {
            return null;
        }
    }
}
