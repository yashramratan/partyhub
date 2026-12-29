package nl.partyhub.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.view.ContextThemeWrapper;

import androidx.annotation.NonNull;
import androidx.mediarouter.app.MediaRouteChooserDialog;
import androidx.mediarouter.app.MediaRouteControllerDialog;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.cast.framework.CastContext;
import com.google.android.gms.cast.framework.CastSession;
import com.google.android.gms.cast.framework.SessionManager;
import com.google.android.gms.cast.framework.SessionManagerListener;

import org.json.JSONObject;

import java.util.concurrent.Executors;

@CapacitorPlugin(name = "PartyCast")
public class PartyCastPlugin extends Plugin {
    public static final String CAST_NAMESPACE = "urn:x-cast:nl.partyhub.cast";
    private volatile CastContext castContext;
    private volatile String initError = null;

    private final SessionManagerListener<CastSession> sessionListener = new SessionManagerListener<CastSession>() {
        @Override
        public void onSessionStarted(@NonNull CastSession session, @NonNull String sessionId) {
            notifyState(true, session);
        }

        @Override
        public void onSessionResumed(@NonNull CastSession session, boolean wasSuspended) {
            notifyState(true, session);
        }

        @Override
        public void onSessionEnded(@NonNull CastSession session, int error) {
            notifyState(false, null);
        }

        @Override
        public void onSessionSuspended(@NonNull CastSession session, int reason) {
            notifyState(false, null);
        }

        @Override
        public void onSessionStarting(@NonNull CastSession session) {}

        @Override
        public void onSessionStartFailed(@NonNull CastSession session, int error) {
            notifyState(false, null);
        }

        @Override
        public void onSessionEnding(@NonNull CastSession session) {}

        @Override
        public void onSessionResuming(@NonNull CastSession session, @NonNull String sessionId) {}

        @Override
        public void onSessionResumeFailed(@NonNull CastSession session, int error) {
            notifyState(false, null);
        }
    };

    @Override
    public void load() {
        try {
            CastContext.getSharedInstance(getContext(), Executors.newSingleThreadExecutor())
                    .addOnSuccessListener(ctx -> getActivity().runOnUiThread(() -> {
                        castContext = ctx;
                        initError = null;
                        ctx.getSessionManager().addSessionManagerListener(sessionListener, CastSession.class);
                    }))
                    .addOnFailureListener(e -> {
                        castContext = null;
                        initError = e.getMessage();
                    });
        } catch (Exception e) {
            castContext = null;
            initError = e.getMessage();
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (castContext != null) {
            try {
                castContext.getSessionManager().removeSessionManagerListener(sessionListener, CastSession.class);
            } catch (Exception ignored) {}
        }
        super.handleOnDestroy();
    }

    private void notifyState(boolean connected, CastSession session) {
        JSObject ret = new JSObject();
        ret.put("connected", connected);
        if (session != null && session.getCastDevice() != null) {
            ret.put("deviceName", session.getCastDevice().getFriendlyName());
        }
        notifyListeners("castStateChanged", ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject ret = new JSObject();
            if (castContext == null) {
                ret.put("available", false);
                ret.put("connected", false);
                if (initError != null) {
                    ret.put("error", initError);
                }
                call.resolve(ret);
                return;
            }
            CastSession session = castContext.getSessionManager().getCurrentCastSession();
            boolean connected = session != null && session.isConnected();
            ret.put("available", true);
            ret.put("connected", connected);
            if (connected && session.getCastDevice() != null) {
                ret.put("deviceName", session.getCastDevice().getFriendlyName());
            }
            SharedPreferences prefs = getContext().getSharedPreferences(CastOptionsProvider.PREFS_NAME, Context.MODE_PRIVATE);
            ret.put("appId", prefs.getString(CastOptionsProvider.KEY_APP_ID, CastOptionsProvider.CAST_APP_ID));
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void openCastDialog(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (castContext == null) {
                call.reject(initError != null
                        ? "Google Cast fout: " + initError
                        : "Google Cast is niet beschikbaar op dit toestel.");
                return;
            }
            try {
                Context themedCtx = new ContextThemeWrapper(getActivity(), R.style.AppTheme);
                SessionManager sm = castContext.getSessionManager();
                CastSession session = sm.getCurrentCastSession();
                if (session != null && session.isConnected()) {
                    MediaRouteControllerDialog controller = new MediaRouteControllerDialog(themedCtx);
                    controller.show();
                } else {
                    MediaRouteChooserDialog chooser = new MediaRouteChooserDialog(themedCtx);
                    chooser.setRouteSelector(castContext.getMergedSelector());
                    chooser.show();
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("Kon Cast-dialoog niet openen: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void sendRoom(PluginCall call) {
        String roomCode = call.getString("roomCode", "");
        String serverUrl = call.getString("serverUrl", "");
        getActivity().runOnUiThread(() -> {
            if (castContext == null) {
                call.reject("Cast niet geïnitialiseerd.");
                return;
            }
            CastSession session = castContext.getSessionManager().getCurrentCastSession();
            if (session == null || !session.isConnected()) {
                call.reject("Geen actieve Cast-sessie.");
                return;
            }
            try {
                JSONObject payload = new JSONObject();
                payload.put("roomCode", roomCode);
                payload.put("serverUrl", serverUrl);
                session.sendMessage(CAST_NAMESPACE, payload.toString());
                call.resolve();
            } catch (Exception e) {
                call.reject("Fout bij verzenden naar Cast: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void setAppId(PluginCall call) {
        String appId = call.getString("appId", CastOptionsProvider.CAST_APP_ID);
        SharedPreferences prefs = getContext().getSharedPreferences(CastOptionsProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(CastOptionsProvider.KEY_APP_ID, appId != null ? appId.trim() : CastOptionsProvider.CAST_APP_ID).apply();
        call.resolve();
    }
}
