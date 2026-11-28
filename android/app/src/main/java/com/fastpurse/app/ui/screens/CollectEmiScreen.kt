package com.fastpurse.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.fastpurse.app.R
import com.fastpurse.app.data.local.CustomerEntity
import com.fastpurse.app.data.local.EmiCollectionEntity
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

@Composable
fun CollectEmiScreen(
    customers: List<CustomerEntity>,
    collections: List<EmiCollectionEntity>,
    latestReceipt: EmiCollectionEntity?,
    onCollectEmi: (CustomerEntity, Double?) -> Unit,
    onDismissReceipt: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    val customAmounts = remember { mutableStateMapOf<Long, String>() }
    val today = remember { LocalDate.now().toString() }
    val paidTodayCustomerIds = remember(collections) {
        collections.filter { it.collectionDate == today }.map { it.customerId }.toSet()
    }
    val inr = NumberFormat.getCurrencyInstance(Locale("en", "IN"))

    val activeMatches = customers.filter {
        !it.isClosed && it.remainingBalance > 0 &&
            (query.isBlank() || it.fullName.contains(query, ignoreCase = true) || it.mobileNumber.contains(query))
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            label = { Text(stringResource(R.string.search_customer_hint)) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(12.dp))

        LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            items(activeMatches, key = { it.id }) { cust ->
                val alreadyPaidToday = paidTodayCustomerIds.contains(cust.id)
                val defaultDue = minOf(cust.dailyEmiAmount, cust.remainingBalance)
                val inputText = customAmounts[cust.id] ?: defaultDue.toBigDecimal().stripTrailingZeros().toPlainString()
                val parsedAmount = inputText.toDoubleOrNull()
                val isAmountValid = parsedAmount != null && parsedAmount > 0.0 && parsedAmount <= cust.remainingBalance

                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(cust.fullName, style = MaterialTheme.typography.titleMedium)
                        Text("${cust.mobileNumber} · ${cust.address}", style = MaterialTheme.typography.bodyMedium)
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "Scheduled EMI: ${inr.format(defaultDue)} · Remaining: ${inr.format(cust.remainingBalance)}",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold
                        )
                        if (!alreadyPaidToday) {
                            Spacer(Modifier.height(10.dp))
                            OutlinedTextField(
                                value = inputText,
                                onValueChange = { customAmounts[cust.id] = it },
                                label = { Text("Custom Amount (₹)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                isError = !isAmountValid,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                        Spacer(Modifier.height(12.dp))
                        Button(
                            onClick = {
                                if (isAmountValid) {
                                    onCollectEmi(cust, parsedAmount)
                                    customAmounts.remove(cust.id)
                                }
                            },
                            enabled = !alreadyPaidToday && isAmountValid,
                            modifier = Modifier.fillMaxWidth().height(52.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Text(
                                if (alreadyPaidToday) {
                                    "Collected Today"
                                } else {
                                    "Collect ${inr.format(parsedAmount ?: defaultDue)}"
                                },
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }
    }

    if (latestReceipt != null) {
        AlertDialog(
            onDismissRequest = onDismissReceipt,
            title = { Text(stringResource(R.string.payment_receipt)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Receipt No: ${latestReceipt.receiptNumber}", fontWeight = FontWeight.Bold)
                    Text("Customer: ${latestReceipt.customerName} (${latestReceipt.customerMobile})")
                    Text("Amount Paid: ${inr.format(latestReceipt.amountCollected)}", fontWeight = FontWeight.Bold)
                    Text("Previous Balance: ${inr.format(latestReceipt.previousBalance)}")
                    Text("Closing Balance: ${inr.format(latestReceipt.remainingBalanceAfter)}", fontWeight = FontWeight.Bold)
                    Text("Date & Time: ${latestReceipt.collectionDate} ${latestReceipt.collectionTime}")
                    Text("Collected By: ${latestReceipt.collectedByEmployeeName}")
                }
            },
            confirmButton = {
                Button(onClick = onDismissReceipt) { Text("Done") }
            }
        )
    }
}
