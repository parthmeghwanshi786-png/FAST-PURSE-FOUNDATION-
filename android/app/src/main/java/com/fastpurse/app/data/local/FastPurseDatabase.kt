package com.fastpurse.app.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.fastpurse.app.data.security.PasswordSecurity
import net.sqlcipher.database.SupportFactory

@Database(
    entities = [
        AdminConfigEntity::class,
        EmployeeEntity::class,
        CustomerEntity::class,
        EmiCollectionEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class FastPurseDatabase : RoomDatabase() {
    abstract fun adminConfigDao(): AdminConfigDao
    abstract fun employeeDao(): EmployeeDao
    abstract fun customerDao(): CustomerDao
    abstract fun emiCollectionDao(): EmiCollectionDao

    companion object {
        @Volatile
        private var INSTANCE: FastPurseDatabase? = null

        fun getInstance(context: Context): FastPurseDatabase {
            return INSTANCE ?: synchronized(this) {
                val appContext = context.applicationContext
                val passphrase = PasswordSecurity.getOrCreateDatabasePassphrase(appContext)
                val factory = SupportFactory(passphrase)
                Room.databaseBuilder(
                    appContext,
                    FastPurseDatabase::class.java,
                    "fast_purse_encrypted.db"
                )
                    .openHelperFactory(factory)
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
