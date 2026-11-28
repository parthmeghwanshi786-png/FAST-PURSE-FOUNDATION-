package com.fastpurse.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudSync
import androidx.compose.material.icons.filled.CurrencyRupee
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.fastpurse.app.R
import com.fastpurse.app.data.local.EmiCollectionEntity
import com.fastpurse.app.data.local.EmployeeEntity
import com.fastpurse.app.ui.viewmodel.DashboardMetrics
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

@Composable
fun DashboardScreen(
    metrics: DashboardMetrics,
    isAdmin: Boolean,
    employees: List<EmployeeEntity> = emptyList(),
    collections: List<EmiCollectionEntity> = emptyList(),
    onNavigateCollect: () -> Unit,
    onNavigateAddCustomer: () -> Unit,
    onNavigateReports: () -> Unit,
    onSyncBackup: () -> Unit
) {
    val inr = NumberFormat.getCurrencyInstance(Locale("en", "IN"))
    val today = remember { LocalDate.now().toString() }
    val todayCols = remember(collections, today) { collections.filter { it.collectionDate == today } }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primary)
        ) {
            Column(modifier = Modifier.padding(20.dp)) {
                Text(
                    text = stringResource(R.string.todays_collection),
                    color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.85f),
                    style = MaterialTheme.typography.bodyMedium
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = inr.format(metrics.todaysCollection),
                    color = MaterialTheme.colorScheme.onPrimary,
                    style = MaterialTheme.typography.headlineSmall
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    text = "${stringResource(R.string.monthly_collection)}: ${inr.format(metrics.monthlyCollection)}",
                    color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.9f),
                    style = MaterialTheme.typography.bodyMedium
                )
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            MetricBox(
                title = stringResource(R.string.total_customers),
                value = metrics.totalCustomers.toString(),
                modifier = Modifier.weight(1f)
            )
            MetricBox(
                title = stringResource(R.string.active_loans),
                value = metrics.activeLoans.toString(),
                modifier = Modifier.weight(1f)
            )
        }

        MetricBox(
            title = stringResource(R.string.total_outstanding),
            value = inr.format(metrics.totalOutstanding),
            modifier = Modifier.fillMaxWidth()
        )

        if (isAdmin && employees.isNotEmpty()) {
            Text(
                text = "Agent-Wise Today Collection (Separate)",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold
            )
            employees.forEach { emp ->
                val empCols = todayCols.filter { it.collectedByEmployeeId == emp.id }
                val empTotal = empCols.sumOf { it.amountCollected }
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column {
                            Text(emp.fullName, fontWeight = FontWeight.Bold)
                            Text("${empCols.size} collections · ${emp.loginId}", style = MaterialTheme.typography.bodySmall)
                        }
                        Text(inr.format(empTotal), fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }

        Spacer(Modifier.height(4.dp))

        Button(
            onClick = onNavigateCollect,
            modifier = Modifier.fillMaxWidth().height(56.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            Icon(Icons.Default.CurrencyRupee, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text(stringResource(R.string.collect_emi), fontWeight = FontWeight.Bold)
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            OutlinedButton(
                onClick = onNavigateAddCustomer,
                modifier = Modifier.weight(1f).height(52.dp),
                shape = RoundedCornerShape(12.dp)
            ) {
                Icon(Icons.Default.PersonAdd, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.add_customer))
            }

            OutlinedButton(
                onClick = onSyncBackup,
                modifier = Modifier.weight(1f).height(52.dp),
                shape = RoundedCornerShape(12.dp)
            ) {
                Icon(Icons.Default.CloudSync, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.sync_now))
            }
        }

        if (isAdmin) {
            FilledTonalButton(
                onClick = onNavigateReports,
                modifier = Modifier.fillMaxWidth().height(52.dp),
                shape = RoundedCornerShape(12.dp)
            ) {
                Text(stringResource(R.string.reports), fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun MetricBox(title: String, value: String, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(title, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(6.dp))
            Text(value, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }
    }
}
