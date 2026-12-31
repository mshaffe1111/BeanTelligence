package app.beantelligence.studio;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private static final int STUDIO_ESPRESSO_BG = Color.parseColor("#140D09");
    private int lastTopDp = 0;
    private int lastBottomDp = 0;
    private int lastLeftDp = 0;
    private int lastRightDp = 0;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(XBloomNativePlugin.class);
        super.onCreate(savedInstanceState);

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    injectNativeInsetCssVars();
                }
            });
        }

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(STUDIO_ESPRESSO_BG);
        getWindow().setNavigationBarColor(STUDIO_ESPRESSO_BG);
        getWindow().getDecorView().setBackgroundColor(STUDIO_ESPRESSO_BG);

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        View decorView = getWindow().getDecorView();
        ViewCompat.setOnApplyWindowInsetsListener(decorView, (view, windowInsets) -> {
            Insets safe = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            View content = findViewById(android.R.id.content);
            if (content != null) {
                content.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                content.setBackgroundColor(STUDIO_ESPRESSO_BG);
                // Physical Android container padding already clears status bar / cutout & gesture nav bar
                lastTopDp = 0;
                lastBottomDp = 0;
                lastLeftDp = 0;
                lastRightDp = 0;
            } else {
                float density = Math.max(1.0f, getResources().getDisplayMetrics().density);
                lastTopDp = Math.round(safe.top / density);
                lastBottomDp = Math.round(safe.bottom / density);
                lastLeftDp = Math.round(safe.left / density);
                lastRightDp = Math.round(safe.right / density);
            }
            injectNativeInsetCssVars();
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(decorView);

        // BT-206: Hardware/gesture Back closes open modals/drawers cleanly before navigating or exiting
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                    return;
                }
                final String closeModalJs =
                    "(function(){" +
                    "var sel='.bt-settings-drawer:not(.kp-hidden),.bt-shelf-manage-host:not(.kp-hidden),.bt-picker-modal:not(.kp-hidden),.bt-tactile-select-portal--open,[data-modal-open=\"1\"]';" +
                    "var open=document.documentElement.classList.contains('bt-modal-open')||!!document.querySelector(sel);" +
                    "if(!open)return '0';" +
                    "window.dispatchEvent(new CustomEvent('bt:close-top-modal'));" +
                    "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));" +
                    "return '1';" +
                    "})();";
                final OnBackPressedCallback self = this;
                webView.evaluateJavascript(closeModalJs, result -> {
                    if ("\"1\"".equals(result)) {
                        return;
                    }
                    if (webView.canGoBack()) {
                        webView.goBack();
                        return;
                    }
                    self.setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    self.setEnabled(true);
                });
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().postDelayed(this::injectNativeInsetCssVars, 250);
        }
    }

    private void injectNativeInsetCssVars() {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        final String js =
            "(function(){var r=document.documentElement;if(!r)return;" +
            "r.style.setProperty('--bt-native-top','" + lastTopDp + "px');" +
            "r.style.setProperty('--bt-native-bottom','" + lastBottomDp + "px');" +
            "r.style.setProperty('--bt-native-left','" + lastLeftDp + "px');" +
            "r.style.setProperty('--bt-native-right','" + lastRightDp + "px');" +
            "r.style.setProperty('--bt-safe-top','" + lastTopDp + "px');" +
            "r.style.setProperty('--bt-safe-bottom','" + lastBottomDp + "px');" +
            "})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
