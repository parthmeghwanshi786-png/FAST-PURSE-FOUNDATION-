package com.fastpurse.app.data.local

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey
import java.util.UUID

@Entity(tableName = "admin_config")
data class AdminConfigEntity(
    @PrimaryKey val id: Int = 1,
    val adminLoginId: String,
    val adminName: String,
    val passwordHash: String,
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "employees",
    indices = [
        Index(value = ["loginId"], unique = true),
        Index(value = ["syncId"], unique = true)
    ]
)
data class EmployeeEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String = UUID.randomUUID().toString(),
    val fullName: String,
    val loginId: String,
    val mobileNumber: String,
    val passwordHash: String,
    val isActive: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncedAt: Long? = null
)

@Entity(
    tableName = "customers",
    foreignKeys = [
        ForeignKey(
            entity = EmployeeEntity::class,
            parentColumns = ["id"],
            childColumns = ["assignedEmployeeId"],
            onDelete = ForeignKey.RESTRICT
        )
    ],
    indices = [
        Index(value = ["assignedEmployeeId"]),
        Index(value = ["mobileNumber"]),
        Index(value = ["syncId"], unique = true)
    ]
)
data class CustomerEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String = UUID.randomUUID().toString(),
    val fullName: String,
    val mobileNumber: String,
    val address: String,
    val loanAmount: Double,
    val dailyEmiAmount: Double,
    val loanStartDate: String, // yyyy-MM-dd
    val remainingBalance: Double,
    val assignedEmployeeId: Long,
    val assignedEmployeeName: String,
    val isClosed: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncedAt: Long? = null
)

@Entity(
    tableName = "emi_collections",
    foreignKeys = [
        ForeignKey(
            entity = CustomerEntity::class,
            parentColumns = ["id"],
            childColumns = ["customerId"],
            onDelete = ForeignKey.RESTRICT
        ),
        ForeignKey(
            entity = EmployeeEntity::class,
            parentColumns = ["id"],
            childColumns = ["collectedByEmployeeId"],
            onDelete = ForeignKey.RESTRICT
        )
    ],
    indices = [
        // Prevents duplicate EMI entries for the same customer on the same calendar date
        Index(value = ["customerId", "collectionDate"], unique = true),
        Index(value = ["receiptNumber"], unique = true),
        Index(value = ["syncId"], unique = true),
        Index(value = ["collectedByEmployeeId"]),
        Index(value = ["collectionDate"])
    ]
)
data class EmiCollectionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val syncId: String = UUID.randomUUID().toString(),
    val receiptNumber: String,
    val customerId: Long,
    val customerSyncId: String,
    val customerName: String,
    val customerMobile: String,
    val collectedByEmployeeId: Long,
    val collectedByEmployeeSyncId: String,
    val collectedByEmployeeName: String,
    val amountCollected: Double,
    val previousBalance: Double,
    val remainingBalanceAfter: Double,
    val collectionDate: String, // yyyy-MM-dd
    val collectionTime: String, // HH:mm:ss
    val collectedAtMillis: Long = System.currentTimeMillis(),
    val syncedAt: Long? = null
)
