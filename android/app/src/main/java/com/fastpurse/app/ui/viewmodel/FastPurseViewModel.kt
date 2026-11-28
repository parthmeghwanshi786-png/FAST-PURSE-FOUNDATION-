package com.fastpurse.app.ui.viewmodel

import android.app.Application
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.fastpurse.app.data.local.CustomerEntity
import com.fastpurse.app.data.local.EmiCollectionEntity
import com.fastpurse.app.data.local.EmployeeEntity
import com.fastpurse.app.data.local.FastPurseDatabase
import com.fastpurse.app.data.repository.AuthSession
import com.fastpurse.app.data.repository.FastPurseRepository
import com.fastpurse.app.data.sync.CloudSyncManager
import com.fastpurse.app.export.ReportExporter
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.format.DateTimeFormatter

data class DashboardMetrics(
    val totalCustomers: Int = 0,
    val activeLoans: Int = 0,
    val todaysCollection: Double = 0.0,
    val monthlyCollection: Double = 0.0,
    val totalOutstanding: Double = 0.0,
    val totalCollected: Double = 0.0
)

class FastPurseViewModel(application: Application) : AndroidViewModel(application) {
    private val db = FastPurseDatabase.getInstance(application)
    private val repo = FastPurseRepository(db)
    private val syncManager = CloudSyncManager(application, db)

    private val _isAdminConfigured = MutableStateFlow<Boolean?>(null)
    val isAdminConfigured: StateFlow<Boolean?> = _isAdminConfigured.asStateFlow()

    private val _session = MutableStateFlow<AuthSession?>(null)
    val session: StateFlow<AuthSession?> = _session.asStateFlow()

    private val _statusMessage = MutableStateFlow<String?>(null)
    val statusMessage: StateFlow<String?> = _statusMessage.asStateFlow()

    private val _latestReceipt = MutableStateFlow<EmiCollectionEntity?>(null)
    val latestReceipt: StateFlow<EmiCollectionEntity?> = _latestReceipt.asStateFlow()

    private val _isHindi = MutableStateFlow(false)
    val isHindi: StateFlow<Boolean> = _isHindi.asStateFlow()

    val employees: StateFlow<List<EmployeeEntity>> = repo.observeEmployees()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val customers: StateFlow<List<CustomerEntity>> = repo.observeAllCustomers()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val collections: StateFlow<List<EmiCollectionEntity>> = repo.observeAllCollections()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val dashboardMetrics: StateFlow<DashboardMetrics> = combine(customers, collections, session) { custs, cols, sess ->
        val visibleCustomers = when (sess) {
            is AuthSession.Employee -> custs.filter { it.assignedEmployeeId == sess.employee.id }
            else -> custs
        }
        val visibleCollections = when (sess) {
            is AuthSession.Employee -> cols.filter { it.collectedByEmployeeId == sess.employee.id }
            else -> cols
        }
        val today = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE)
        val monthPrefix = today.substring(0, 7)

        DashboardMetrics(
            totalCustomers = visibleCustomers.size,
            activeLoans = visibleCustomers.count { !it.isClosed && it.remainingBalance > 0.0 },
            todaysCollection = visibleCollections.filter { it.collectionDate == today }.sumOf { it.amountCollected },
            monthlyCollection = visibleCollections.filter { it.collectionDate.startsWith(monthPrefix) }.sumOf { it.amountCollected },
            totalOutstanding = visibleCustomers.sumOf { it.remainingBalance },
            totalCollected = visibleCollections.sumOf { it.amountCollected }
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), DashboardMetrics())

    init {
        viewModelScope.launch {
            _isAdminConfigured.value = repo.isAdminConfigured()
        }
    }

    fun toggleLanguage() {
        val nextHindi = !_isHindi.value
        _isHindi.value = nextHindi
        val tag = if (nextHindi) "hi" else "en"
        AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(tag))
    }

    fun clearStatus() {
        _statusMessage.value = null
    }

    fun dismissReceipt() {
        _latestReceipt.value = null
    }

    fun setupAdmin(loginId: String, name: String, password: String) {
        viewModelScope.launch {
            repo.setupInitialAdmin(loginId, name, password)
                .onSuccess {
                    _isAdminConfigured.value = true
                    _session.value = it
                }
                .onFailure { _statusMessage.value = it.message ?: "Admin setup failed" }
        }
    }

    fun loginAsAdmin(loginId: String, password: String) {
        viewModelScope.launch {
            repo.loginAdmin(loginId, password)
                .onSuccess { _session.value = it }
                .onFailure { _statusMessage.value = "Invalid Admin credentials" }
        }
    }

    fun loginAsEmployee(loginId: String, password: String) {
        viewModelScope.launch {
            repo.loginEmployee(loginId, password)
                .onSuccess { _session.value = it }
                .onFailure { _statusMessage.value = it.message ?: "Invalid Employee credentials" }
        }
    }

    fun updateAdminCredentials(currentPassword: String, newLoginId: String, newName: String, newPassword: String?) {
        viewModelScope.launch {
            repo.updateAdminCredentials(currentPassword, newLoginId, newName, newPassword)
                .onSuccess { updated ->
                    _session.value = updated
                    _statusMessage.value = "Admin Login ID & Password updated"
                }
                .onFailure { err ->
                    _statusMessage.value = err.message ?: "Failed to update admin credentials"
                }
        }
    }

    fun logout() {
        _session.value = null
        _latestReceipt.value = null
    }

    fun addEmployee(name: String, loginId: String, mobile: String, password: String) {
        viewModelScope.launch {
            repo.addEmployee(name, loginId, mobile, password)
                .onSuccess { _statusMessage.value = "Employee added successfully" }
                .onFailure { _statusMessage.value = it.message ?: "Failed to add employee" }
        }
    }

    fun updateEmployee(emp: EmployeeEntity, name: String, mobile: String, active: Boolean, newPass: String?) {
        viewModelScope.launch {
            repo.updateEmployee(emp, name, mobile, active, newPass)
                .onSuccess { _statusMessage.value = "Employee updated" }
                .onFailure { _statusMessage.value = it.message ?: "Failed to update employee" }
        }
    }

    fun deleteEmployee(empId: Long) {
        viewModelScope.launch {
            repo.removeEmployee(empId)
                .onSuccess { _statusMessage.value = "Employee removed" }
                .onFailure { _statusMessage.value = it.message ?: "Cannot remove employee with assigned customers" }
        }
    }

    fun addCustomer(
        name: String,
        mobile: String,
        address: String,
        loanAmount: Double,
        dailyEmi: Double,
        startDate: String,
        assignedEmployeeId: Long
    ) {
        viewModelScope.launch {
            repo.addCustomer(name, mobile, address, loanAmount, dailyEmi, startDate, assignedEmployeeId)
                .onSuccess { _statusMessage.value = "Customer added to ledger" }
                .onFailure { _statusMessage.value = it.message ?: "Invalid customer details" }
        }
    }

    fun collectEmi(customer: CustomerEntity, customAmount: Double? = null) {
        val currentSession = _session.value ?: return
        viewModelScope.launch {
            val (collectorId, collectorSyncId, collectorName) = when (currentSession) {
                is AuthSession.Employee -> Triple(
                    currentSession.employee.id,
                    currentSession.employee.syncId,
                    currentSession.employee.fullName
                )
                is AuthSession.Admin -> {
                    val assigned = employees.value.firstOrNull { it.id == customer.assignedEmployeeId }
                    Triple(
                        assigned?.id ?: customer.assignedEmployeeId,
                        assigned?.syncId ?: "admin-collector",
                        "${currentSession.name} (Admin)"
                    )
                }
            }
            repo.collectDailyEmi(customer.id, collectorId, collectorSyncId, collectorName, customAmount)
                .onSuccess { receipt -> _latestReceipt.value = receipt }
                .onFailure { err ->
                    _statusMessage.value = when (err.message) {
                        "DUPLICATE_EMI_TODAY" -> "Duplicate EMI blocked: already collected today for ${customer.fullName}"
                        "INVALID_CUSTOM_AMOUNT" -> "Enter an amount between 1 and remaining balance (${customer.remainingBalance})"
                        else -> err.message ?: "Collection failed"
                    }
                }
        }
    }

    fun exportPdf(title: String, filteredCollections: List<EmiCollectionEntity>) {
        val ctx = getApplication<Application>()
        val file = ReportExporter.exportCollectionsPdf(ctx, title, filteredCollections, customers.value)
        ReportExporter.shareExportedFile(ctx, file, "application/pdf")
    }

    fun exportExcel(title: String, filteredCollections: List<EmiCollectionEntity>) {
        val ctx = getApplication<Application>()
        val file = ReportExporter.exportCollectionsExcelXml(ctx, title, filteredCollections)
        ReportExporter.shareExportedFile(ctx, file, "application/vnd.ms-excel")
    }

    fun syncCloudBackup(serverUrl: String) {
        viewModelScope.launch {
            syncManager.performIdempotentSync(serverUrl)
                .onSuccess { res ->
                    _statusMessage.value = "Sync complete: ${res.uploadedCount} uploaded, ${res.downloadedCount} pulled, ${res.skippedDuplicates} duplicates avoided"
                }
                .onFailure { err ->
                    _statusMessage.value = "Offline mode active (${err.message ?: "Sync skipped"})"
                }
        }
    }
}
