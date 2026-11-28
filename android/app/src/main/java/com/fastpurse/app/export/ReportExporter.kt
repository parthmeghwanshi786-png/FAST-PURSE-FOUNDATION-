package com.fastpurse.app.export

import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import androidx.core.content.FileProvider
import com.fastpurse.app.data.local.CustomerEntity
import com.fastpurse.app.data.local.EmiCollectionEntity
import java.io.File
import java.io.FileOutputStream
import java.text.NumberFormat
import java.util.Locale

object ReportExporter {

    private fun formatCurrency(amount: Double): String {
        val fmt = NumberFormat.getCurrencyInstance(Locale("en", "IN"))
        return fmt.format(amount)
    }

    fun exportCollectionsPdf(
        context: Context,
        title: String,
        collections: List<EmiCollectionEntity>,
        customers: List<CustomerEntity>
    ): File {
        val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(exportDir, "FastPurse_Report_${System.currentTimeMillis()}.pdf")

        val doc = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(595, 842, 1).create()
        var page = doc.startPage(pageInfo)
        var canvas: Canvas = page.canvas

        val headerPaint = Paint().apply {
            color = Color.rgb(6, 95, 70)
            textSize = 16f
            isFakeBoldText = true
        }
        val bodyPaint = Paint().apply {
            color = Color.rgb(15, 23, 42)
            textSize = 9.5f
        }
        val rightPaint = Paint().apply {
            color = Color.rgb(15, 23, 42)
            textSize = 9.5f
            textAlign = Paint.Align.RIGHT
        }
        val boldPaint = Paint().apply {
            color = Color.rgb(15, 23, 42)
            textSize = 9.5f
            isFakeBoldText = true
        }
        val boldRightPaint = Paint().apply {
            color = Color.rgb(15, 23, 42)
            textSize = 9.5f
            isFakeBoldText = true
            textAlign = Paint.Align.RIGHT
        }
        val linePaint = Paint().apply {
            color = Color.rgb(226, 232, 240)
            strokeWidth = 1f
        }

        fun drawHeader(c: Canvas): Float {
            c.drawText("FAST PURSE — $title", 28f, 42f, headerPaint)
            val totalCollected = collections.sumOf { it.amountCollected }
            val totalOutstanding = customers.sumOf { it.remainingBalance }
            c.drawText("Total Collected: ${formatCurrency(totalCollected)}", 28f, 64f, boldPaint)
            c.drawText("Total Outstanding: ${formatCurrency(totalOutstanding)}", 310f, 64f, boldPaint)

            val headerY = 90f
            c.drawText("Date", 28f, headerY, boldPaint)
            c.drawText("Receipt", 92f, headerY, boldPaint)
            c.drawText("Customer", 185f, headerY, boldPaint)
            c.drawText("Employee", 300f, headerY, boldPaint)
            c.drawText("EMI", 465f, headerY, boldRightPaint)
            c.drawText("Balance", 565f, headerY, boldRightPaint)
            c.drawLine(28f, headerY + 6f, 565f, headerY + 6f, linePaint)
            return headerY + 20f
        }

        var y = drawHeader(canvas)

        if (collections.isEmpty()) {
            canvas.drawText("No collection records for selected period.", 28f, y + 10f, bodyPaint)
        } else {
            collections.forEach { item ->
                if (y > 790f) {
                    doc.finishPage(page)
                    page = doc.startPage(pageInfo)
                    canvas = page.canvas
                    y = drawHeader(canvas)
                }
                canvas.drawText(item.collectionDate, 28f, y, bodyPaint)
                canvas.drawText(item.receiptNumber.take(15), 92f, y, bodyPaint)
                canvas.drawText(item.customerName.take(18), 185f, y, bodyPaint)
                canvas.drawText(item.collectedByEmployeeName.take(15), 300f, y, bodyPaint)
                canvas.drawText(formatCurrency(item.amountCollected), 465f, y, rightPaint)
                canvas.drawText(formatCurrency(item.remainingBalanceAfter), 565f, y, rightPaint)
                canvas.drawLine(28f, y + 5f, 565f, y + 5f, linePaint)
                y += 18f
            }
        }

        doc.finishPage(page)
        FileOutputStream(file).use { doc.writeTo(it) }
        doc.close()
        return file
    }

    fun exportCollectionsExcelXml(
        context: Context,
        title: String,
        collections: List<EmiCollectionEntity>
    ): File {
        val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(exportDir, "FastPurse_Report_${System.currentTimeMillis()}.csv")

        val sb = StringBuilder()
        // UTF-8 BOM so Microsoft Excel & Google Sheets open Hindi + ₹ cleanly without mojibake
        sb.append('\uFEFF')
        sb.append(csvRow(listOf("FAST PURSE", title)))
        sb.append(csvRow(listOf("Receipt No", "Date", "Time", "Customer", "Mobile", "Employee", "Amount Collected (INR)", "Previous Balance (INR)", "Remaining Balance (INR)")))

        collections.forEach { item ->
            sb.append(
                csvRow(
                    listOf(
                        item.receiptNumber,
                        item.collectionDate,
                        item.collectionTime,
                        item.customerName,
                        item.customerMobile,
                        item.collectedByEmployeeName,
                        String.format(Locale.US, "%.2f", item.amountCollected),
                        String.format(Locale.US, "%.2f", item.previousBalance),
                        String.format(Locale.US, "%.2f", item.remainingBalanceAfter)
                    )
                )
            )
        }

        val total = collections.sumOf { it.amountCollected }
        sb.append(csvRow(listOf("TOTAL", "", "", "${collections.size} entries", "", "", String.format(Locale.US, "%.2f", total), "", "")))

        file.writeText(sb.toString(), Charsets.UTF_8)
        return file
    }

    fun shareExportedFile(context: Context, file: File, mimeType: String) {
        val resolvedMime = if (file.extension.equals("csv", ignoreCase = true)) "text/csv" else mimeType
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = resolvedMime
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Share FAST PURSE Report"))
    }

    private fun csvRow(fields: List<String>): String =
        fields.joinToString(",") { value ->
            val escaped = value.replace("\"", "\"\"")
            "\"$escaped\""
        } + "\n"
}
