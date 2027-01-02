package com.shadowsdistant.gradienthealth;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.lang.ref.WeakReference;
import java.util.HashMap;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Hosts the single-file web app (assets/index.html) in a full-window WebView.
 *
 * The page is served from https://appassets.androidplatform.net/index.html by
 * {@link AppWebViewClient#shouldInterceptRequest}, which gives it a stable secure origin
 * (localStorage, fetch to https://api.anthropic.com) without file:// access. The page talks
 * back through window.AndroidBridge ({@link Bridge}); Java talks to the page only through
 * {@link #callJs}/{@link #evalJs}, which call optional hooks on window.__gh.
 */
public final class MainActivity extends Activity {
    static final String APP_HOST = "appassets.androidplatform.net";
    static final String APP_URL = "https://" + APP_HOST + "/index.html";
    static final int REQUEST_HEALTH_PERMISSIONS = 4201;
    static final int REQUEST_CAMERA = 4202;
    static final int REQUEST_ACTIVITY_PERMISSIONS = 4203;
    static final int REQUEST_NOTIFY_PERMISSION = 4204;
    static final int REQUEST_HEART_PERMISSIONS = 4205; // [hr]
    /** A camera request from the page, waiting on the runtime permission dialog. */
    private PermissionRequest pendingCamera;
    // Progress photos: a picture being picked from the gallery for the page's file input
    // (AppChromeClient.onShowFileChooser), until the picker answers.
    static final int REQUEST_PICK_IMAGE = 4231;
    private ValueCallback<Uri[]> pendingPick;
    static final String CLAUDE_PACKAGE = "com.anthropic.claude";
    /** The activity notification's tap: opens the app, and the page gets the route "activity". */
    static final String ACTION_OPEN_ACTIVITY = "com.shadowsdistant.gradienthealth.OPEN_ACTIVITY";
    /** Plan links: longer ones aren't passed on. */
    private static final int MAX_LINK = 64 * 1024;

    // The activity showing the page, for services and jobs with news for it (see live()).
    private static volatile WeakReference<MainActivity> current = new WeakReference<MainActivity>(null);
    private static volatile boolean front;
    /** A plan link the app was opened with, until the page takes it (pendingLink) or gets it (onLink). */
    private final AtomicReference<String> pendingLink = new AtomicReference<String>();
    /** A notification tapped (Notifier.tapFrom), until the page takes it (notifyTap) or gets it (onNotifyTap). */
    private final AtomicReference<String> pendingTap = new AtomicReference<String>();
    private volatile String lastBackgroundJson;
    private long backgroundCheckedAt;
    // The activity permission request in flight: when it went out, and what Android would explain then.
    private long actRequestAt;
    private boolean[] actRationale;
    // The same for the notification permission (asked when notifications are turned on).
    private long notifyRequestAt;
    private boolean[] notifyRationale;

    private static final String ACTION_VIEW_PERMISSION_USAGE =
            "android.intent.action.VIEW_PERMISSION_USAGE";
    private static final String BRIDGE_NAME = "AndroidBridge";

    // Keep in sync with res/values*/colors.xml (window_bg) and the web app's themes.
    private static final int COLOR_DARK = 0xFF0B0C10;
    private static final int COLOR_LIGHT = 0xFFF1F2F6;
    private static final int FLAG_LIGHT_STATUS_BAR = 0x2000;   // View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
    private static final int FLAG_LIGHT_NAVIGATION_BAR = 0x10; // View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

    /** If the page has not answered the back button within this time, act as if it declined. */
    private static final long BACK_TIMEOUT_MS = 2000;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    // Scroll diagnostics, the Android side: the window's frame timings, each touch's lateness and
    // the WebView trace recordings (Bridge.diag*, Bridge.trace*).
    private final Diagnostics diagnostics = new Diagnostics(this);

    // UI-thread state.
    private FrameLayout root;
    private WebView webView;
    private Bridge bridge;
    private boolean pageLoaded;
    /**
     * True while the WebView shows the app's own page (https://appassets.androidplatform.net). Set
     * on the UI thread as each page starts and as its address changes; Bridge reads it on its own
     * thread before anything that reads or changes data, or reaches the network or another app.
     */
    private volatile boolean pageTrusted;
    private String pendingRoute;
    private volatile boolean destroyed;
    private int rendererCrashes;
    private long firstRendererCrashAt;
    // Last system-bar insets in CSS pixels, as JSON, for the page to read (see Bridge.insets()).
    private volatile String insetsJson = "{\"top\":0,\"bottom\":0,\"left\":0,\"right\":0,\"keyboard\":false}";
    private int imeBottomPx;
    // The page's own theme once it has reported one (it can differ from the system's).
    private Boolean pageDark;
    private boolean statusOverDark; // the page is set back under a tall sheet (setStatusOverDark)

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        root = new FrameLayout(this);
        enableEdgeToEdge();
        applyTheme(getResources().getConfiguration());
        setContentView(root);
        listenForInsets();
        registerBackCallback();

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            try {
                WebView.setWebContentsDebuggingEnabled(true);
            } catch (Throwable ignored) {
                // No WebView provider; createWebView() reports it.
            }
        }

        bridge = new Bridge(this);
        current = new WeakReference<MainActivity>(this);
        LiveService.stop(this); // [live] a page just starting has no workout open: no notification of one is left
        diagnostics.start(getWindow());
        diagnostics.traceDone(); // a recording the last run left half read
        String url = APP_URL;
        Intent intent = getIntent();
        if (isPrivacyIntent(intent)) {
            url = APP_URL + "#privacy"; // the page opens it as it starts (only once)
        }
        String link = linkFrom(intent);
        if (link != null) {
            pendingLink.set(link); // the page asks for it (pendingLink) or gets it once loaded (onLink)
        }
        // [share target] Text the app was started with from another app's Share, the same way. Not
        // when the activity is made again or reopened from Recents (Android hands back the same
        // intent then, and the plan would open a second time).
        String shared = savedInstanceState == null && intent != null
                && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0 ? sharedFrom(intent) : null;
        if (shared != null) {
            pendingLink.set(shared);
        }
        if (isOpenActivityIntent(intent)) {
            pendingRoute = "activity";
        }
        // A tap the app was started from, the same way (notifyTap(), or onNotifyTap once loaded). Not
        // when the activity is made again, or reopened from Recents: Android hands back the same
        // intent then, and the page would go to that screen a second time.
        String tap = savedInstanceState == null && intent != null
                && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0 ? Notifier.tapFrom(intent) : null;
        if (tap != null) {
            pendingTap.set(tap);
        }
        // A home-screen widget's tap (Widgets): Today, or straight into today's workout.
        Widgets.opened(this, intent, savedInstanceState == null && intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0);
        createWebView(url);
    }

    /** The activity showing the page, if there is one: for services and jobs with news for the page. */
    static MainActivity live() {
        MainActivity a = current.get();
        return a == null || a.destroyed ? null : a;
    }

    /** The same, only while the app is in front. */
    static MainActivity inFront() {
        return front ? live() : null;
    }

    private void createWebView(String url) {
        WebView wv = null;
        try {
            wv = new WebView(this);
            WebSettings s = wv.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setDatabaseEnabled(true);
            s.setMediaPlaybackRequiresUserGesture(false);
            s.setTextZoom(textZoomFor(getResources().getConfiguration()));
            // The page never zooms (pinch or double tap) and shows no zoom buttons: an app's screens
            // follow the phone's font size instead (setTextZoom above). The route map zooms itself.
            s.setSupportZoom(false);
            s.setBuiltInZoomControls(false);
            s.setDisplayZoomControls(false);
            s.setAllowFileAccess(false);
            s.setAllowContentAccess(false);
            // One page in one window: no pop-ups (window.open stays a navigation, which
            // handleNavigation sends to the browser), and nothing over http on the https page.
            s.setSupportMultipleWindows(false);
            s.setJavaScriptCanOpenWindowsAutomatically(false);
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            wv.setBackgroundColor(currentBackground());
            wv.setWebViewClient(new AppWebViewClient());
            // A WebChromeClient is needed for alert()/confirm()/prompt() dialogs to show at all, and
            // for the barcode scanner's camera.
            wv.setWebChromeClient(new AppChromeClient());
            wv.addJavascriptInterface(bridge, BRIDGE_NAME);
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            lp.bottomMargin = imeBottomPx;
            root.addView(wv, lp);
            webView = wv;
            pageLoaded = false;
            // Trusted from the start, so the page's first bridge calls (load, as it boots) never
            // race onPageStarted; the WebViewClient keeps it in step from here on.
            pageTrusted = isAppHost(Uri.parse(url));
            wv.loadUrl(url);
        } catch (Throwable t) {
            // Android System WebView missing, disabled or mid-update: explain instead of crashing.
            webView = null;
            if (wv != null) {
                try {
                    root.removeView(wv);
                    wv.destroy();
                } catch (Throwable ignored) {
                }
            }
            showMessage("Gradient Health needs Android System WebView.\n\n"
                    + "Update or enable it in the Play Store, then reopen the app.");
        }
    }

    /**
     * Text follows the phone's font size setting, capped so the layout holds up: 85% to 130%.
     */
    static int textZoomFor(Configuration c) {
        float scale = c == null || c.fontScale <= 0 ? 1f : c.fontScale;
        return Math.round(Math.max(0.85f, Math.min(1.3f, scale)) * 100f);
    }

    private void showMessage(String message) {
        try {
            TextView tv = new TextView(this);
            tv.setText(message);
            tv.setTextSize(16);
            tv.setGravity(Gravity.CENTER);
            tv.setTextColor(isDarkMode() ? 0xFFE8E9EE : 0xFF1B1D24);
            int pad = (int) (32 * getResources().getDisplayMetrics().density);
            tv.setPadding(pad, pad, pad, pad);
            root.removeAllViews();
            root.addView(tv, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        } catch (Throwable ignored) {
            // Nothing else we can do.
        }
    }

    // ---------------------------------------------------------------- lifecycle

    @Override
    protected void onResume() {
        super.onResume();
        front = true;
        PhotoLock.back(this);
        WebView wv = webView;
        if (wv != null) {
            try {
                wv.onResume();
            } catch (Throwable ignored) {
            }
        }
        callJs(jsCall("onResume", ""));
        // An activity recording whose service Android stopped records again now the app is in front.
        ActivityService.pageResumed(this);
        // Background sync: scheduled while it can run (permissions can change in Health Connect).
        long now = SystemClock.elapsedRealtime();
        if (backgroundCheckedAt == 0L || now - backgroundCheckedAt > 5 * 60000L) {
            backgroundCheckedAt = now;
            HealthSync.updateLater(this);
        }
    }

    @Override
    protected void onPause() {
        front = false;
        PhotoLock.left();
        // WebView.onPause() pauses animations/geolocation only. JS timers keep running on
        // purpose (no pauseTimers()): a workout in progress must keep counting in the background.
        // The page is told, so it stops background work like the 15-minute health sync.
        callJs(jsCall("onPause", ""));
        WebView wv = webView;
        if (wv != null) {
            try {
                wv.onPause();
            } catch (Throwable ignored) {
            }
        }
        super.onPause();
    }

    private LlmClient llm;

    /** The native engine's client (it binds LlmService on first use). */
    synchronized LlmClient llm() {
        if (llm == null) {
            llm = new LlmClient(this);
        }
        return llm;
    }

    /**
     * The phone is short of memory: the page decides what to let go (an idle model), and the
     * native engine frees its model at once when it's critical.
     */
    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        callJs(jsCall("onMemoryLow", String.valueOf(level)));
        if (level >= TRIM_MEMORY_COMPLETE || level == TRIM_MEMORY_RUNNING_CRITICAL) {
            LlmClient c = llm;
            if (c != null) {
                c.unload();
            }
        }
    }

    @Override
    protected void onDestroy() {
        diagnostics.stop(getWindow());
        LlmClient c = llm;
        if (c != null) {
            c.release();
        }
        destroyed = true;
        LiveService.stop(this); // [live] the workout's notification and voice go with the page
        HeartRate.pageGone(this); // [hr] and so does a workout's heart rate (a recording's goes on)
        if (current.get() == this) {
            current = new WeakReference<MainActivity>(null);
            front = false;
        }
        mainHandler.removeCallbacksAndMessages(null);
        WebView wv = webView;
        webView = null;
        if (wv != null) {
            try {
                root.removeView(wv);
                wv.removeJavascriptInterface(BRIDGE_NAME);
                wv.destroy();
            } catch (Throwable ignored) {
            }
        }
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (isPrivacyIntent(intent)) {
            openRoute("privacy");
        }
        if (isOpenActivityIntent(intent)) {
            openRoute("activity");
        }
        String link = linkFrom(intent);
        if (link != null) {
            if (pageLoaded && webView != null) {
                deliverLink(link);
            } else {
                pendingLink.set(link);
            }
        }
        // [share target] Text shared to the running app.
        String shared = sharedFrom(intent);
        if (shared != null) {
            if (pageLoaded && webView != null) {
                deliverLink(shared);
            } else {
                pendingLink.set(shared);
            }
        }
        String tap = Notifier.tapFrom(intent);
        if (tap != null) {
            if (pageLoaded && webView != null) {
                deliverTap(tap);
            } else {
                pendingTap.set(tap);
            }
        }
        Widgets.opened(this, intent, true); // a home-screen widget's tap
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (webView != null) {
            webView.getSettings().setTextZoom(textZoomFor(newConfig));
        }
        boolean dark = isDark(newConfig);
        if (pageDark == null) {
            applyBarAppearance(dark);
        }
        // The page answers with setSystemBars() once it has picked its theme.
        callJs(jsCall("setTheme", jsString(dark ? "dark" : "light")));
    }

    /**
     * Back is offered to the page first: window.__gh.back() returns true if it handled it (closed a
     * sheet, went up a level). Otherwise the app goes to the background. It never finishes, so a
     * running workout (timers, keep-awake) survives. (Deprecated in API 33, but still what runs for
     * apps that don't opt in to OnBackInvokedCallback, and it works on every supported version.)
     */
    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleBack();
    }

    private void registerBackCallback() {
        if (Build.VERSION.SDK_INT >= 33) {
            Api33.registerBack(this);
        }
    }

    void handleBack() {
        final boolean[] answered = {false};
        final Runnable fallback = new Runnable() {
            @Override
            public void run() {
                if (answered[0]) {
                    return;
                }
                answered[0] = true;
                sendToBackground();
            }
        };
        mainHandler.postDelayed(fallback, BACK_TIMEOUT_MS);
        evalJs("(window.__gh&&window.__gh.back)?window.__gh.back():false",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (answered[0]) {
                            return;
                        }
                        answered[0] = true;
                        mainHandler.removeCallbacks(fallback);
                        if (!"true".equals(value)) {
                            sendToBackground();
                        }
                    }
                });
    }

    private void sendToBackground() {
        try {
            moveTaskToBack(true);
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_HEALTH_PERMISSIONS) {
            notifyHealthPermissions();
        } else if (requestCode == REQUEST_ACTIVITY_PERMISSIONS) {
            ActivityPermissions.onResult(this, permissions, grantResults, actRationale,
                    SystemClock.elapsedRealtime() - actRequestAt);
            actRationale = null;
            notifyActivityPermissions();
        } else if (requestCode == REQUEST_NOTIFY_PERMISSION) {
            ActivityPermissions.onResult(this, permissions, grantResults, notifyRationale,
                    SystemClock.elapsedRealtime() - notifyRequestAt);
            notifyRationale = null;
            notifyPermissionAnswer();
        } else if (requestCode == REQUEST_HEART_PERMISSIONS) { // [hr]
            ActivityPermissions.onResult(this, permissions, grantResults, heartRationale,
                    SystemClock.elapsedRealtime() - heartRequestAt);
            heartRationale = null;
            HeartRate.changed(this);
        } else if (requestCode == REQUEST_CAMERA) {
            PermissionRequest request = pendingCamera;
            pendingCamera = null;
            if (request != null) {
                boolean ok = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
                try {
                    if (ok) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        request.deny();
                    }
                } catch (Throwable ignored) {
                }
            }
        }
    }

    /** The gallery's answer for the page's file input: the one picture picked, or nothing. */
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PhotoLock.REQUEST_CONFIRM) {
            PhotoLock.answer(this, resultCode == RESULT_OK);
            return;
        }
        if (requestCode != REQUEST_PICK_IMAGE) {
            return;
        }
        ValueCallback<Uri[]> callback = pendingPick;
        pendingPick = null;
        if (callback == null) {
            return;
        }
        Uri[] picked = null;
        try {
            picked = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
        } catch (Throwable ignored) {
        }
        callback.onReceiveValue(picked);
    }

    /** The app's versionName, e.g. "1.2.0". */
    String versionName() {
        try {
            String v = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            return v == null ? "" : v;
        } catch (Throwable t) {
            return "";
        }
    }

    /**
     * Lets the page's own barcode scanner and its progress photos use the camera (and nothing else):
     * video capture only, only for the app's own page, and only after Android's camera permission is
     * granted.
     */
    private final class AppChromeClient extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        boolean onlyVideo = request.getResources().length == 1
                                && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(request.getResources()[0]);
                        if (!onlyVideo || !isAppHost(request.getOrigin())) {
                            request.deny();
                            return;
                        }
                        if (checkSelfPermission(android.Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                            return;
                        }
                        if (pendingCamera != null) {
                            pendingCamera.deny();
                        }
                        pendingCamera = request;
                        requestPermissions(new String[]{android.Manifest.permission.CAMERA}, REQUEST_CAMERA);
                    } catch (Throwable t) {
                        try {
                            request.deny();
                        } catch (Throwable ignored) {
                        }
                    }
                }
            });
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (pendingCamera == request) {
                pendingCamera = null;
            }
        }

        /**
         * The page's file input (a progress photo from the gallery): Android's own picker, for one
         * picture. The page gets only the picture picked there, through that pick's read grant: no
         * storage permission is asked for and nothing else of the phone's files is reachable. Only
         * for the app's own page; anything else gets nothing.
         */
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (pendingPick != null) {
                pendingPick.onReceiveValue(null);
                pendingPick = null;
            }
            if (callback == null) {
                return false;
            }
            if (view != webView || !pageTrusted()) {
                callback.onReceiveValue(null);
                return true;
            }
            try {
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
                pendingPick = callback;
                startActivityForResult(pick, REQUEST_PICK_IMAGE);
            } catch (Throwable t) {
                pendingPick = null;
                callback.onReceiveValue(null);
            }
            return true;
        }
    }

    // ---------------------------------------------------------------- called by Bridge (UI thread)

    /** Shows the Health Connect permission dialog; the result arrives via onHealthPerms. */
    void requestHealthPermissions(boolean withFood) {
        String status = bridge != null ? bridge.hcStatus() : "unavailable";
        if ("unsupported".equals(status) || "unavailable".equals(status)) {
            callJs(jsCall("onHealthPerms", jsString(status)));
            return;
        }
        try {
            String[] missing = HealthBridge.missingPermissions(this, withFood);
            if (missing.length == 0) {
                callJs(jsCall("onHealthPerms", jsString(status)));
                return;
            }
            requestPermissions(missing, REQUEST_HEALTH_PERMISSIONS);
        } catch (Throwable t) {
            notifyHealthPermissions();
        }
    }

    void notifyHealthPermissions() {
        String status = bridge != null ? bridge.hcStatus() : "unavailable";
        callJs(jsCall("onHealthPerms", jsString(status)));
        backgroundChanged(true);
    }

    /**
     * Asks for reading Health Connect in the background. The answer comes like any Health Connect
     * permission's (onHealthPerms), plus onHealthBackground with the new state.
     */
    void requestBackgroundPermission() {
        try {
            if (Build.VERSION.SDK_INT < Bridge.HEALTH_CONNECT_MIN_SDK || !HealthSync.supported(this)
                    || HealthSync.granted(this)) {
                notifyHealthPermissions();
                return;
            }
            requestPermissions(new String[]{HealthSync.PERMISSION}, REQUEST_HEALTH_PERMISSIONS);
        } catch (Throwable t) {
            notifyHealthPermissions();
        }
    }

    /**
     * Reschedules (or cancels) the background sync to match, off the UI thread, and tells the page
     * the new state with window.__gh.onHealthBackground: always, or when {@code onlyIfChanged}, only
     * when it differs from what the page last got.
     */
    void backgroundChanged(final boolean onlyIfChanged) {
        final Context app = getApplicationContext();
        new Thread(new Runnable() {
            @Override
            public void run() {
                HealthSync.update(app);
                String json = HealthSync.stateJson(app);
                if (onlyIfChanged && json.equals(lastBackgroundJson)) {
                    return;
                }
                lastBackgroundJson = json;
                callJs(jsCall("onHealthBackground", json));
            }
        }, "gradient-health-sync").start();
    }

    /** Asks for what an outdoor activity uses; answers with window.__gh.onActPermissions. */
    void requestActivityPermissions() {
        try {
            String[] missing = ActivityPermissions.missing(this);
            if (missing.length == 0) {
                notifyActivityPermissions();
                return;
            }
            actRationale = ActivityPermissions.rationale(this, missing);
            actRequestAt = SystemClock.elapsedRealtime();
            requestPermissions(missing, REQUEST_ACTIVITY_PERMISSIONS);
        } catch (Throwable t) {
            notifyActivityPermissions();
        }
    }

    private void notifyActivityPermissions() {
        callJs(jsCall("onActPermissions", ActivityPermissions.json(this)));
    }

    /** The app's page in the phone's settings, to allow a permission Android no longer asks for. */
    void openAppSettings() {
        tryStartActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getPackageName(), null)));
    }

    /**
     * Asks for the notification permission (a runtime one from Android 13), when the person turns
     * notifications on; answers with window.__gh.onNotifyPermission (Notifier.stateJson). A no is
     * remembered the way the activity permissions' is, so the page knows when only Android's
     * settings can allow them.
     */
    void requestNotifyPermission() {
        try {
            if (Build.VERSION.SDK_INT < 33 || ActivityPermissions.granted(this, ActivityPermissions.NOTIFICATIONS)) {
                notifyPermissionAnswer();
                return;
            }
            String[] ask = {ActivityPermissions.NOTIFICATIONS};
            notifyRationale = ActivityPermissions.rationale(this, ask);
            notifyRequestAt = SystemClock.elapsedRealtime();
            requestPermissions(ask, REQUEST_NOTIFY_PERMISSION);
        } catch (Throwable t) {
            notifyPermissionAnswer();
        }
    }

    private void notifyPermissionAnswer() {
        callJs(jsCall("onNotifyPermission", Notifier.stateJson(this)));
    }

    // [hr] live heart rate (HeartRate): its permissions, and turning Bluetooth on
    private boolean[] heartRationale;
    private long heartRequestAt;

    /** Asks for what reading a watch or strap needs, when the person taps Connect; answers with window.__gh.onHr. */
    void requestHeartPermissions() {
        try {
            String[] ask = HeartRate.permissions();
            heartRationale = ActivityPermissions.rationale(this, ask);
            heartRequestAt = SystemClock.elapsedRealtime();
            requestPermissions(ask, REQUEST_HEART_PERMISSIONS);
        } catch (Throwable t) {
            HeartRate.changed(this);
        }
    }

    /** Android's own question to turn Bluetooth on. */
    void askForBluetooth() {
        tryStartActivity(new Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_ENABLE));
    }
    // [hr] (end of live heart rate)

    /** Android's notification settings for the app (each kind's channel is there), else the app's page. */
    void openNotificationSettings() {
        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        if (!tryStartActivity(i)) {
            openAppSettings();
        }
    }

    /** Health Connect's per-app permission screen, falling back to its home screen. */
    void openHealthSettings() {
        Intent manage = new Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS");
        manage.putExtra(Intent.EXTRA_PACKAGE_NAME, getPackageName());
        if (tryStartActivity(manage)) {
            return;
        }
        if (tryStartActivity(new Intent("android.health.connect.action.HEALTH_HOME_SETTINGS"))) {
            return;
        }
        tryStartActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getPackageName(), null)));
    }

    /** Opens an http(s) URL in the user's browser (or the app that owns the link). */
    void openExternal(Uri uri) {
        if (uri == null) {
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        tryStartActivity(intent);
    }

    private boolean tryStartActivity(Intent intent) {
        try {
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException e) {
            return false;
        } catch (Throwable t) {
            // SecurityException for a protected action, etc.
            return false;
        }
    }

    // ---------------------------------------------------------------- scroll diagnostics

    /** Each touch passes through here on the UI thread first: Diagnostics notes how late it is. */
    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        diagnostics.touch(ev);
        return super.dispatchTouchEvent(ev);
    }

    Diagnostics diagnostics() {
        return diagnostics;
    }

    /** The page's WebView, or null before it's made and after it's gone (the diagnostics flick it). */
    View pageView() {
        return webView;
    }

    // ---------------------------------------------------------------- JS helpers

    /** Runs a script in the page (posted to the UI thread; result ignored). Safe from any thread. */
    void callJs(String script) {
        evalJs(script, null);
    }

    /**
     * Posts evaluateJavascript to the UI thread. If the page can't run it, the callback (when
     * given) receives null, so it is always called exactly once.
     */
    void evalJs(final String script, final ValueCallback<String> callback) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                WebView wv = webView;
                if (destroyed || wv == null || script == null) {
                    if (callback != null) {
                        callback.onReceiveValue(null);
                    }
                    return;
                }
                try {
                    wv.evaluateJavascript(script, callback);
                } catch (Throwable t) {
                    if (callback != null) {
                        callback.onReceiveValue(null);
                    }
                }
            }
        });
    }

    /**
     * "window.__gh&&window.__gh.fn&&window.__gh.fn(args)". {@code args} must already be JS
     * literals (use {@link #jsString} for strings, JSONObject/JSONArray.toString() for objects).
     */
    static String jsCall(String fn, String args) {
        return "window.__gh&&window.__gh." + fn + "&&window.__gh." + fn + "(" + jsSafe(args) + ")";
    }

    /** A JS string literal (JSON-quoted, so quotes, backslashes and control chars are escaped). */
    static String jsString(String s) {
        return JSONObject.quote(s == null ? "" : s);
    }

    /**
     * JSON text is a valid JS expression except that U+2028/U+2029 were line terminators before
     * ES2019; they can only occur inside string literals, where an escape is equivalent.
     */
    static String jsSafe(String js) {
        if (js == null) {
            return "";
        }
        return js.replace(String.valueOf((char) 0x2028), "\\u2028")
                .replace(String.valueOf((char) 0x2029), "\\u2029");
    }

    private void openRoute(String route) {
        if (pageLoaded && webView != null) {
            callJs(jsCall("openRoute", jsString(route)));
        } else {
            pendingRoute = route;
        }
    }

    private void flushPendingRoute() {
        String route = pendingRoute;
        pendingRoute = null;
        if (route != null) {
            callJs(jsCall("openRoute", jsString(route)));
        }
    }

    private static boolean isPrivacyIntent(Intent intent) {
        return intent != null && ACTION_VIEW_PERMISSION_USAGE.equals(intent.getAction());
    }

    private static boolean isOpenActivityIntent(Intent intent) {
        return intent != null && ACTION_OPEN_ACTIVITY.equals(intent.getAction());
    }

    // ---------------------------------------------------------------- plan links

    /**
     * A shared plan's link the app was opened with, or null: gradienthealth://plan?d=… (the
     * manifest's intent filter), or a web link as 1.14 and 1.15 made them, which nothing sends here
     * by itself any more and the page still reads.
     */
    static String linkFrom(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData() == null) {
            return null;
        }
        try {
            Uri uri = intent.getData();
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            String path = uri.getPath() == null ? "" : uri.getPath();
            boolean ok = ("gradienthealth".equals(scheme) && "plan".equals(host))
                    || ("https".equals(scheme) && "shadowsdistant.github.io".equals(host)
                    && ("/gradient-health/p".equals(path) || path.startsWith("/gradient-health/p/")));
            String url = uri.toString();
            return ok && url.length() <= MAX_LINK ? url : null;
        } catch (Throwable t) {
            return null;
        }
    }

    // [share target] The most text taken from a share: a message with a plan code is far shorter.
    private static final int MAX_SHARED = 16 * 1024;

    /**
     * [share target] Text shared to the app (the manifest's SEND filter, text/plain) as a link of the
     * app's own for the page, gradienthealth://share?t=<the text>, or null when the intent isn't a
     * share. The page looks for a plan code in it and says so when there is none; nothing is saved
     * until the person saves the plan. It goes the way a plan link does (pendingLink, onLink).
     */
    static String sharedFrom(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) {
            return null;
        }
        try {
            CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            String s = text == null ? "" : text.toString();
            if (s.length() > MAX_SHARED) {
                s = s.substring(0, MAX_SHARED);
            }
            return "gradienthealth://share?t=" + Uri.encode(s);
        } catch (Throwable t) {
            return null;
        }
    }

    /** AndroidBridge.pendingLink(): the link the app was opened with, once. */
    String takePendingLink() {
        return pendingLink.getAndSet(null);
    }

    /** Hands a link to window.__gh.onLink; if the page has no such hook yet, it waits for pendingLink(). */
    private void deliverLink(final String url) {
        evalJs("(window.__gh&&window.__gh.onLink)?(window.__gh.onLink(" + jsSafe(jsString(url)) + "),true):false",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"true".equals(value)) {
                            pendingLink.compareAndSet(null, url);
                        }
                    }
                });
    }

    private void flushPendingLink() {
        String url = pendingLink.getAndSet(null);
        if (url != null) {
            deliverLink(url);
        }
    }

    // ---------------------------------------------------------------- notification taps

    /** AndroidBridge.notifyTap(): the notification the app was opened from ({"id", "kind", "route"}), once. */
    String takePendingTap() {
        return pendingTap.getAndSet(null);
    }

    /** Hands a tap to window.__gh.onNotifyTap; if the page has no such hook yet, it waits for notifyTap(). */
    private void deliverTap(final String json) {
        evalJs("(window.__gh&&window.__gh.onNotifyTap)?(window.__gh.onNotifyTap(" + jsSafe(json) + "),true):false",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"true".equals(value)) {
                            pendingTap.compareAndSet(null, json);
                        }
                    }
                });
    }

    private void flushPendingTap() {
        String json = pendingTap.getAndSet(null);
        if (json != null) {
            deliverTap(json);
        }
    }

    // ---------------------------------------------------------------- theme

    boolean isDarkMode() {
        try {
            return isDark(getResources().getConfiguration());
        } catch (Throwable t) {
            return false;
        }
    }

    private static boolean isDark(Configuration config) {
        return config != null
                && (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private int currentBackground() {
        return isDarkMode() ? COLOR_DARK : COLOR_LIGHT;
    }

    /** Follows the system night mode until the page reports its own theme (setSystemBars). */
    private boolean applyTheme(Configuration config) {
        boolean dark = isDark(config);
        applyBarAppearance(dark);
        return dark;
    }

    /**
     * The app draws behind transparent status and navigation bars; the page pads itself using the
     * insets from {@link #listenForInsets}. The navigation bar keeps the system's contrast scrim,
     * which only appears with three-button navigation.
     */
    @SuppressWarnings("deprecation")
    private void enableEdgeToEdge() {
        try {
            Window w = getWindow();
            if (Build.VERSION.SDK_INT >= 30) {
                w.setDecorFitsSystemWindows(false);
            } else {
                View decor = w.getDecorView();
                decor.setSystemUiVisibility(decor.getSystemUiVisibility()
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
            }
            w.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
                    | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
            w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            w.setStatusBarColor(Color.TRANSPARENT);
            w.setNavigationBarColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= 29) {
                w.setStatusBarContrastEnforced(false);
            }
            if (Build.VERSION.SDK_INT >= 28) {
                WindowManager.LayoutParams lp = w.getAttributes();
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                w.setAttributes(lp);
            }
        } catch (Throwable ignored) {
            // The app still works with opaque bars.
        }
    }

    /** Dark or light status/navigation bar icons, window and WebView background colour. */
    @SuppressWarnings("deprecation")
    void applyBarAppearance(boolean dark) {
        int color = dark ? COLOR_DARK : COLOR_LIGHT;
        try {
            Window w = getWindow();
            w.setBackgroundDrawable(new ColorDrawable(color));
            View decor = w.getDecorView();
            int flags = decor.getSystemUiVisibility() & ~(FLAG_LIGHT_STATUS_BAR | FLAG_LIGHT_NAVIGATION_BAR);
            if (!dark) {
                flags |= FLAG_LIGHT_NAVIGATION_BAR;
            }
            if (!dark && !statusOverDark) {
                flags |= FLAG_LIGHT_STATUS_BAR;
            }
            decor.setSystemUiVisibility(flags);
            if (Build.VERSION.SDK_INT >= 30) {
                // On 30+ the bar appearance goes through WindowInsetsController, after which the
                // legacy flags above no longer change it.
                Api30.setLightBars(w, !dark && !statusOverDark, !dark);
            }
        } catch (Throwable ignored) {
            // Cosmetic only.
        }
        if (root != null) {
            root.setBackgroundColor(color);
        }
        if (webView != null) {
            webView.setBackgroundColor(color);
        }
    }

    // ---------------------------------------------------------------- insets

    /** Passes system-bar insets to the page and keeps the WebView above the keyboard. */
    private void listenForInsets() {
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                readInsets(insets);
                return insets;
            }
        });
        root.requestApplyInsets();
    }

    @SuppressWarnings("deprecation")
    private void readInsets(WindowInsets insets) {
        if (insets == null) {
            return;
        }
        int top;
        int bottom;
        int left;
        int right;
        int ime;
        if (Build.VERSION.SDK_INT >= 30) {
            int[] v = Api30.insets(insets);
            top = v[0];
            bottom = v[1];
            left = v[2];
            right = v[3];
            ime = v[4];
        } else {
            top = insets.getSystemWindowInsetTop();
            bottom = insets.getSystemWindowInsetBottom();
            left = insets.getSystemWindowInsetLeft();
            right = insets.getSystemWindowInsetRight();
            // Before Android 11 the keyboard only shows up as a tall bottom inset.
            float density = getResources().getDisplayMetrics().density;
            ime = bottom > 140 * density ? bottom : 0;
        }
        boolean keyboard = ime > 0;
        setImeMargin(keyboard ? ime : 0);
        float density = getResources().getDisplayMetrics().density;
        try {
            JSONObject o = new JSONObject();
            o.put("top", Math.round(top / density * 10) / 10.0);
            // With the keyboard up the WebView stops above it, so nothing needs padding below.
            o.put("bottom", keyboard ? 0 : Math.round(bottom / density * 10) / 10.0);
            o.put("left", Math.round(left / density * 10) / 10.0);
            o.put("right", Math.round(right / density * 10) / 10.0);
            o.put("keyboard", keyboard);
            insetsJson = o.toString();
        } catch (Throwable ignored) {
            return;
        }
        if (pageLoaded) {
            callJs(jsCall("setInsets", insetsJson));
        }
    }

    private void setImeMargin(int px) {
        if (px == imeBottomPx) {
            return;
        }
        imeBottomPx = px;
        WebView wv = webView;
        if (wv == null) {
            return;
        }
        ViewGroup.LayoutParams lp = wv.getLayoutParams();
        if (lp instanceof FrameLayout.LayoutParams) {
            ((FrameLayout.LayoutParams) lp).bottomMargin = px;
            wv.setLayoutParams(lp);
        }
    }

    String insetsJson() {
        return insetsJson;
    }

    /** The page's theme (light or dark), which decides the bar icon colour and the backdrop. */
    void setPageTheme(boolean dark) {
        pageDark = dark;
        applyBarAppearance(dark);
    }

    /** What's behind the status bar is dark whatever the theme: the page set back under a tall sheet. */
    void setStatusOverDark(boolean dark) {
        if (statusOverDark != dark) {
            statusOverDark = dark;
            applyBarAppearance(isDarkMode());
        }
    }

    // ---------------------------------------------------------------- sharing and haptics

    /** Hands text to another app: the given package if it's installed, otherwise the share sheet. */
    void shareText(String text, String targetPackage) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
        if (targetPackage != null && !targetPackage.isEmpty()) {
            Intent direct = new Intent(send);
            direct.setPackage(targetPackage);
            if (tryStartActivity(direct)) {
                return;
            }
        }
        Intent chooser = Intent.createChooser(send, null);
        // [share target] The app takes shared text itself now, so it leaves itself off its own
        // share sheet: nobody shares a plan to the app they're sharing it from.
        chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new android.content.ComponentName[] {getComponentName()});
        tryStartActivity(chooser);
    }

    private static final Object SHARED_LOCK = new Object();
    private static final int SHARED_KEEP = 5;
    private static final long SHARED_MAX_AGE_MS = 60L * 60L * 1000L;

    /**
     * Writes a picture to share to cacheDir/shared/badge-<ms>.png, where ShareProvider serves it.
     * Pictures older than an hour go first, and only the newest few stay (with this one, five at
     * most): the app they went to has read them by then. Returns the file, or null.
     */
    java.io.File saveSharedImage(byte[] png) {
        synchronized (SHARED_LOCK) {
            java.io.File dir = new java.io.File(getCacheDir(), ShareProvider.DIR);
            if (!dir.isDirectory() && !dir.mkdirs()) {
                return null;
            }
            pruneShared(dir, SHARED_KEEP - 1);
            java.io.File file = new java.io.File(dir, "badge-" + System.currentTimeMillis() + ".png");
            java.io.FileOutputStream out = null;
            try {
                out = new java.io.FileOutputStream(file);
                out.write(png);
                out.flush();
                return file;
            } catch (java.io.IOException e) {
                file.delete();
                return null;
            } finally {
                if (out != null) {
                    try {
                        out.close();
                    } catch (java.io.IOException e) {
                        // already written, or already gone
                    }
                }
            }
        }
    }

    private static void pruneShared(java.io.File dir, int keep) {
        java.io.File[] files = dir.listFiles();
        if (files == null) {
            return;
        }
        long now = System.currentTimeMillis();
        java.util.List<java.io.File> left = new java.util.ArrayList<java.io.File>();
        for (java.io.File f : files) {
            if (!f.isFile() || !f.getName().endsWith(".png") || now - f.lastModified() > SHARED_MAX_AGE_MS) {
                f.delete();
            } else {
                left.add(f);
            }
        }
        java.util.Collections.sort(left, new java.util.Comparator<java.io.File>() {
            @Override
            public int compare(java.io.File a, java.io.File b) {
                return Long.compare(b.lastModified(), a.lastModified());
            }
        });
        for (int i = keep; i < left.size(); i++) {
            left.get(i).delete();
        }
    }

    /**
     * Shares a picture from saveSharedImage on the share sheet, with a line of text. The app picked
     * gets a read grant for that one content:// address (on the intent and on the chooser, whose
     * preview shows the picture), nothing more.
     */
    void shareImage(java.io.File file, String text) {
        Uri uri = ShareProvider.uriFor(file);
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("image/png");
        send.putExtra(Intent.EXTRA_STREAM, uri);
        if (text != null && !text.isEmpty()) {
            send.putExtra(Intent.EXTRA_TEXT, text);
        }
        send.setClipData(android.content.ClipData.newRawUri("", uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, null);
        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        tryStartActivity(chooser);
    }

    boolean isInstalled(String pkg) {
        try {
            getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /**
     * A haptic by name on a phone without a vibrator the app can drive (Bridge.haptic plays it on the
     * vibrator itself otherwise): the view's own touch feedback, for the UI kinds.
     */
    void haptic(String kind) {
        View v = webView != null ? webView : root;
        Haptics.playOnView(this, v, kind);
    }

    /** API 30+ calls, isolated so older devices never load WindowInsetsController. */
    private static final class Api30 {
        /** {top, bottom, left, right, imeBottom} in pixels. */
        static int[] insets(WindowInsets w) {
            android.graphics.Insets bars = w.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            android.graphics.Insets ime = w.getInsets(WindowInsets.Type.ime());
            return new int[]{bars.top, bars.bottom, bars.left, bars.right, ime.bottom};
        }

        static void setLightBars(Window window, boolean status, boolean navigation) {
            WindowInsetsController c = window.getInsetsController();
            if (c == null) {
                return;
            }
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            c.setSystemBarsAppearance((status ? WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS : 0)
                    | (navigation ? WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS : 0), mask);
        }
    }

    /** API 33+: back gestures arrive here (onBackPressed is not called on Android 16 for target 36). */
    private static final class Api33 {
        static void registerBack(final MainActivity activity) {
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() {
                            activity.handleBack();
                        }
                    });
        }
    }

    // ---------------------------------------------------------------- navigation

    /** The app's own origin: https://appassets.androidplatform.net, never over http or on another port. */
    static boolean isAppHost(Uri uri) {
        return uri != null && "https".equalsIgnoreCase(uri.getScheme()) && APP_HOST.equalsIgnoreCase(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    /** The app's host name under any scheme or port: only https on the usual port is the app. */
    private static boolean namesAppHost(Uri uri) {
        return uri != null && APP_HOST.equalsIgnoreCase(uri.getHost());
    }

    /** Bridge's check: whether the page calling in is the app's own. */
    boolean pageTrusted() {
        return pageTrusted;
    }

    /**
     * Follows the main frame's address (onPageStarted, doUpdateVisitedHistory). about:blank keeps the
     * flag as it was: it takes the origin of the page that opened it.
     */
    private void trackPage(WebView view, String url) {
        if (view != webView || url == null || "about:blank".equalsIgnoreCase(url)) {
            return;
        }
        boolean trusted;
        try {
            trusted = isAppHost(Uri.parse(url));
        } catch (Throwable t) {
            trusted = false;
        }
        pageTrusted = trusted;
    }

    /** Parses an absolute http(s) URL with a host, or returns null. */
    static Uri httpUri(String url) {
        if (url == null) {
            return null;
        }
        try {
            Uri uri = Uri.parse(url.trim());
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            String host = uri.getHost();
            if (("http".equals(scheme) || "https".equals(scheme)) && host != null && !host.isEmpty()) {
                return uri;
            }
        } catch (Throwable ignored) {
        }
        return null;
    }

    /**
     * @return true to cancel the WebView navigation. Only the app's own pages load in the WebView (the
     * page and any frame in it), plus about:blank. Another http(s) page the page links to opens in
     * the browser; a frame never loads one. javascript:, data: and blob: pages are blocked, as are
     * intent:, file:, content:, market: and the rest: nothing but the app's page runs with the bridge.
     */
    private boolean handleNavigation(Uri uri, boolean mainFrame) {
        if (uri == null) {
            return true;
        }
        if (isAppHost(uri)) {
            return false; // our own page stays inside
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if ("about".equals(scheme)) {
            return !"about:blank".equalsIgnoreCase(uri.toString());
        }
        if (!mainFrame || namesAppHost(uri)) {
            return true; // a foreign frame, or the app's host over http: neither is the app
        }
        if ("http".equals(scheme) || "https".equals(scheme)) {
            openExternal(uri);
        }
        return true;
    }

    private static WebResourceResponse emptyResponse(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason,
                new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    }

    /** How many times the page's renderer has died since the app started (the page asks, see Bridge). */
    static volatile int rendererGoneCount;

    private void handleRendererGone(WebView gone) {
        rendererGoneCount++;
        try {
            if (gone.getParent() instanceof ViewGroup) {
                ((ViewGroup) gone.getParent()).removeView(gone);
            }
            gone.destroy();
        } catch (Throwable ignored) {
        }
        if (gone != webView) {
            return;
        }
        webView = null;
        pageLoaded = false;
        LiveService.stop(this); // [live] the page that had the workout open is gone
        HeartRate.pageGone(this); // [hr]
        if (destroyed || isFinishing()) {
            return;
        }
        long now = SystemClock.elapsedRealtime();
        if (rendererCrashes == 0 || now - firstRendererCrashAt > 60000) {
            rendererCrashes = 0;
            firstRendererCrashAt = now;
        }
        rendererCrashes++;
        if (rendererCrashes > 3) {
            showMessage("Gradient Health's page keeps crashing.\n\nPlease close and reopen the app.");
            return;
        }
        // The page restores its state from AndroidBridge.load().
        createWebView(APP_URL);
    }

    /** A file from assets/lazy/ (the page's load-on-demand parts) or assets/media/ (the exercise clips and their stills, read whole by the page, so no byte ranges), or a 404. */
    WebResourceResponse assetResponse(String assetPath) {
        if (assetPath.contains("..")) {
            return emptyResponse(404, "Not Found");
        }
        try {
            WebResourceResponse r = new WebResourceResponse(mimeFor(assetPath), null, getAssets().open(assetPath));
            java.util.Map<String, String> headers = new java.util.HashMap<>();
            headers.put("Cache-Control", "no-cache");
            r.setResponseHeaders(headers);
            return r;
        } catch (Throwable t) {
            return emptyResponse(404, "Not Found");
        }
    }

    static String mimeFor(String path) {
        String p = path.toLowerCase(java.util.Locale.ROOT);
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".mp4")) return "video/mp4";
        return "application/octet-stream";
    }

    private final class AppWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request != null ? request.getUrl() : null;
            if (!isAppHost(uri)) {
                if (namesAppHost(uri)) {
                    // http://appassets.androidplatform.net (or another port) is never the app, and
                    // must not reach the network as if it were.
                    return emptyResponse(403, "Forbidden");
                }
                return null; // real network, e.g. https://api.anthropic.com for the AI coach
            }
            String path = uri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path) || "/index.html".equals(path)) {
                try {
                    return new WebResourceResponse("text/html", "utf-8", getAssets().open("index.html"));
                } catch (Throwable t) {
                    return emptyResponse(500, "Internal Server Error");
                }
            }
            if (path.startsWith("/lazy/") || path.startsWith("/media/")) {
                return assetResponse(path.substring(1));
            }
            if (path.startsWith("/models/")) {
                // Downloaded on-device AI models, read in pieces with Range requests (ModelStore).
                return ModelStore.get(MainActivity.this).serve(path.substring("/models/".length()), request);
            }
            return emptyResponse(404, "Not Found");
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request == null) {
                return false;
            }
            return handleNavigation(request.getUrl(), request.isForMainFrame());
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            trackPage(view, url);
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            trackPage(view, url);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (view != webView || url == null) {
                return;
            }
            if (isAppHost(Uri.parse(url))) {
                pageLoaded = true;
                callJs(jsCall("setInsets", insetsJson));
                flushPendingRoute();
                flushPendingLink(); // unless the page already took it with pendingLink()
                flushPendingTap(); // likewise with notifyTap()
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Returning false would kill the whole app; rebuild the WebView instead.
            handleRendererGone(view);
            return true;
        }
    }
}
