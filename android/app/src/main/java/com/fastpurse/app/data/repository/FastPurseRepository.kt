package com.fastpurse.app.data.repository

import com.fastpurse.app.data.local.AdminConfigEntity
import com.fastpurse.app.data.local.CustomerEntity
import com.fastpurse.app.data.local.EmiCollectionEntity
import com.fastpurse.app.data.local.EmployeeEntity
import com.fastpurse.app.data.local.FastPurseDatabase
import com.fastpurse.app.data.security.PasswordSecurity
import kotlinx.coroutines.flow.Flow
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.util.UUID

sealed interface AuthSession {
    data class Admin(val loginId: String, val name: String) : AuthSession
    data class Employee(val employee: EmployeeEntity) : AuthSession
}

class FastPurseRepository(private val db: FastPurseDatabase) {

    fun observeEmployees(): Flow<List<EmployeeEntity>> = db.employeeDao().observeAllEmployees()
    fun observeAllCustomers(): Flow<List<CustomerEntity>> = db.customerDao().observeAllCustomers()
    fun observeEmployeeCustomers(employeeId: Long): Flow<List<CustomerEntity>> =
        db.customerDao().observeCustomersForEmployee(employeeId)
    fun observeAllCollections(): Flow<List<EmiCollectionEntity>> = db.emiCollectionDao().observeAllCollections()
    fun observeEmployeeCollections(employeeId: Long): Flow<List<EmiCollectionEntity>> =
        db.emiCollectionDao().observeCollectionsForEmployee(employeeId)

    suspend fun isAdminConfigured(): Boolean = db.adminConfigDao().getAdminConfig() != null

    suspend fun setupInitialAdmin(loginId: String, name: String, password: String): Result<AuthSession.Admin> =
        runCatching {
            val existing = db.adminConfigDao().getAdminConfig()
            require(existing == null) { "ADMIN_ALREADY_CONFIGURED" }
            require(loginId.trim().length >= 3) { "INVALID_LOGIN_ID" }
            require(password.length >= 6) { "PASSWORD_TOO_SHORT" }

            val config = AdminConfigEntity(
                adminLoginId = loginId.trim().lowercase(),
                adminName = name.trim().ifBlank { "Administrator" },
                passwordHash = PasswordSecurity.hashPassword(password)
            )
            db.adminConfigDao().insertAdminConfig(config)
            AuthSession.Admin(config.adminLoginId, config.adminName)
        }

    suspend fun loginAdmin(loginId: String, password: String): Result<AuthSession.Admin> =
        runCatching {
            val config = db.adminConfigDao().getAdminConfig()
                ?: throw IllegalStateException("ADMIN_NOT_SETUP")
            if (config.adminLoginId != loginId.trim().lowercase() ||
                !PasswordSecurity.verifyPassword(password, config.passwordHash)
            ) {
                throw IllegalArgumentException("INVALID_CREDENTIALS")
            }
            AuthSession.Admin(config.adminLoginId, config.adminName)
        }

    suspend fun updateAdminCredentials(
        currentPassword: String,
        newLoginId: String,
        newName: String,
        newPassword: String?
    ): Result<AuthSession.Admin> = runCatching {
        val config = db.adminConfigDao().getAdminConfig()
            ?: throw IllegalStateException("ADMIN_NOT_SETUP")
        require(PasswordSecurity.verifyPassword(currentPassword, config.passwordHash)) {
            "INVALID_CURRENT_PASSWORD"
        }
        val cleanLogin = newLoginId.trim().lowercase()
        val cleanName = newName.trim().ifBlank { config.adminName }
        require(cleanLogin.length >= 3) { "INVALID_LOGIN_ID" }

        val nextHash = if (!newPassword.isNullOrBlank()) {
            require(newPassword.length >= 6) { "PASSWORD_TOO_SHORT" }
            PasswordSecurity.hashPassword(newPassword)
        } else {
            config.passwordHash
        }

        val updated = config.copy(
            adminLoginId = cleanLogin,
            adminName = cleanName,
            passwordHash = nextHash
        )
        db.adminConfigDao().insertAdminConfig(updated)
        AuthSession.Admin(updated.adminLoginId, updated.adminName)
    }

    suspend fun loginEmployee(loginId: String, password: String): Result<AuthSession.Employee> =
        runCatching {
            val emp = db.employeeDao().findByLoginId(loginId.trim().lowercase())
                ?: throw IllegalArgumentException("INVALID_CREDENTIALS")
            if (!emp.isActive) throw IllegalStateException("EMPLOYEE_DISABLED")
            if (!PasswordSecurity.verifyPassword(password, emp.passwordHash)) {
                throw IllegalArgumentException("INVALID_CREDENTIALS")
            }
            AuthSession.Employee(emp)
        }

    suspend fun addEmployee(
        fullName: String,
        loginId: String,
        mobile: String,
        rawPassword: String
    ): Result<Long> = runCatching {
        val cleanName = fullName.trim()
        val cleanLogin = loginId.trim().lowercase()
        val cleanMobile = mobile.filter { it.isDigit() }
        require(cleanName.length >= 2) { "INVALID_NAME" }
        require(cleanLogin.length >= 3) { "INVALID_LOGIN_ID" }
        require(cleanMobile.length == 10) { "INVALID_MOBILE" }
        require(rawPassword.length >= 6) { "PASSWORD_TOO_SHORT" }
        require(db.employeeDao().findByLoginId(cleanLogin) == null) { "LOGIN_ID_EXISTS" }

        db.employeeDao().insert(
            EmployeeEntity(
                fullName = cleanName,
                loginId = cleanLogin,
                mobileNumber = cleanMobile,
                passwordHash = PasswordSecurity.hashPassword(rawPassword)
            )
        )
    }

    suspend fun updateEmployee(
        employee: EmployeeEntity,
        fullName: String,
        mobile: String,
        isActive: Boolean,
        newPassword: String?
    ): Result<Unit> = runCatching {
        val cleanName = fullName.trim()
        val cleanMobile = mobile.filter { it.isDigit() }
        require(cleanName.length >= 2) { "INVALID_NAME" }
        require(cleanMobile.length == 10) { "INVALID_MOBILE" }
        val updatedHash = if (!newPassword.isNullOrBlank()) {
            require(newPassword.length >= 6) { "PASSWORD_TOO_SHORT" }
            PasswordSecurity.hashPassword(newPassword)
        } else {
            employee.passwordHash
        }
        db.employeeDao().update(
            employee.copy(
                fullName = cleanName,
                mobileNumber = cleanMobile,
                isActive = isActive,
                passwordHash = updatedHash,
                updatedAt = System.currentTimeMillis()
            )
        )
    }

    suspend fun removeEmployee(employeeId: Long): Result<Unit> = runCatching {
        val assignedCount = db.employeeDao().countAssignedCustomers(employeeId)
        require(assignedCount == 0) { "EMPLOYEE_HAS_CUSTOMERS" }
        db.employeeDao().deleteById(employeeId)
    }

    suspend fun addCustomer(
        fullName: String,
        mobile: String,
        address: String,
        loanAmount: Double,
        dailyEmiAmount: Double,
        loanStartDate: String,
        assignedEmployeeId: Long
    ): Result<Long> = runCatching {
        val cleanName = fullName.trim()
        val cleanMobile = mobile.filter { it.isDigit() }
        val cleanAddress = address.trim()
        require(cleanName.length >= 2) { "INVALID_NAME" }
        require(cleanMobile.length == 10) { "INVALID_MOBILE" }
        require(cleanAddress.length >= 4) { "INVALID_ADDRESS" }
        require(loanAmount > 0.0) { "INVALID_LOAN_AMOUNT" }
        require(dailyEmiAmount > 0.0 && dailyEmiAmount <= loanAmount) { "INVALID_EMI_AMOUNT" }

        val employee = db.employeeDao().findById(assignedEmployeeId)
            ?: throw IllegalArgumentException("EMPLOYEE_NOT_FOUND")

        db.customerDao().insert(
            CustomerEntity(
                fullName = cleanName,
                mobileNumber = cleanMobile,
                address = cleanAddress,
                loanAmount = loanAmount,
                dailyEmiAmount = dailyEmiAmount,
                loanStartDate = loanStartDate,
                remainingBalance = loanAmount,
                assignedEmployeeId = employee.id,
                assignedEmployeeName = employee.fullName
            )
        )
    }

    suspend fun collectDailyEmi(
        customerId: Long,
        collectorId: Long,
        collectorSyncId: String,
        collectorName: String,
        customAmount: Double? = null
    ): Result<EmiCollectionEntity> = runCatching {
        val today = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE)
        val nowTime = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm:ss"))
        val receipt = "FP-${today.replace("-", "")}-${UUID.randomUUID().toString().take(6).uppercase()}"

        db.emiCollectionDao().collectEmiAtomically(
            customerDao = db.customerDao(),
            customerId = customerId,
            employeeId = collectorId,
            employeeSyncId = collectorSyncId,
            employeeName = collectorName,
            collectionDate = today,
            collectionTime = nowTime,
            receiptNumber = receipt,
            customAmount = customAmount
        )
    }
}
