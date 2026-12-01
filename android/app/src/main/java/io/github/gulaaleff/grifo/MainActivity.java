package io.github.gulaaleff.grifo;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsetsController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;

/** Tela única: um WebView com o editor do Grifo (os mesmos arquivos do site). */
public class MainActivity extends Activity {

    static final String HOST = "appassets.androidplatform.net";
    static final String BASE = "https://" + HOST + "/";
    private static final int REQ_ARQUIVO = 41;

    private WebView web;
    private ValueCallback<Uri[]> escolha;
    private boolean carregado = false;
    private String pendente = null;
    private boolean pedirAtivacao = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.parseColor("#F6F4FB"));
        getWindow().setNavigationBarColor(Color.parseColor("#F6F4FB"));
        WindowInsetsController ctl = getWindow().getInsetsController();
        if (ctl != null) {
            ctl.setSystemBarsAppearance(
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        }

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#F6F4FB"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setUserAgentString(s.getUserAgentString() + " GrifoAndroid/1");

        web.addJavascriptInterface(new Ponte(this), "GrifoAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath();
                if (p == null || p.equals("/") || p.isEmpty()) p = "/index.html";
                try {
                    if (p.startsWith("/captura/")) {
                        File f = new File(Capturas.pasta(MainActivity.this), u.getLastPathSegment());
                        if (!f.getCanonicalPath().startsWith(Capturas.pasta(MainActivity.this).getCanonicalPath()) || !f.exists()) {
                            return naoEncontrado();
                        }
                        return new WebResourceResponse("image/png", null, new FileInputStream(f));
                    }
                    InputStream in = getAssets().open("www" + p);
                    String mime = mime(p);
                    return new WebResourceResponse(mime, mime.startsWith("image/png") ? null : "utf-8", in);
                } catch (IOException e) {
                    return naoEncontrado();
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                carregado = true;
                if (pendente != null) { entregar(pendente); pendente = null; }
                if (pedirAtivacao) { pedirAtivacao = false; web.evaluateJavascript("window.grifoAtivar && window.grifoAtivar()", null); }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (escolha != null) escolha.onReceiveValue(null);
                escolha = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("image/*");
                try {
                    startActivityForResult(Intent.createChooser(i, "Escolher imagem"), REQ_ARQUIVO);
                } catch (Exception e) {
                    escolha = null;
                    return false;
                }
                return true;
            }
        });

        web.loadUrl(BASE + "index.html");
        tratar(getIntent());
    }

    private static WebResourceResponse naoEncontrado() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".webmanifest") || p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        tratar(intent);
    }

    @SuppressWarnings("deprecation")
    private void tratar(Intent i) {
        if (i == null) return;
        String nome = null;
        if (Intent.ACTION_SEND.equals(i.getAction())) {
            Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) nome = Capturas.copiarDeUri(this, u);
            i.setAction(Intent.ACTION_MAIN);
        } else if (i.hasExtra("captura")) {
            nome = i.getStringExtra("captura");
            i.removeExtra("captura");
        } else if ("ativar".equals(i.getStringExtra("acao"))) {
            i.removeExtra("acao");
            if (carregado) web.evaluateJavascript("window.grifoAtivar && window.grifoAtivar()", null);
            else pedirAtivacao = true;
        }
        if (nome != null) {
            if (carregado) entregar(nome); else pendente = nome;
        }
    }

    private void entregar(String nome) {
        web.evaluateJavascript("window.grifoReceber && window.grifoReceber('captura/" + nome + "')", null);
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_ARQUIVO && escolha != null) {
            Uri[] r = (res == RESULT_OK && data != null && data.getData() != null) ? new Uri[]{data.getData()} : null;
            escolha.onReceiveValue(r);
            escolha = null;
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.grifoVoltar ? window.grifoVoltar() : false", v -> {
            if (!"true".equals(v)) MainActivity.super.onBackPressed();
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (carregado) web.evaluateJavascript("window.grifoRetomar && window.grifoRetomar()", null);
    }

    /** Esconde o Grifo e captura o que estava atrás dele. */
    void capturarPorTras() {
        runOnUiThread(() -> {
            moveTaskToBack(true);
            CapturaService s = CapturaService.instancia;
            if (s != null) s.capturar(700);
        });
    }
}
