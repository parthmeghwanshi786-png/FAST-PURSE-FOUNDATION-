package com.fastpurse.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.fastpurse.app.R
import com.fastpurse.app.data.local.CustomerEntity
import com.fastpurse.app.data.local.EmployeeEntity
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

@Composable
fun CustomersScreen(
    customers: List<CustomerEntity>,
    employees: List<EmployeeEntity>,
    currentEmployeeId: Long?,
    onAddCustomer: (String, String, String, Double, Double, String, Long) -> Unit
) {
    var showAddDialog by remember { mutableStateOf(false) }
    var search by remember { mutableStateOf("") }
    val inr = NumberFormat.getCurrencyInstance(Locale("en", "IN"))

    val filtered = customers.filter {
        search.isBlank() ||
            it.fullName.contains(search, ignoreCase = true) ||
            it.mobileNumber.contains(search)
    }

    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { showAddDialog = true },
                icon = { Icon(Icons.Default.Add, contentDescription = null) },
                text = { Text(stringResource(R.string.add_customer)) }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp)
        ) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                label = { Text(stringResource(R.string.search_customer_hint)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(12.dp))
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(filtered, key = { it.id }) { cust ->
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(cust.fullName, style = MaterialTheme.typography.titleMedium)
                                Text(
                                    if (cust.isClosed) "CLOSED" else "ACTIVE",
                                    color = if (cust.isClosed) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.primary,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                            Text("${cust.mobileNumber} · ${cust.address}", style = MaterialTheme.typography.bodyMedium)
                            Spacer(Modifier.height(8.dp))
                            Text(
                                "Loan: ${inr.format(cust.loanAmount)} · Daily EMI: ${inr.format(cust.dailyEmiAmount)}",
                                style = MaterialTheme.typography.bodyMedium
                            )
                            Text(
                                "Remaining: ${inr.format(cust.remainingBalance)} · Agent: ${cust.assignedEmployeeName}",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }
        }
    }

    if (showAddDialog) {
        AddCustomerDialog(
            employees = employees,
            defaultEmployeeId = currentEmployeeId ?: employees.firstOrNull()?.id ?: 0L,
            onDismiss = { showAddDialog = false },
            onSave = { name, mobile, address, loan, emi, startDate, empId ->
                onAddCustomer(name, mobile, address, loan, emi, startDate, empId)
                showAddDialog = false
            }
        )
    }
}

@Composable
private fun AddCustomerDialog(
    employees: List<EmployeeEntity>,
    defaultEmployeeId: Long,
    onDismiss: () -> Unit,
    onSave: (String, String, String, Double, Double, String, Long) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var mobile by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var loanAmount by remember { mutableStateOf("") }
    var dailyEmi by remember { mutableStateOf("") }
    var startDate by remember { mutableStateOf(LocalDate.now().toString()) }
    var selectedEmpId by remember { mutableLongStateOf(defaultEmployeeId) }
    var empMenuExpanded by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.add_customer)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Customer Name") }, singleLine = true)
                OutlinedTextField(value = mobile, onValueChange = { mobile = it }, label = { Text("10-digit Mobile") }, singleLine = true)
                OutlinedTextField(value = address, onValueChange = { address = it }, label = { Text("Address") })
                OutlinedTextField(value = loanAmount, onValueChange = { loanAmount = it }, label = { Text("Loan Amount (₹)") }, singleLine = true)
                OutlinedTextField(value = dailyEmi, onValueChange = { dailyEmi = it }, label = { Text("Daily EMI (₹)") }, singleLine = true)
                OutlinedTextField(value = startDate, onValueChange = { startDate = it }, label = { Text("Start Date (YYYY-MM-DD)") }, singleLine = true)
                if (employees.isNotEmpty()) {
                    val currentName = employees.firstOrNull { it.id == selectedEmpId }?.fullName ?: employees.first().fullName
                    Box {
                        OutlinedButton(
                            onClick = { empMenuExpanded = true },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Assigned Employee: $currentName")
                        }
                        DropdownMenu(
                            expanded = empMenuExpanded,
                            onDismissRequest = { empMenuExpanded = false }
                        ) {
                            employees.forEach { emp ->
                                DropdownMenuItem(
                                    text = { Text("${emp.fullName} (${emp.loginId})") },
                                    onClick = {
                                        selectedEmpId = emp.id
                                        empMenuExpanded = false
                                    }
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                val loan = loanAmount.toDoubleOrNull() ?: 0.0
                val emi = dailyEmi.toDoubleOrNull() ?: 0.0
                if (loan > 0 && emi > 0 && selectedEmpId > 0) {
                    onSave(name, mobile, address, loan, emi, startDate, selectedEmpId)
                }
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
