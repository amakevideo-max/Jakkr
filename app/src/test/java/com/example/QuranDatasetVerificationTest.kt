package com.example

import java.io.File
import java.security.MessageDigest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class QuranDatasetVerificationTest {

    @Test
    fun verifyTanzilUthmaniDatasetIntegrity() {
        val assetFile = File("src/main/assets/www/data/quran-uthmani.json")
        assertTrue("Bundled quran-uthmani.json must exist", assetFile.exists())

        val root = JSONObject(assetFile.readText(Charsets.UTF_8))
        val meta = root.getJSONObject("meta")
        val juzs = root.getJSONArray("juzs")
        val surahs = root.getJSONArray("surahs")

        // Verify counts
        assertEquals(30, juzs.length())
        assertEquals(114, surahs.length())
        assertEquals(6236, meta.getInt("totalAyahs"))

        var totalAyahs = 0
        val digest = MessageDigest.getInstance("SHA-256")

        for (i in 0 until surahs.length()) {
            val surah = surahs.getJSONObject(i)
            val surahId = surah.getInt("id")
            assertEquals(i + 1, surahId)
            val ayahs = surah.getJSONArray("ayahs")
            assertEquals(surah.getInt("count"), ayahs.length())
            totalAyahs += ayahs.length()

            for (j in 0 until ayahs.length()) {
                val tuple = ayahs.getJSONArray(j)
                val ayahNum = tuple.getInt(0)
                val text = tuple.getString(1)
                val juzId = tuple.getInt(2)
                assertEquals(j + 1, ayahNum)
                assertTrue("Verse text must be non-empty", text.isNotBlank())
                assertTrue("Juz ID must be in 1..30", juzId in 1..30)
                digest.update("$surahId|$ayahNum|$text\n".toByteArray(Charsets.UTF_8))
            }
        }

        assertEquals("Must contain exactly 6,236 authentic Quran verses", 6236, totalAyahs)

        // Verify Juz ayah totals sum to 6,236
        var juzAyahSum = 0
        for (i in 0 until juzs.length()) {
            val juz = juzs.getJSONObject(i)
            assertEquals(i + 1, juz.getInt("id"))
            juzAyahSum += juz.getInt("ayahCount")
        }
        assertEquals(6236, juzAyahSum)

        // Verify Al-Fatihah (1), Al-Baqarah (2), At-Tawbah (9), and An-Nas (114)
        val fatihah = surahs.getJSONObject(0)
        assertEquals(7, fatihah.getInt("count"))
        assertTrue(fatihah.isNull("bismillah"))
        assertEquals(
            "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ",
            fatihah.getJSONArray("ayahs").getJSONArray(0).getString(1)
        )

        val baqarah = surahs.getJSONObject(1)
        assertEquals(286, baqarah.getInt("count"))
        assertFalse(baqarah.isNull("bismillah"))

        val tawbah = surahs.getJSONObject(8)
        assertEquals(129, tawbah.getInt("count"))
        assertTrue("Surah At-Tawbah must not have Bismillah", tawbah.isNull("bismillah"))

        val nas = surahs.getJSONObject(113)
        assertEquals(6, nas.getInt("count"))

        // Verify SHA-256 matches authentic Tanzil canonical digest
        val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
        assertEquals(meta.getString("sha256"), actualSha)
    }
}
