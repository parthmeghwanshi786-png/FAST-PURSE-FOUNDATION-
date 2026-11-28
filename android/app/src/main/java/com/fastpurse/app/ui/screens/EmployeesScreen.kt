package com.fastpurse.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Key
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.fastpurse.app.R
import com.fastpurse.app.data.local.EmployeeEntity

@Composable
fun EmployeesScreen(
    employees: List<EmployeeEntity>,
    currentAdminLoginId: String,
    currentAdminName: String,
    onAddEmployee: (String, String, String, String) -> Unit,
    onDeleteEmployee: (Long) -> Unit,
    onUpdateAdminCredentials: (String, String, String, String?) -> Unit
) {
    var showAdd by remember { mutableStateOf(false) }
    var showAdminCreds by remember { mutableStateOf(false) }

    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { showAdd = true },
                icon = { Icon(Icons.Default.Add, contentDescription = null) },
                text = { Text(stringResource(R.string.add_employee)) }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(padding).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            OutlinedButton(
                onClick = { showAdminCreds = true },
                modifier = Modifier.fillMaxWidth().height(50.dp)
            ) {
                Icon(Icons.Default.Key, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text("Change Admin Login ID & Password", fontWeight = FontWeight.SemiBold)
            }

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(employees, key = { it.id }) { emp ->
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(emp.fullName, fontWeight = FontWeight.Bold)
                                Text("ID: ${emp.loginId} · ${emp.mobileNumber}", style = MaterialTheme.typography.bodyMedium)
                            }
                            IconButton(onClick = { onDeleteEmployee(emp.id) }) {
                                Icon(Icons.Default.Delete, contentDescription = "Remove Employee")
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAdd) {
        var name by remember { mutableStateOf("") }
        var loginId by remember { mutableStateOf("") }
        var mobile by remember { mutableStateOf("") }
        var password by remember { mutableStateOf("") }

        AlertDialog(
            onDismissRequest = { showAdd = false },
            title = { Text(stringResource(R.string.add_employee)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Full Name") }, singleLine = true)
                    OutlinedTextField(value = loginId, onValueChange = { loginId = it }, label = { Text("Login ID") }, singleLine = true)
                    OutlinedTextField(value = mobile, onValueChange = { mobile = it }, label = { Text("10-digit Mobile") }, singleLine = true)
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Password (min 6 chars)") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    onAddEmployee(name, loginId, mobile, password)
                    showAdd = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showAdd = false }) { Text("Cancel") } }
        )
    }

    if (showAdminCreds) {
        var currentPass by remember { mutableStateOf("") }
        var newName by remember { mutableStateOf(currentAdminName) }
        var newLoginId by remember { mutableStateOf(currentAdminLoginId) }
        var newPassword by remember { mutableStateOf("") }

        AlertDialog(
            onDismissRequest = { showAdminCreds = false },
            title = { Text("Change Admin ID & Password") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = currentPass,
                        onValueChange = { currentPass = it },
                        label = { Text("Current Password") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = newName,
                        onValueChange = { newName = it },
                        label = { Text("Admin Name") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = newLoginId,
                        onValueChange = { newLoginId = it },
                        label = { Text("New Login ID") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = newPassword,
                        onValueChange = { newPassword = it },
                        label = { Text("New Password (optional, min 6)") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    onUpdateAdminCredentials(currentPass, newLoginId, newName, newPassword.ifBlank { null })
                    showAdminCreds = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showAdminCreds = false }) { Text("Cancel") } }
        )
    }
}
