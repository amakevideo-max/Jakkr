package com.example.webview

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/**
 * Minimal, privacy-preserving JavaScript bridge for device-local SharedPreferences
 * (bookmarks, last reading position, typography settings) and edge-to-edge reader theme sync.
 */
class QuranJsBridge(
    context: Context,
    private val onReaderModeChanged: (Boolean) -> Unit
) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val mainHandler = Handler(Looper.getMainLooper())

    companion object {
        const val BRIDGE_NAME = "QuranBridge"
        private const val PREFS_NAME = "trish_para_quran_local_store"
        private val ALLOWED_KEYS = setOf(
            "tpq_bookmarks_v1",
            "tpq_last_read_v1",
            "tpq_prefs_v1"
        )
    }

    @JavascriptInterface
    fun getItem(key: String): String? {
        if (key !in ALLOWED_KEYS) return null
        return prefs.getString(key, null)
    }

    @JavascriptInterface
    fun setItem(key: String, value: String) {
        if (key !in ALLOWED_KEYS) return
        prefs.edit().putString(key, value).apply()
    }

    @JavascriptInterface
    fun setReaderMode(isReader: Boolean) {
        mainHandler.post {
            onReaderModeChanged(isReader)
        }
    }
}
