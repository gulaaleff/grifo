package io.github.gulaaleff.grifo;

import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** Bloco "Grifo" nas Configurações rápidas: um toque tira o print. */
public class GrifoTile extends TileService {

    @Override
    public void onStartListening() {
        super.onStartListening();
        Tile t = getQsTile();
        if (t == null) return;
        t.setState(Tile.STATE_INACTIVE);
        t.setLabel(getString(R.string.tile_nome));
        t.setSubtitle(CapturaService.ativo() ? getString(R.string.tile_capturar) : getString(R.string.tile_ativar));
        t.updateTile();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onClick() {
        super.onClick();
        CapturaService s = CapturaService.instancia;
        if (s != null) {
            s.capturarDoPainel();
            return;
        }
        Intent i = new Intent(this, MainActivity.class);
        i.putExtra("acao", "ativar");
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (Build.VERSION.SDK_INT >= 34) {
            PendingIntent pi = PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            startActivityAndCollapse(pi);
        } else {
            startActivityAndCollapse(i);
        }
    }
}
