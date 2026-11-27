package com.fastpurse.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val EmeraldPrimary = Color(0xFF065F46)
val EmeraldSecondary = Color(0xFF059669)
val EmeraldContainer = Color(0xFFD1FAE5)
val SlateInk = Color(0xFF0F172A)
val SlateMuted = Color(0xFF475569)
val CanvasBg = Color(0xFFF8FAFC)
val SurfaceWhite = Color(0xFFFFFFFF)
val BorderHairline = Color(0xFFE2E8F0)
val DangerRed = Color(0xFFDC2626)

private val FastPurseLightScheme = lightColorScheme(
    primary = EmeraldPrimary,
    onPrimary = Color.White,
    primaryContainer = EmeraldContainer,
    onPrimaryContainer = EmeraldPrimary,
    secondary = EmeraldSecondary,
    onSecondary = Color.White,
    background = CanvasBg,
    onBackground = SlateInk,
    surface = SurfaceWhite,
    onSurface = SlateInk,
    surfaceVariant = Color(0xFFF1F5F9),
    onSurfaceVariant = SlateMuted,
    outline = BorderHairline,
    error = DangerRed
)

private val FastPurseTypography = Typography(
    headlineSmall = TextStyle(fontWeight = FontWeight.Bold, fontSize = 22.sp, lineHeight = 28.sp),
    titleLarge = TextStyle(fontWeight = FontWeight.Bold, fontSize = 18.sp, lineHeight = 24.sp),
    titleMedium = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    bodyLarge = TextStyle(fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 20.sp)
)

@Composable
fun FastPurseTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = FastPurseLightScheme,
        typography = FastPurseTypography,
        content = content
    )
}
