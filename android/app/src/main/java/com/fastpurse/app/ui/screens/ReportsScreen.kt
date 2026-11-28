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
import com.fastpurse.app.data.local.EmployeeEntity
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

@Composable
fun ReportsScreen(
    collections: List<EmiCollectionEntity>,
    customers: List<CustomerEntity>,
    employees: List<EmployeeEntity> = emptyList(),
    isAdmin: Boolean = true,
    onExportPdf: (String, List<EmiCollectionEntity>) -> Unit,
    onExportExcel: (String, List<EmiCollectionEntity>) -> Unit
) {
    var reportMode by remember { mutableIntStateOf(0) } // 0 = Daily, 1 = Monthly, 2 = Yearly, 3 = Agent-Wise
    var selectedAgentId by remember { mutableStateOf<Long?>(null) }
    val today = remember { LocalDate.now().toString() }
    val monthPrefix = remember { today.substring(0, 7) }
    val yearPrefix = remember { today.substring(0, 4) }
    val inr = NumberFormat.getCurrencyInstance(Locale("en", "IN"))

    val filtered = when (reportMode) {
        0 -> collections.filter {
            it.collectionDate == today && (selectedAgentId == null || it.collectedByEmployeeId == selectedAgentId)
        }
        1 -> collections.filter { it.collectionDate.startsWith(monthPrefix) }
        2 -> collections.filter { it.collectionDate.startsWith(yearPrefix) }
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
            Tab(selected = reportMode == 2, onClick = { reportMode = 2 }, text = { Text("Yearly") })
            if (isAdmin) {
                Tab(selected = reportMode == 3, onClick = { reportMode = 3 }, text = { Text("Agents") })
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                val summaryLabel = when (reportMode) {
                    1 -> "Monthly Total (All Agents)"
                    2 -> "Yearly Total (All Agents)"
                    else -> "Total Collected"
                }
                Text("$summaryLabel: ${inr.format(totalCollected)}", fontWeight = FontWeight.Bold)
                Text("Total Loan Outstanding: ${inr.format(totalOutstanding)}", fontWeight = FontWeight.SemiBold)
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            val reportTitle = when (reportMode) {
                0 -> "Daily Report $today"
                1 -> "Monthly Consolidated $monthPrefix"
                2 -> "Yearly Consolidated $yearPrefix"
                else -> "Agent Wise Report"
            }
            Button(
                onClick = { onExportPdf(reportTitle, filtered) },
                modifier = Modifier.weight(1f).height(48.dp)
            ) { Text(stringResource(R.string.export_pdf)) }

            OutlinedButton(
                onClick = { onExportExcel(reportTitle, filtered) },
                modifier = Modifier.weight(1f).height(48.dp)
            ) { Text(stringResource(R.string.export_excel)) }
        }

        if (reportMode == 0 && isAdmin && employees.isNotEmpty()) {
            val todayCols = collections.filter { it.collectionDate == today }
            Text("Agent-Wise Daily Breakdown (Tap to filter)", style = MaterialTheme.typography.labelLarge)
            employees.forEach { emp ->
                val empCols = todayCols.filter { it.collectedByEmployeeId == emp.id }
                val active = selectedAgentId == emp.id
                OutlinedCard(
                    onClick = { selectedAgentId = if (active) null else emp.id },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("${emp.fullName} (${empCols.size})", fontWeight = if (active) FontWeight.Bold else FontWeight.Medium)
                        Text(inr.format(empCols.sumOf { it.amountCollected }), fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        if (reportMode == 3) {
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
