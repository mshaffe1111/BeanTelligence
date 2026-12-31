package app.beantelligence.studio;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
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
            float density = Math.max(1.0f, getResources().getDisplayMetrics().density);
            lastTopDp = Math.round(safe.top / density);
            lastBottomDp = Math.round(safe.bottom / density);
            lastLeftDp = Math.round(safe.left / density);
            lastRightDp = Math.round(safe.right / density);
            injectNativeInsetCssVars();
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(decorView);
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
            "})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
