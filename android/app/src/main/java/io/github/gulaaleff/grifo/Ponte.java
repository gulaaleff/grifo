package io.github.gulaaleff.grifo;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Funções nativas que o editor (JavaScript) chama como window.GrifoAndroid.*. */
public class Ponte {

    private final MainActivity a;

    Ponte(MainActivity a) { this.a = a; }

    @JavascriptInterface
    public boolean servicoAtivo() { return CapturaService.ativo(); }

    @JavascriptInterface
    public void abrirAcessibilidade() {
        Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        a.startActivity(i);
    }

    @JavascriptInterface
    public void abrirAjustesDoApp() {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        a.startActivity(i);
    }

    @JavascriptInterface
    public boolean bolhaLigada() { return Prefs.bolha(a); }

    @JavascriptInterface
    public void setBolha(boolean ligada) {
        Prefs.setBolha(a, ligada);
        CapturaService s = CapturaService.instancia;
        if (s != null) s.atualizarBolha();
    }

    @JavascriptInterface
    public void capturarPorTras() { a.capturarPorTras(); }

    @JavascriptInterface
    public String versao() {
        try { return a.getPackageManager().getPackageInfo(a.getPackageName(), 0).versionName; }
        catch (Exception e) { return ""; }
    }

    /** Coloca a imagem na área de transferência. */
    @JavascriptInterface
    public boolean copiarImagem(String b64) {
        try {
            File f = gravar(b64, "grifo-copia-" + System.currentTimeMillis() + ".png");
            Uri u = ArquivosProvider.uri(a, f);
            ClipboardManager cm = (ClipboardManager) a.getSystemService(Context.CLIPBOARD_SERVICE);
            ClipData clip = ClipData.newUri(a.getContentResolver(), "Grifo", u);
            cm.setPrimaryClip(clip);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Salva em Imagens/Grifo. */
    @JavascriptInterface
    public boolean salvarImagem(String b64, String nome) {
        try {
            byte[] dados = Base64.decode(b64, Base64.DEFAULT);
            ContentResolver cr = a.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.Images.Media.DISPLAY_NAME, nome);
            v.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
            v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Grifo");
            v.put(MediaStore.Images.Media.IS_PENDING, 1);
            Uri u = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (u == null) return false;
            try (OutputStream o = cr.openOutputStream(u)) {
                if (o == null) return false;
                o.write(dados);
            }
            v.clear();
            v.put(MediaStore.Images.Media.IS_PENDING, 0);
            cr.update(u, v, null, null);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean compartilharImagem(String b64) {
        try {
            File f = gravar(b64, "grifo-" + System.currentTimeMillis() + ".png");
            Uri u = ArquivosProvider.uri(a, f);
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("image/png");
            i.putExtra(Intent.EXTRA_STREAM, u);
            i.setClipData(ClipData.newRawUri("Grifo", u));
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent c = Intent.createChooser(i, "Enviar imagem");
            c.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            a.startActivity(c);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Lê uma imagem copiada; devolve o nome do arquivo em captura/ ou "". */
    @JavascriptInterface
    public String lerImagemCopiada() {
        try {
            ClipboardManager cm = (ClipboardManager) a.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null || !cm.hasPrimaryClip()) return "";
            ClipData clip = cm.getPrimaryClip();
            if (clip == null) return "";
            ClipDescription d = clip.getDescription();
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri u = clip.getItemAt(i).getUri();
                if (u == null) continue;
                String tipo = a.getContentResolver().getType(u);
                if ((tipo != null && tipo.startsWith("image/")) || (d != null && d.hasMimeType("image/*"))) {
                    String nome = Capturas.copiarDeUri(a, u);
                    if (nome != null) return nome;
                }
            }
        } catch (Exception ignored) { }
        return "";
    }

    private File gravar(String b64, String nome) throws IOException {
        byte[] dados = Base64.decode(b64, Base64.DEFAULT);
        File pasta = ArquivosProvider.pasta(a);
        ArquivosProvider.limpar(a);
        File f = new File(pasta, nome);
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(dados); }
        return f;
    }
}
