import {openDB, DBSchema, IDBPDatabase} from 'idb';
import {Customer, EmiCollection, Employee} from '../types';

interface FastPurseDbSchema extends DBSchema {
  employees: {
    key: string;
    value: Employee;
  };
  customers: {
    key: string;
    value: Customer;
  };
  collections: {
    key: string;
    value: EmiCollection;
  };
}

let dbPromise: Promise<IDBPDatabase<FastPurseDbSchema>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<FastPurseDbSchema>('fast-purse-offline-v1', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('employees')) {
          db.createObjectStore('employees', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('customers')) {
          db.createObjectStore('customers', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('collections')) {
          db.createObjectStore('collections', {keyPath: 'id'});
        }
      },
    });
  }
  return dbPromise;
}

export async function cacheSnapshotLocally(data: {
  employees: Employee[];
  customers: Customer[];
  collections: EmiCollection[];
}) {
  const db = await getDb();
  const tx = db.transaction(['employees', 'customers', 'collections'], 'readwrite');

  // Preserve pending local offline records not yet acknowledged by server
  const localCustomers = await tx.objectStore('customers').getAll();
  const pendingCustomers = localCustomers.filter((c) => c.pendingSync);

  const localCollections = await tx.objectStore('collections').getAll();
  const pendingCollections = localCollections.filter((p) => p.pendingSync);

  await tx.objectStore('employees').clear();
  for (const emp of data.employees) {
    await tx.objectStore('employees').put(emp);
  }

  await tx.objectStore('customers').clear();
  const seenCustSync = new Set<string>();
  for (const c of data.customers) {
    seenCustSync.add(c.syncId);
    await tx.objectStore('customers').put({...c, pendingSync: false});
  }
  for (const pc of pendingCustomers) {
    if (!seenCustSync.has(pc.syncId)) {
      await tx.objectStore('customers').put(pc);
    }
  }

  await tx.objectStore('collections').clear();
  const seenColKey = new Set<string>();
  for (const col of data.collections) {
    seenColKey.add(`${col.customerSyncId}::${col.collectionDate}`);
    await tx.objectStore('collections').put({...col, pendingSync: false});
  }
  for (const pcol of pendingCollections) {
    const key = `${pcol.customerSyncId}::${pcol.collectionDate}`;
    if (!seenColKey.has(key)) {
      await tx.objectStore('collections').put(pcol);
    }
  }

  await tx.done;
}

export async function loadLocalSnapshot() {
  const db = await getDb();
  const [employees, customers, collections] = await Promise.all([
    db.getAll('employees'),
    db.getAll('customers'),
    db.getAll('collections'),
  ]);
  collections.sort((a, b) => b.collectedAtMillis - a.collectedAtMillis);
  return {employees, customers, collections};
}

export async function saveCustomerOffline(customer: Customer) {
  const db = await getDb();
  await db.put('customers', customer);
}

export async function collectEmiOffline(
  customer: Customer,
  collectorId: string,
  collectorSyncId: string,
  collectorName: string,
  collectionDate: string,
  collectionTime: string
): Promise<{collection: EmiCollection; customer: Customer}> {
  const db = await getDb();
  const tx = db.transaction(['customers', 'collections'], 'readwrite');
  const allCols = await tx.objectStore('collections').getAll();

  const duplicate = allCols.find(
    (c) => (c.customerId === customer.id || c.customerSyncId === customer.syncId) && c.collectionDate === collectionDate
  );
  if (duplicate) {
    throw new Error('DUPLICATE_EMI_TODAY');
  }

  const latestCust = (await tx.objectStore('customers').get(customer.id)) || customer;
  if (latestCust.isClosed || latestCust.remainingBalance <= 0) {
    throw new Error('Loan is already closed');
  }

  const amountCollected = Math.min(latestCust.dailyEmiAmount, latestCust.remainingBalance);
  const nextBalance = Math.max(0, Number((latestCust.remainingBalance - amountCollected).toFixed(2)));
  const now = Date.now();

  const updatedCustomer: Customer = {
    ...latestCust,
    remainingBalance: nextBalance,
    isClosed: nextBalance <= 0,
    updatedAt: now,
    pendingSync: true,
  };

  const receiptNumber = `FP-${collectionDate.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const collection: EmiCollection = {
    id: crypto.randomUUID(),
    syncId: crypto.randomUUID(),
    receiptNumber,
    customerId: updatedCustomer.id,
    customerSyncId: updatedCustomer.syncId,
    customerName: updatedCustomer.fullName,
    customerMobile: updatedCustomer.mobileNumber,
    collectedByEmployeeId: collectorId,
    collectedByEmployeeSyncId: collectorSyncId,
    collectedByEmployeeName: collectorName,
    amountCollected,
    previousBalance: latestCust.remainingBalance,
    remainingBalanceAfter: nextBalance,
    collectionDate,
    collectionTime,
    collectedAtIso: new Date(now).toISOString(),
    collectedAtMillis: now,
    pendingSync: true,
  };

  await tx.objectStore('customers').put(updatedCustomer);
  await tx.objectStore('collections').put(collection);
  await tx.done;

  return {collection, customer: updatedCustomer};
}

export async function getPendingSyncItems() {
  const db = await getDb();
  const [customers, collections] = await Promise.all([db.getAll('customers'), db.getAll('collections')]);
  return {
    customers: customers.filter((c) => c.pendingSync),
    collections: collections.filter((p) => p.pendingSync),
  };
}
