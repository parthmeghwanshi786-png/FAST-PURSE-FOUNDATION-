package com.fastpurse.app

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Assessment
import androidx.compose.material.icons.filled.CurrencyRupee
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.People
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.compose.viewModel
import com.fastpurse.app.BuildConfig
import com.fastpurse.app.data.repository.AuthSession
import com.fastpurse.app.ui.screens.*
import com.fastpurse.app.ui.theme.FastPurseTheme
import com.fastpurse.app.ui.viewmodel.FastPurseViewModel

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            FastPurseTheme {
                FastPurseApp()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FastPurseApp(vm: FastPurseViewModel = viewModel()) {
    val isAdminConfigured by vm.isAdminConfigured.collectAsState()
    val session by vm.session.collectAsState()
    val statusMessage by vm.statusMessage.collectAsState()
    val latestReceipt by vm.latestReceipt.collectAsState()
    val isHindi by vm.isHindi.collectAsState()
    val metrics by vm.dashboardMetrics.collectAsState()
    val employees by vm.employees.collectAsState()
    val customers by vm.customers.collectAsState()
    val collections by vm.collections.collectAsState()

    val snackbarHostState = remember { SnackbarHostState() }
    LaunchedEffect(statusMessage) {
        statusMessage?.let {
            snackbarHostState.showSnackbar(it)
            vm.clearStatus()
        }
    }

    if (session == null) {
        Scaffold(snackbarHost = { SnackbarHost(snackbarHostState) }) { padding ->
            Surface(modifier = Modifier.padding(padding)) {
                LoginScreen(
                    isAdminConfigured = isAdminConfigured,
                    isHindi = isHindi,
                    onToggleLanguage = vm::toggleLanguage,
                    onSetupAdmin = vm::setupAdmin,
                    onAdminLogin = vm::loginAsAdmin,
                    onEmployeeLogin = vm::loginAsEmployee
                )
            }
        }
        return
    }

    val isAdmin = session is AuthSession.Admin
    val employeeId = (session as? AuthSession.Employee)?.employee?.id
    val visibleCustomers = if (isAdmin) customers else customers.filter { it.assignedEmployeeId == employeeId }
    val visibleCollections = if (isAdmin) collections else collections.filter { it.collectedByEmployeeId == employeeId }

    var activeTab by remember { mutableIntStateOf(0) }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.app_name)) },
                actions = {
                    TextButton(onClick = vm::toggleLanguage) {
                        Text(if (isHindi) "EN" else "हिन्दी")
                    }
                    IconButton(onClick = vm::logout) {
                        Icon(Icons.Default.Logout, contentDescription = stringResource(R.string.sign_out))
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = activeTab == 0,
                    onClick = { activeTab = 0 },
                    icon = { Icon(Icons.Default.Dashboard, contentDescription = null) },
                    label = { Text(stringResource(R.string.dashboard)) }
                )
                NavigationBarItem(
                    selected = activeTab == 1,
                    onClick = { activeTab = 1 },
                    icon = { Icon(Icons.Default.CurrencyRupee, contentDescription = null) },
                    label = { Text(stringResource(R.string.collect_emi)) }
                )
                NavigationBarItem(
                    selected = activeTab == 2,
                    onClick = { activeTab = 2 },
                    icon = { Icon(Icons.Default.People, contentDescription = null) },
                    label = { Text(stringResource(R.string.customers)) }
                )
                NavigationBarItem(
                    selected = activeTab == 3,
                    onClick = { activeTab = 3 },
                    icon = { Icon(Icons.Default.Assessment, contentDescription = null) },
                    label = { Text(stringResource(R.string.reports)) }
                )
                if (isAdmin) {
                    NavigationBarItem(
                        selected = activeTab == 4,
                        onClick = { activeTab = 4 },
                        icon = { Icon(Icons.Default.Group, contentDescription = null) },
                        label = { Text(stringResource(R.string.employees)) }
                    )
                }
            }
        }
    ) { padding ->
        Surface(modifier = Modifier.padding(padding)) {
            when (activeTab) {
                0 -> DashboardScreen(
                    metrics = metrics,
                    isAdmin = isAdmin,
                    employees = employees,
                    collections = visibleCollections,
                    onNavigateCollect = { activeTab = 1 },
                    onNavigateAddCustomer = { activeTab = 2 },
                    onNavigateReports = { activeTab = 3 },
                    onSyncBackup = { vm.syncCloudBackup(BuildConfig.CLOUD_SYNC_BASE_URL) }
                )
                1 -> CollectEmiScreen(
                    customers = visibleCustomers,
                    collections = visibleCollections,
                    latestReceipt = latestReceipt,
                    onCollectEmi = vm::collectEmi,
                    onDismissReceipt = vm::dismissReceipt
                )
                2 -> CustomersScreen(
                    customers = visibleCustomers,
                    employees = employees,
                    currentEmployeeId = employeeId,
                    onAddCustomer = vm::addCustomer
                )
                3 -> ReportsScreen(
                    collections = visibleCollections,
                    customers = visibleCustomers,
                    employees = employees,
                    isAdmin = isAdmin,
                    onExportPdf = vm::exportPdf,
                    onExportExcel = vm::exportExcel
                )
                4 -> if (isAdmin) {
                    val adminSession = session as AuthSession.Admin
                    EmployeesScreen(
                        employees = employees,
                        currentAdminLoginId = adminSession.loginId,
                        currentAdminName = adminSession.name,
                        onAddEmployee = vm::addEmployee,
                        onDeleteEmployee = vm::deleteEmployee,
                        onUpdateAdminCredentials = vm::updateAdminCredentials
                    )
                }
            }
        }
    }
}
