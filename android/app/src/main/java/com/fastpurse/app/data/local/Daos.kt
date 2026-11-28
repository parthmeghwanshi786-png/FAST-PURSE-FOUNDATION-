package com.fastpurse.app.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface AdminConfigDao {
    @Query("SELECT * FROM admin_config WHERE id = 1 LIMIT 1")
    suspend fun getAdminConfig(): AdminConfigEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAdminConfig(config: AdminConfigEntity)
}

@Dao
interface EmployeeDao {
    @Query("SELECT * FROM employees ORDER BY fullName ASC")
    fun observeAllEmployees(): Flow<List<EmployeeEntity>>

    @Query("SELECT * FROM employees ORDER BY fullName ASC")
    suspend fun getAllEmployeesOnce(): List<EmployeeEntity>

    @Query("SELECT * FROM employees WHERE loginId = :loginId LIMIT 1")
    suspend fun findByLoginId(loginId: String): EmployeeEntity?

    @Query("SELECT * FROM employees WHERE syncId = :syncId LIMIT 1")
    suspend fun findBySyncId(syncId: String): EmployeeEntity?

    @Query("SELECT * FROM employees WHERE id = :id LIMIT 1")
    suspend fun findById(id: Long): EmployeeEntity?

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(employee: EmployeeEntity): Long

    @Update
    suspend fun update(employee: EmployeeEntity)

    @Query("DELETE FROM employees WHERE id = :employeeId")
    suspend fun deleteById(employeeId: Long)

    @Query("SELECT COUNT(*) FROM customers WHERE assignedEmployeeId = :employeeId")
    suspend fun countAssignedCustomers(employeeId: Long): Int

    @Query("SELECT * FROM employees WHERE syncedAt IS NULL OR updatedAt > syncedAt")
    suspend fun getUnsyncedEmployees(): List<EmployeeEntity>

    @Query("UPDATE employees SET syncedAt = :syncedAt WHERE syncId = :syncId")
    suspend fun markSynced(syncId: String, syncedAt: Long)
}

@Dao
interface CustomerDao {
    @Query("SELECT * FROM customers ORDER BY isClosed ASC, fullName ASC")
    fun observeAllCustomers(): Flow<List<CustomerEntity>>

    @Query("SELECT * FROM customers WHERE assignedEmployeeId = :employeeId ORDER BY isClosed ASC, fullName ASC")
    fun observeCustomersForEmployee(employeeId: Long): Flow<List<CustomerEntity>>

    @Query("SELECT * FROM customers ORDER BY fullName ASC")
    suspend fun getAllCustomersOnce(): List<CustomerEntity>

    @Query("SELECT * FROM customers WHERE id = :id LIMIT 1")
    suspend fun findById(id: Long): CustomerEntity?

    @Query("SELECT * FROM customers WHERE syncId = :syncId LIMIT 1")
    suspend fun findBySyncId(syncId: String): CustomerEntity?

    @Query("SELECT * FROM customers WHERE mobileNumber = :mobile LIMIT 1")
    suspend fun findByMobile(mobile: String): CustomerEntity?

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(customer: CustomerEntity): Long

    @Update
    suspend fun update(customer: CustomerEntity)

    @Query("SELECT * FROM customers WHERE syncedAt IS NULL OR updatedAt > syncedAt")
    suspend fun getUnsyncedCustomers(): List<CustomerEntity>

    @Query("UPDATE customers SET syncedAt = :syncedAt WHERE syncId = :syncId")
    suspend fun markSynced(syncId: String, syncedAt: Long)
}

@Dao
interface EmiCollectionDao {
    @Query("SELECT * FROM emi_collections ORDER BY collectedAtMillis DESC")
    fun observeAllCollections(): Flow<List<EmiCollectionEntity>>

    @Query("SELECT * FROM emi_collections WHERE collectedByEmployeeId = :employeeId ORDER BY collectedAtMillis DESC")
    fun observeCollectionsForEmployee(employeeId: Long): Flow<List<EmiCollectionEntity>>

    @Query("SELECT * FROM emi_collections WHERE customerId = :customerId AND collectionDate = :date LIMIT 1")
    suspend fun findCollectionForCustomerOnDate(customerId: Long, date: String): EmiCollectionEntity?

    @Query("SELECT * FROM emi_collections WHERE syncId = :syncId LIMIT 1")
    suspend fun findBySyncId(syncId: String): EmiCollectionEntity?

    @Query("SELECT * FROM emi_collections ORDER BY collectedAtMillis DESC")
    suspend fun getAllCollectionsOnce(): List<EmiCollectionEntity>

    @Query("SELECT * FROM emi_collections WHERE syncedAt IS NULL")
    suspend fun getUnsyncedCollections(): List<EmiCollectionEntity>

    @Query("UPDATE emi_collections SET syncedAt = :syncedAt WHERE syncId = :syncId")
    suspend fun markSynced(syncId: String, syncedAt: Long)

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(collection: EmiCollectionEntity): Long

    @Transaction
    suspend fun collectEmiAtomically(
        customerDao: CustomerDao,
        customerId: Long,
        employeeId: Long,
        employeeSyncId: String,
        employeeName: String,
        collectionDate: String,
        collectionTime: String,
        receiptNumber: String,
        customAmount: Double? = null
    ): EmiCollectionEntity {
        val existing = findCollectionForCustomerOnDate(customerId, collectionDate)
        if (existing != null) {
            throw IllegalStateException("DUPLICATE_EMI_TODAY")
        }
        val customer = customerDao.findById(customerId)
            ?: throw IllegalStateException("CUSTOMER_NOT_FOUND")
        if (customer.remainingBalance <= 0.0 || customer.isClosed) {
            throw IllegalStateException("LOAN_ALREADY_CLOSED")
        }

        val amountToCollect = if (customAmount != null) {
            require(customAmount > 0.0 && customAmount <= customer.remainingBalance) {
                "INVALID_CUSTOM_AMOUNT"
            }
            customAmount
        } else {
            minOf(customer.dailyEmiAmount, customer.remainingBalance)
        }
        val newBalance = (customer.remainingBalance - amountToCollect).coerceAtLeast(0.0)
        val now = System.currentTimeMillis()

        val updatedCustomer = customer.copy(
            remainingBalance = newBalance,
            isClosed = newBalance <= 0.0,
            updatedAt = now
        )
        customerDao.update(updatedCustomer)

        val record = EmiCollectionEntity(
            receiptNumber = receiptNumber,
            customerId = customer.id,
            customerSyncId = customer.syncId,
            customerName = customer.fullName,
            customerMobile = customer.mobileNumber,
            collectedByEmployeeId = employeeId,
            collectedByEmployeeSyncId = employeeSyncId,
            collectedByEmployeeName = employeeName,
            amountCollected = amountToCollect,
            previousBalance = customer.remainingBalance,
            remainingBalanceAfter = newBalance,
            collectionDate = collectionDate,
            collectionTime = collectionTime,
            collectedAtMillis = now
        )
        val insertedId = insert(record)
        return record.copy(id = insertedId)
    }
}
