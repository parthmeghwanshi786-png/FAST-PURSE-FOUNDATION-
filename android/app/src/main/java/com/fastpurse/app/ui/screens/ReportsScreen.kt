package com.fastpurse.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.fastpurse.app.R
import com.fastpurse.app.data.local.CustomerEntity
import com.fastpurse.app.data.local.EmiCollectionEntity
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

@Composable
fun ReportsScreen(
    collections: List<EmiCollectionEntity>,
    customers: List<CustomerEntity>,
    onExportPdf: (String, List<EmiCollectionEntity>) -> Unit,
    onExportExcel: (String, List<EmiCollectionEntity>) -> Unit
) {
    var reportMode by remember { mutableIntStateOf(0) } // 0 = Daily, 1 = Monthly, 2 = Employee-wise
    val today = remember { LocalDate.now().toString() }
    val monthPrefix = remember { today.substring(0, 7) }
    val inr = NumberFormat.getCurrencyInstance(Locale("en", "IN"))

    val filtered = when (reportMode) {
        0 -> collections.filter { it.collectionDate == today }
        1 -> collections.filter { it.collectionDate.startsWith(monthPrefix) }
        else -> collections
    }

    val totalCollected = filtered.sumOf { it.amountCollected }
    val totalOutstanding = customers.sumOf { it.remainingBalance }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TabRow(selectedTabIndex = reportMode) {
            Tab(selected = reportMode == 0, onClick = { reportMode = 0 }, text = { Text("Daily") })
            Tab(selected = reportMode == 1, onClick = { reportMode = 1 }, text = { Text("Monthly") })
            Tab(selected = reportMode == 2, onClick = { reportMode = 2 }, text = { Text("Employee") })
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text("Total Collected: ${inr.format(totalCollected)}", fontWeight = FontWeight.Bold)
                Text("Total Loan Outstanding: ${inr.format(totalOutstanding)}", fontWeight = FontWeight.SemiBold)
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Button(
                onClick = { onExportPdf("EMI Report", filtered) },
                modifier = Modifier.weight(1f).height(48.dp)
            ) { Text(stringResource(R.string.export_pdf)) }

            OutlinedButton(
                onClick = { onExportExcel("EMI Report", filtered) },
                modifier = Modifier.weight(1f).height(48.dp)
            ) { Text(stringResource(R.string.export_excel)) }
        }

        if (reportMode == 2) {
            val byEmployee = collections.groupBy { it.collectedByEmployeeName }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(byEmployee.entries.toList()) { (empName, items) ->
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column {
                                Text(empName, fontWeight = FontWeight.Bold)
                                Text("${items.size} collections", style = MaterialTheme.typography.bodyMedium)
                            }
                            Text(inr.format(items.sumOf { it.amountCollected }), fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(filtered, key = { it.id }) { item ->
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column {
                                Text(item.customerName, fontWeight = FontWeight.SemiBold)
                                Text("${item.receiptNumber} · ${item.collectionDate} ${item.collectionTime}", style = MaterialTheme.typography.bodyMedium)
                                Text("By ${item.collectedByEmployeeName}", style = MaterialTheme.typography.bodyMedium)
                            }
                            Text(inr.format(item.amountCollected), fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }
}
