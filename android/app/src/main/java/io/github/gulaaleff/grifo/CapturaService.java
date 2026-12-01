package io.github.gulaaleff.grifo;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.hardware.HardwareBuffer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.widget.ImageView;
import android.widget.Toast;

/**
 * Serviço de acessibilidade do Grifo: tira o print da tela (Android 11+)
 * e mostra o botão flutuante. Não lê o conteúdo das telas.
 */
public class CapturaService extends AccessibilityService {

    static volatile CapturaService instancia;

    private final Handler h = new Handler(Looper.getMainLooper());
    private WindowManager wm;
    private ImageView bolha;
    private WindowManager.LayoutParams lp;
    private boolean ocupado = false;
    private boolean grifoNaFrente = false;

    static boolean ativo() { return instancia != null; }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instancia = this;
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        atualizarBolha();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e == null || e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence pkg = e.getPackageName();
        if (pkg == null) return;
        String p = pkg.toString();
        if (p.equals("com.android.systemui") || p.contains("inputmethod") || p.contains("keyboard")) return;
        grifoNaFrente = p.equals(getPackageName());
        if (bolha != null && !ocupado) bolha.setVisibility(grifoNaFrente ? View.GONE : View.VISIBLE);
    }

    @Override
    public void onInterrupt() { }

    @Override
    public boolean onUnbind(Intent intent) {
        instancia = null;
        removerBolha();
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        instancia = null;
        removerBolha();
        super.onDestroy();
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private Rect tela() { return wm.getCurrentWindowMetrics().getBounds(); }

    void atualizarBolha() {
        h.post(() -> {
            if (Prefs.bolha(this)) mostrarBolha(); else removerBolha();
        });
    }

    private void mostrarBolha() {
        if (bolha != null || wm == null) return;
        final int tam = dp(56);
        ImageView v = new ImageView(this);
        v.setImageResource(R.drawable.ic_bolha);
        v.setBackgroundResource(R.drawable.bg_bolha);
        int pad = dp(13);
        v.setPadding(pad, pad, pad, pad);
        v.setElevation(dp(6));
        v.setContentDescription(getString(R.string.bolha_desc));

        lp = new WindowManager.LayoutParams(
                tam, tam,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        Rect r = tela();
        lp.x = Prefs.x(this, r.width() - tam - dp(8));
        lp.y = Prefs.y(this, r.height() * 2 / 5);

        v.setOnTouchListener(new View.OnTouchListener() {
            float rx, ry;
            int sx, sy;
            boolean moveu;

            @Override
            public boolean onTouch(View view, MotionEvent ev) {
                switch (ev.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        sx = lp.x; sy = lp.y; rx = ev.getRawX(); ry = ev.getRawY(); moveu = false;
                        view.animate().scaleX(0.9f).scaleY(0.9f).setDuration(100).start();
                        return true;
                    case MotionEvent.ACTION_MOVE: {
                        int nx = sx + Math.round(ev.getRawX() - rx);
                        int ny = sy + Math.round(ev.getRawY() - ry);
                        if (!moveu && (Math.abs(nx - sx) > dp(8) || Math.abs(ny - sy) > dp(8))) moveu = true;
                        if (moveu) { lp.x = nx; lp.y = ny; wm.updateViewLayout(bolha, lp); }
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                        view.animate().scaleX(1f).scaleY(1f).setDuration(140).start();
                        if (moveu) encostar(tam); else capturar(0);
                        return true;
                    case MotionEvent.ACTION_CANCEL:
                        view.animate().scaleX(1f).scaleY(1f).setDuration(140).start();
                        if (moveu) encostar(tam);
                        return true;
                }
                return false;
            }
        });

        bolha = v;
        try {
            wm.addView(v, lp);
            if (grifoNaFrente) v.setVisibility(View.GONE);
        } catch (Exception e) {
            bolha = null;
        }
    }

    private void encostar(int tam) {
        Rect r = tela();
        lp.x = (lp.x + tam / 2 < r.width() / 2) ? dp(8) : r.width() - tam - dp(8);
        lp.y = Math.max(dp(24), Math.min(lp.y, r.height() - tam - dp(24)));
        wm.updateViewLayout(bolha, lp);
        Prefs.salvarPosicao(this, lp.x, lp.y);
    }

    private void removerBolha() {
        if (bolha != null && wm != null) {
            try { wm.removeView(bolha); } catch (Exception ignored) { }
        }
        bolha = null;
    }

    /** Chamado pelo bloco das Configurações rápidas: fecha o painel e captura. */
    void capturarDoPainel() {
        if (Build.VERSION.SDK_INT >= 31) performGlobalAction(GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE);
        else performGlobalAction(GLOBAL_ACTION_BACK);
        capturar(750);
    }

    void capturar(long atraso) {
        h.post(() -> {
            if (ocupado) return;
            ocupado = true;
            if (bolha != null) bolha.setVisibility(View.INVISIBLE);
            h.postDelayed(this::tirarPrint, Math.max(atraso, 180));
        });
    }

    private void tirarPrint() {
        takeScreenshot(Display.DEFAULT_DISPLAY, getMainExecutor(), new TakeScreenshotCallback() {
            @Override
            public void onSuccess(ScreenshotResult r) {
                String nome = null;
                HardwareBuffer buf = r.getHardwareBuffer();
                try {
                    Bitmap hw = Bitmap.wrapHardwareBuffer(buf, r.getColorSpace());
                    if (hw != null) {
                        Bitmap sw = hw.copy(Bitmap.Config.ARGB_8888, false);
                        hw.recycle();
                        nome = Capturas.salvarBitmap(CapturaService.this, sw);
                        sw.recycle();
                    }
                } catch (Exception e) {
                    nome = null;
                } finally {
                    buf.close();
                }
                terminar();
                if (nome != null) abrirEditor(nome);
                else aviso("Não consegui salvar o print.");
            }

            @Override
            public void onFailure(int codigo) {
                terminar();
                aviso(codigo == ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT
                        ? "Espere um segundo entre um print e outro."
                        : "Não consegui capturar esta tela.");
            }
        });
    }

    private void terminar() {
        ocupado = false;
        if (bolha != null) bolha.setVisibility(grifoNaFrente ? View.GONE : View.VISIBLE);
    }

    private void abrirEditor(String nome) {
        Intent i = new Intent(this, MainActivity.class);
        i.putExtra("captura", nome);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(i);
    }

    private void aviso(String msg) {
        h.post(() -> Toast.makeText(this, msg, Toast.LENGTH_SHORT).show());
    }
}
