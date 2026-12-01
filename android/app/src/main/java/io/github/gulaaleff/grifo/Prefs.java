package io.github.gulaaleff.grifo;

import android.content.Context;
import android.content.SharedPreferences;

final class Prefs {

    private Prefs() { }

    private static SharedPreferences sp(Context c) {
        return c.getSharedPreferences("grifo", Context.MODE_PRIVATE);
    }

    static boolean bolha(Context c) { return sp(c).getBoolean("bolha", true); }

    static void setBolha(Context c, boolean v) { sp(c).edit().putBoolean("bolha", v).apply(); }

    static int x(Context c, int padrao) { return sp(c).getInt("bolha_x", padrao); }

    static int y(Context c, int padrao) { return sp(c).getInt("bolha_y", padrao); }

    static void salvarPosicao(Context c, int x, int y) {
        sp(c).edit().putInt("bolha_x", x).putInt("bolha_y", y).apply();
    }
}
