package com.example.webview

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.IOException

/**
 * Serves all HTML, CSS, JS, JSON, and bundled TTF fonts strictly from local APK assets
 * under the virtual origin https://quran.local/ while blocking every external network request.
 */
class LocalAssetWebViewClient(
    private val context: Context,
    private val onPageReady: () -> Unit = {}
) : WebViewClient() {

    companion object {
        const val LOCAL_HOST = "quran.local"
        const val ENTRY_URL = "https://$LOCAL_HOST/index.html"
    }

    override fun shouldInterceptRequest(
        view: WebView?,
        request: WebResourceRequest?
    ): WebResourceResponse? {
        val uri = request?.url ?: return blockedResponse()
        if (uri.scheme != "https" || uri.host != LOCAL_HOST) {
            return blockedResponse()
        }
        return serveLocalAsset(uri)
    }

    override fun shouldOverrideUrlLoading(
        view: WebView?,
        request: WebResourceRequest?
    ): Boolean {
        val uri = request?.url ?: return true
        // Block any external navigation to guarantee 100% offline, privacy-safe usage
        return uri.host != LOCAL_HOST
    }

    override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        onPageReady()
    }

    private fun serveLocalAsset(uri: Uri): WebResourceResponse {
        val rawPath = (uri.path ?: "/index.html").removePrefix("/")
        val cleanPath = if (rawPath.isEmpty()) "index.html" else rawPath

        // Prevent directory traversal outside assets/www
        if (cleanPath.contains("..") || cleanPath.startsWith("/")) {
            return blockedResponse()
        }

        val assetPath = "www/$cleanPath"
        return try {
            val stream = context.assets.open(assetPath)
            val mimeType = mimeTypeFor(cleanPath)
            val encoding = if (isTextMime(mimeType)) "UTF-8" else null
            WebResourceResponse(
                mimeType,
                encoding,
                200,
                "OK",
                mapOf(
                    "Cache-Control" to "no-cache",
                    "X-Content-Type-Options" to "nosniff"
                ),
                stream
            )
        } catch (_: IOException) {
            WebResourceResponse(
                "text/plain",
                "UTF-8",
                404,
                "Not Found",
                emptyMap(),
                ByteArrayInputStream(ByteArray(0))
            )
        }
    }

    private fun blockedResponse(): WebResourceResponse = WebResourceResponse(
        "text/plain",
        "UTF-8",
        403,
        "Offline Only",
        emptyMap(),
        ByteArrayInputStream(ByteArray(0))
    )

    private fun mimeTypeFor(path: String): String = when {
        path.endsWith(".html", ignoreCase = true) -> "text/html"
        path.endsWith(".css", ignoreCase = true) -> "text/css"
        path.endsWith(".js", ignoreCase = true) -> "application/javascript"
        path.endsWith(".json", ignoreCase = true) -> "application/json"
        path.endsWith(".ttf", ignoreCase = true) -> "font/ttf"
        path.endsWith(".woff2", ignoreCase = true) -> "font/woff2"
        path.endsWith(".svg", ignoreCase = true) -> "image/svg+xml"
        path.endsWith(".png", ignoreCase = true) -> "image/png"
        else -> "application/octet-stream"
    }

    private fun isTextMime(mime: String): Boolean =
        mime.startsWith("text/") || mime == "application/javascript" || mime == "application/json" || mime == "image/svg+xml"
}
