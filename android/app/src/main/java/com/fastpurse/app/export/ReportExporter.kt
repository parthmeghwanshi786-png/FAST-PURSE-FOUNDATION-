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
            textSize = 18f
            isFakeBoldText = true
        }
        val bodyPaint = Paint().apply {
            color = Color.rgb(15, 23, 42)
            textSize = 10f
        }
        val boldPaint = Paint().apply {
            color = Color.rgb(15, 23, 42)
            textSize = 10f
            isFakeBoldText = true
        }

        var y = 48f
        canvas.drawText("FAST PURSE — $title", 36f, y, headerPaint)
        y += 22f

        val totalCollected = collections.sumOf { it.amountCollected }
        val totalOutstanding = customers.sumOf { it.remainingBalance }
        canvas.drawText("Total Collected: ${formatCurrency(totalCollected)}", 36f, y, boldPaint)
        canvas.drawText("Total Outstanding: ${formatCurrency(totalOutstanding)}", 300f, y, boldPaint)
        y += 24f

        canvas.drawText("Date", 36f, y, boldPaint)
        canvas.drawText("Receipt", 110f, y, boldPaint)
        canvas.drawText("Customer", 215f, y, boldPaint)
        canvas.drawText("Employee", 345f, y, boldPaint)
        canvas.drawText("EMI", 460f, y, boldPaint)
        canvas.drawText("Balance", 520f, y, boldPaint)
        y += 14f

        collections.forEach { item ->
            if (y > 790f) {
                doc.finishPage(page)
                page = doc.startPage(pageInfo)
                canvas = page.canvas
                y = 48f
            }
            canvas.drawText(item.collectionDate, 36f, y, bodyPaint)
            canvas.drawText(item.receiptNumber.take(15), 110f, y, bodyPaint)
            canvas.drawText(item.customerName.take(20), 215f, y, bodyPaint)
            canvas.drawText(item.collectedByEmployeeName.take(16), 345f, y, bodyPaint)
            canvas.drawText(formatCurrency(item.amountCollected), 460f, y, bodyPaint)
            canvas.drawText(formatCurrency(item.remainingBalanceAfter), 520f, y, bodyPaint)
            y += 16f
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
        val file = File(exportDir, "FastPurse_Report_${System.currentTimeMillis()}.xls")

        val sb = StringBuilder()
        sb.append("<?xml version=\"1.0\"?>\n")
        sb.append("<Workbook xmlns=\"urn:schemas-microsoft-com:office:spreadsheet\" ")
        sb.append("xmlns:ss=\"urn:schemas-microsoft-com:office:spreadsheet\">\n")
        sb.append("<Worksheet ss:Name=\"Collections\">\n<Table>\n")
        sb.append("<Row><Cell><Data ss:Type=\"String\">${escapeXml(title)}</Data></Cell></Row>\n")
        sb.append("<Row>")
        listOf("Receipt No", "Date", "Time", "Customer", "Mobile", "Employee", "Amount Collected", "Remaining Balance")
            .forEach { h -> sb.append("<Cell><Data ss:Type=\"String\">$h</Data></Cell>") }
        sb.append("</Row>\n")

        collections.forEach { item ->
            sb.append("<Row>")
            sb.append("<Cell><Data ss:Type=\"String\">${escapeXml(item.receiptNumber)}</Data></Cell>")
            sb.append("<Cell><Data ss:Type=\"String\">${escapeXml(item.collectionDate)}</Data></Cell>")
            sb.append("<Cell><Data ss:Type=\"String\">${escapeXml(item.collectionTime)}</Data></Cell>")
            sb.append("<Cell><Data ss:Type=\"String\">${escapeXml(item.customerName)}</Data></Cell>")
            sb.append("<Cell><Data ss:Type=\"String\">${escapeXml(item.customerMobile)}</Data></Cell>")
            sb.append("<Cell><Data ss:Type=\"String\">${escapeXml(item.collectedByEmployeeName)}</Data></Cell>")
            sb.append("<Cell><Data ss:Type=\"Number\">${item.amountCollected}</Data></Cell>")
            sb.append("<Cell><Data ss:Type=\"Number\">${item.remainingBalanceAfter}</Data></Cell>")
            sb.append("</Row>\n")
        }

        sb.append("</Table>\n</Worksheet>\n</Workbook>")
        file.writeText(sb.toString(), Charsets.UTF_8)
        return file
    }

    fun shareExportedFile(context: Context, file: File, mimeType: String) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Share FAST PURSE Report"))
    }

    private fun escapeXml(input: String): String = input
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
}
