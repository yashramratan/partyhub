package nl.partyhub.app;

import android.content.Context;
import android.content.SharedPreferences;

import com.google.android.gms.cast.framework.CastOptions;
import com.google.android.gms.cast.framework.OptionsProvider;
import com.google.android.gms.cast.framework.SessionProvider;

import java.util.List;

public class CastOptionsProvider implements OptionsProvider {
    public static final String CAST_APP_ID = "47140D99";
    public static final String PREFS_NAME = "PartyHubCastPrefs";
    public static final String KEY_APP_ID = "cast_app_id";

    @Override
    public CastOptions getCastOptions(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String configured = prefs.getString(KEY_APP_ID, CAST_APP_ID);
        if (configured == null || configured.trim().isEmpty()) {
            configured = CAST_APP_ID;
        }
        return new CastOptions.Builder()
                .setReceiverApplicationId(configured.trim())
                .setEnableReconnectionService(true)
                .setResumeSavedSession(true)
                .build();
    }

    @Override
    public List<SessionProvider> getAdditionalSessionProviders(Context context) {
        return null;
    }
}
