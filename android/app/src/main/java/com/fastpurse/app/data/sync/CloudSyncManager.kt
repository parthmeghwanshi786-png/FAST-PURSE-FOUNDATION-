package com.fastpurse.app.data.sync

import android.content.Context
import com.fastpurse.app.BuildConfig
import com.fastpurse.app.data.local.CustomerEntity
import com.fastpurse.app.data.local.EmiCollectionEntity
import com.fastpurse.app.data.local.EmployeeEntity
import com.fastpurse.app.data.local.FastPurseDatabase
import com.fastpurse.app.data.security.PasswordSecurity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

data class SyncResult(
    val uploadedCount: Int,
    val downloadedCount: Int,
    val skippedDuplicates: Int,
    val message: String
)

class CloudSyncManager(
    private val context: Context,
    private val database: FastPurseDatabase
) {
    suspend fun performIdempotentSync(serverBaseUrl: String = BuildConfig.CLOUD_SYNC_BASE_URL): Result<SyncResult> =
        withContext(Dispatchers.IO) {
            runCatching {
                val token = PasswordSecurity.getSyncToken(context)
                    ?: throw IllegalStateException("CLOUD_AUTH_REQUIRED")

                val employeeDao = database.employeeDao()
                val customerDao = database.customerDao()
                val collectionDao = database.emiCollectionDao()

                val unsyncedEmployees = employeeDao.getUnsyncedEmployees()
                val unsyncedCustomers = customerDao.getUnsyncedCustomers()
                val unsyncedCollections = collectionDao.getUnsyncedCollections()

                val payload = JSONObject().apply {
                    put("employees", JSONArray().apply {
                        unsyncedEmployees.forEach { e ->
                            put(JSONObject().apply {
                                put("syncId", e.syncId)
                                put("fullName", e.fullName)
                                put("loginId", e.loginId)
                                put("mobileNumber", e.mobileNumber)
                                put("passwordHash", e.passwordHash)
                                put("isActive", e.isActive)
                                put("updatedAt", e.updatedAt)
                            })
                        }
                    })
                    put("customers", JSONArray().apply {
                        unsyncedCustomers.forEach { c ->
                            put(JSONObject().apply {
                                put("syncId", c.syncId)
                                put("fullName", c.fullName)
                                put("mobileNumber", c.mobileNumber)
                                put("address", c.address)
                                put("loanAmount", c.loanAmount)
                                put("dailyEmiAmount", c.dailyEmiAmount)
                                put("loanStartDate", c.loanStartDate)
                                put("remainingBalance", c.remainingBalance)
                                put("assignedEmployeeSyncId", employeeDao.findById(c.assignedEmployeeId)?.syncId ?: "")
                                put("assignedEmployeeName", c.assignedEmployeeName)
                                put("isClosed", c.isClosed)
                                put("updatedAt", c.updatedAt)
                            })
                        }
                    })
                    put("collections", JSONArray().apply {
                        unsyncedCollections.forEach { p ->
                            put(JSONObject().apply {
                                put("syncId", p.syncId)
                                put("receiptNumber", p.receiptNumber)
                                put("customerSyncId", p.customerSyncId)
                                put("customerName", p.customerName)
                                put("customerMobile", p.customerMobile)
                                put("collectedByEmployeeSyncId", p.collectedByEmployeeSyncId)
                                put("collectedByEmployeeName", p.collectedByEmployeeName)
                                put("amountCollected", p.amountCollected)
                                put("previousBalance", p.previousBalance)
                                put("remainingBalanceAfter", p.remainingBalanceAfter)
                                put("collectionDate", p.collectionDate)
                                put("collectionTime", p.collectionTime)
                                put("collectedAtMillis", p.collectedAtMillis)
                            })
                        }
                    })
                }

                val url = URL("${serverBaseUrl.trimEnd('/')}/api/sync")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 15_000
                    readTimeout = 20_000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer $token")
                }

                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(payload.toString())
                }

                val statusCode = conn.responseCode
                val responseBody = BufferedReader(
                    InputStreamReader(
                        if (statusCode in 200..299) conn.inputStream else conn.errorStream,
                        Charsets.UTF_8
                    )
                ).use { it.readText() }

                if (statusCode !in 200..299) {
                    throw IllegalStateException("Sync HTTP $statusCode: $responseBody")
                }

                val json = JSONObject(responseBody)
                val now = System.currentTimeMillis()
                unsyncedEmployees.forEach { employeeDao.markSynced(it.syncId, now) }
                unsyncedCustomers.forEach { customerDao.markSynced(it.syncId, now) }
                unsyncedCollections.forEach { collectionDao.markSynced(it.syncId, now) }

                var downloaded = 0
                var skippedDuplicates = 0

                val serverEmployees = json.optJSONArray("employees") ?: JSONArray()
                for (i in 0 until serverEmployees.length()) {
                    val item = serverEmployees.getJSONObject(i)
                    val syncId = item.getString("syncId")
                    val existing = employeeDao.findBySyncId(syncId)
                    if (existing == null) {
                        employeeDao.insert(
                            EmployeeEntity(
                                syncId = syncId,
                                fullName = item.getString("fullName"),
                                loginId = item.getString("loginId"),
                                mobileNumber = item.getString("mobileNumber"),
                                passwordHash = item.optString("passwordHash", ""),
                                isActive = item.optBoolean("isActive", true),
                                updatedAt = item.optLong("updatedAt", now),
                                syncedAt = now
                            )
                        )
                        downloaded++
                    } else if (item.optLong("updatedAt", 0L) > existing.updatedAt) {
                        employeeDao.update(
                            existing.copy(
                                fullName = item.getString("fullName"),
                                mobileNumber = item.getString("mobileNumber"),
                                isActive = item.optBoolean("isActive", true),
                                updatedAt = item.optLong("updatedAt", now),
                                syncedAt = now
                            )
                        )
                        downloaded++
                    }
                }

                val serverCustomers = json.optJSONArray("customers") ?: JSONArray()
                for (i in 0 until serverCustomers.length()) {
                    val item = serverCustomers.getJSONObject(i)
                    val syncId = item.getString("syncId")
                    val emp = employeeDao.findBySyncId(item.optString("assignedEmployeeSyncId"))
                        ?: employeeDao.getAllEmployeesOnce().firstOrNull()
                        ?: continue
                    val existing = customerDao.findBySyncId(syncId)
                    if (existing == null) {
                        customerDao.insert(
                            CustomerEntity(
                                syncId = syncId,
                                fullName = item.getString("fullName"),
                                mobileNumber = item.getString("mobileNumber"),
                                address = item.getString("address"),
                                loanAmount = item.getDouble("loanAmount"),
                                dailyEmiAmount = item.getDouble("dailyEmiAmount"),
                                loanStartDate = item.getString("loanStartDate"),
                                remainingBalance = item.getDouble("remainingBalance"),
                                assignedEmployeeId = emp.id,
                                assignedEmployeeName = emp.fullName,
                                isClosed = item.optBoolean("isClosed", false),
                                updatedAt = item.optLong("updatedAt", now),
                                syncedAt = now
                            )
                        )
                        downloaded++
                    } else if (item.optLong("updatedAt", 0L) > existing.updatedAt) {
                        customerDao.update(
                            existing.copy(
                                fullName = item.getString("fullName"),
                                mobileNumber = item.getString("mobileNumber"),
                                address = item.getString("address"),
                                remainingBalance = item.getDouble("remainingBalance"),
                                isClosed = item.optBoolean("isClosed", false),
                                updatedAt = item.optLong("updatedAt", now),
                                syncedAt = now
                            )
                        )
                        downloaded++
                    }
                }

                val serverCollections = json.optJSONArray("collections") ?: JSONArray()
                for (i in 0 until serverCollections.length()) {
                    val item = serverCollections.getJSONObject(i)
                    val syncId = item.getString("syncId")
                    val cust = customerDao.findBySyncId(item.getString("customerSyncId")) ?: continue
                    val emp = employeeDao.findBySyncId(item.getString("collectedByEmployeeSyncId"))
                        ?: employeeDao.getAllEmployeesOnce().firstOrNull()
                        ?: continue
                    val collectionDate = item.getString("collectionDate")

                    val dupBySync = collectionDao.findBySyncId(syncId)
                    val dupByDate = collectionDao.findCollectionForCustomerOnDate(cust.id, collectionDate)
                    if (dupBySync != null || dupByDate != null) {
                        skippedDuplicates++
                        continue
                    }

                    collectionDao.insert(
                        EmiCollectionEntity(
                            syncId = syncId,
                            receiptNumber = item.getString("receiptNumber"),
                            customerId = cust.id,
                            customerSyncId = cust.syncId,
                            customerName = cust.fullName,
                            customerMobile = cust.mobileNumber,
                            collectedByEmployeeId = emp.id,
                            collectedByEmployeeSyncId = emp.syncId,
                            collectedByEmployeeName = emp.fullName,
                            amountCollected = item.getDouble("amountCollected"),
                            previousBalance = item.getDouble("previousBalance"),
                            remainingBalanceAfter = item.getDouble("remainingBalanceAfter"),
                            collectionDate = collectionDate,
                            collectionTime = item.getString("collectionTime"),
                            collectedAtMillis = item.optLong("collectedAtMillis", now),
                            syncedAt = now
                        )
                    )
                    downloaded++
                }

                SyncResult(
                    uploadedCount = unsyncedEmployees.size + unsyncedCustomers.size + unsyncedCollections.size,
                    downloadedCount = downloaded,
                    skippedDuplicates = skippedDuplicates,
                    message = "Synced successfully"
                )
            }
        }
}
