package com.strengthful.app;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(MotionPlugin.class);
        super.onCreate(state);
        edgeToEdge();
    }

    /**
     * The page draws under both system bars on every Android version. Capacitor's own handling pads the
     * page on WebViews older than 140, so it is disabled and the inset sizes are handed to CSS instead.
     */
    @SuppressWarnings("deprecation")
    private void edgeToEdge() {
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams params = window.getAttributes();
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(params);
        }

        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            int types = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
            Insets bars = insets.getInsets(types);
            boolean keyboard = insets.isVisible(WindowInsetsCompat.Type.ime());
            int ime = keyboard ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
            // The keyboard shrinks the page. Side bars in landscape stay outside it.
            view.setPadding(bars.left, 0, bars.right, ime);
            setInsetVariables(bars.top, keyboard ? 0 : bars.bottom);
            // Zeroed, so the WebView does not apply the same insets a second time.
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(types, Insets.NONE)
                .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                .build();
        });

        // Variables set before the page exists are lost, so send them again once it does.
        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    ViewCompat.requestApplyInsets(content);
                }

                @Override
                public void onPageLoaded(WebView view) {
                    ViewCompat.requestApplyInsets(content);
                }
            });
        }
        ViewCompat.requestApplyInsets(content);
    }

    private void setInsetVariables(int top, int bottom) {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        float density = getResources().getDisplayMetrics().density;
        String script = String.format(
            Locale.US,
            "document.documentElement.style.setProperty('--safe-area-inset-top','%dpx');" +
            "document.documentElement.style.setProperty('--safe-area-inset-bottom','%dpx');",
            (int) Math.ceil(top / density),
            (int) Math.ceil(bottom / density)
        );
        getBridge().getWebView().evaluateJavascript(script, null);
    }
}
