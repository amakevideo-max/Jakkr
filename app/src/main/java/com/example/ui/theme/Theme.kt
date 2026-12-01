package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val AquaIslamicColorScheme = darkColorScheme(
    primary = AquaAccent,
    onPrimary = AquaLibraryBg,
    secondary = GoldAccent,
    onSecondary = PureBlackReaderBg,
    background = AquaLibraryBg,
    onBackground = PureWhiteText,
    surface = AquaSurface,
    onSurface = PureWhiteText,
    surfaceVariant = AquaSurface,
    onSurfaceVariant = SoftAquaText
)

@Composable
fun MyApplicationTheme(
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = AquaIslamicColorScheme,
        typography = Typography,
        content = content
    )
}
