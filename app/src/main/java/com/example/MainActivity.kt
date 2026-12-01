package com.example

import android.annotation.SuppressLint
import android.graphics.Color as AndroidColor
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.viewinterop.AndroidView
import com.example.ui.theme.AquaLibraryBg
import com.example.ui.theme.MyApplicationTheme
import com.example.ui.theme.PureBlackReaderBg
import com.example.webview.LocalAssetWebViewClient
import com.example.webview.QuranJsBridge

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT)
        )
        setContent {
            MyApplicationTheme {
                QuranWebViewScreen(
                    onExitApp = { finish() }
                )
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun QuranWebViewScreen(
    onExitApp: () -> Unit
) {
    val context = LocalContext.current
    val webViewDescription = stringResource(id = R.string.quran_webview_description)
    var isReaderMode by remember { mutableStateOf(false) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

    val surfaceColor by animateColorAsState(
        targetValue = if (isReaderMode) PureBlackReaderBg else AquaLibraryBg,
        animationSpec = tween(durationMillis = 200),
        label = "surfaceColorTransition"
    )

    BackHandler(enabled = true) {
        val currentWebView = webViewRef
        if (currentWebView != null) {
            currentWebView.evaluateJavascript(
                "(function(){ return window.handleAndroidBack ? window.handleAndroidBack() : false; })();"
            ) { result ->
                if (result != "true") {
                    onExitApp()
                }
            }
        } else {
            onExitApp()
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            webViewRef?.apply {
                stopLoading()
                removeJavascriptInterface(QuranJsBridge.BRIDGE_NAME)
                destroy()
            }
            webViewRef = null
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(surfaceColor)
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .testTag("quran_webview")
                .semantics { contentDescription = webViewDescription },
            factory = { ctx ->
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setBackgroundColor(AndroidColor.parseColor("#04151A"))
                    overScrollMode = WebView.OVER_SCROLL_NEVER
                    isVerticalScrollBarEnabled = false
                    isHorizontalScrollBarEnabled = false

                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        allowFileAccess = false
                        allowContentAccess = false
                        blockNetworkLoads = true
                        cacheMode = WebSettings.LOAD_NO_CACHE
                        builtInZoomControls = false
                        displayZoomControls = false
                        setSupportZoom(false)
                        mediaPlaybackRequiresUserGesture = true
                        textZoom = 100
                    }

                    addJavascriptInterface(
                        QuranJsBridge(ctx.applicationContext) { readerActive ->
                            isReaderMode = readerActive
                        },
                        QuranJsBridge.BRIDGE_NAME
                    )

                    webViewClient = LocalAssetWebViewClient(ctx.applicationContext)
                    loadUrl(LocalAssetWebViewClient.ENTRY_URL)
                    webViewRef = this
                }
            },
            update = { webView ->
                webView.setBackgroundColor(
                    if (isReaderMode) AndroidColor.BLACK else AndroidColor.parseColor("#04151A")
                )
            }
        )
    }
}
