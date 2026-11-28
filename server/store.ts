import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type UserRole = 'ADMIN' | 'EMPLOYEE';

export interface AdminRecord {
  loginId: string;
  name: string;
  passwordHash: string;
  createdAt: number;
}

export interface EmployeeRecord {
  id: string;
  syncId: string;
  fullName: string;
  loginId: string;
  mobileNumber: string;
  passwordHash: string;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CustomerRecord {
  id: string;
  syncId: string;
  fullName: string;
  mobileNumber: string;
  address: string;
  loanAmount: number;
  dailyEmiAmount: number;
  loanStartDate: string; // YYYY-MM-DD
  remainingBalance: number;
  assignedEmployeeId: string;
  assignedEmployeeSyncId: string;
  assignedEmployeeName: string;
  isClosed: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface EmiCollectionRecord {
  id: string;
  syncId: string;
  receiptNumber: string;
  customerId: string;
  customerSyncId: string;
  customerName: string;
  customerMobile: string;
  collectedByEmployeeId: string;
  collectedByEmployeeSyncId: string;
  collectedByEmployeeName: string;
  amountCollected: number;
  previousBalance: number;
  remainingBalanceAfter: number;
  collectionDate: string; // YYYY-MM-DD
  collectionTime: string; // HH:mm:ss
  collectedAtIso: string;
  collectedAtMillis: number;
}

interface DatabaseSchema {
  sessionSecret?: string;
  admin: AdminRecord | null;
  employees: EmployeeRecord[];
  customers: CustomerRecord[];
  collections: EmiCollectionRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'fast-purse-db.json');

function ensureDb(): DatabaseSchema {
  fs.mkdirSync(DATA_DIR, {recursive: true});
  if (!fs.existsSync(DB_FILE)) {
    const initial: DatabaseSchema = {
      sessionSecret: crypto.randomBytes(32).toString('hex'),
      admin: null,
      employees: [],
      customers: [],
      collections: [],
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  const parsed = JSON.parse(raw) as DatabaseSchema;
  if (!parsed.sessionSecret) {
    parsed.sessionSecret = crypto.randomBytes(32).toString('hex');
    saveDb(parsed);
  }
  return parsed;
}

function getTokenSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  return ensureDb().sessionSecret!;
}

function saveDb(db: DatabaseSchema): void {
  fs.mkdirSync(DATA_DIR, {recursive: true});
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function verifyEnvAdminPasscode(input: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

export interface TokenPayload {
  sub: string;
  role: UserRole;
  name: string;
  loginId: string;
  syncId: string;
  exp: number;
}

export function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const secret = getTokenSecret();
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const secret = getTokenSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function getAuthStatus() {
  const db = ensureDb();
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const hasCustomAdmin = db.admin !== null;
  return {
    adminConfigured: hasCustomAdmin || envConfigured,
    envManaged: !hasCustomAdmin && envConfigured,
    employeeCount: db.employees.length,
  };
}

export function setupInitialAdmin(loginId: string, name: string, password: string) {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    throw new Error('ADMIN_MANAGED_BY_ENV');
  }
  const db = ensureDb();
  if (db.admin !== null) {
    throw new Error('ADMIN_ALREADY_CONFIGURED');
  }
  const cleanLogin = loginId.trim().toLowerCase();
  const cleanName = name.trim() || 'Master Admin';
  if (cleanLogin.length < 3) throw new Error('Login ID must be at least 3 characters');
  if (password.length < 6) throw new Error('Password must be at least 6 characters');

  db.admin = {
    loginId: cleanLogin,
    name: cleanName,
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
  };
  saveDb(db);
  return {
    loginId: db.admin.loginId,
    name: db.admin.name,
    role: 'ADMIN' as UserRole,
  };
}

export function authenticateAdmin(loginId: string, password: string): {
  user: {id: string; syncId: string; loginId: string; name: string; role: UserRole} | null;
  reason?: string;
} {
  const db = ensureDb();
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const cleanLogin = loginId.trim().toLowerCase();

  // Once Admin has claimed or customized credentials in db.admin, verify strictly against db.admin
  if (db.admin) {
    if (db.admin.loginId === cleanLogin && verifyPassword(password, db.admin.passwordHash)) {
      return {
        user: {
          id: 'admin-master',
          syncId: 'admin-master',
          loginId: db.admin.loginId,
          name: db.admin.name,
          role: 'ADMIN' as UserRole,
        },
      };
    }
    if (cleanLogin === 'admin' && db.admin.loginId !== 'admin') {
      return {
        user: null,
        reason: 'Admin Login ID was customized. Sign in with your custom Admin Login ID and password.',
      };
    }
    return {user: null, reason: 'Incorrect Admin Login ID or password.'};
  }

  if (envPasscode) {
    if (cleanLogin !== 'admin') {
      return {
        user: null,
        reason: 'When using ADMIN_PASSCODE secret, Admin Login ID must be "admin".',
      };
    }
    if (!verifyEnvAdminPasscode(password, envPasscode)) {
      return {
        user: null,
        reason: 'Incorrect password. Check your ADMIN_PASSCODE value in AI Studio Settings → Secrets.',
      };
    }
    return {
      user: {
        id: 'admin-master',
        syncId: 'admin-master',
        loginId: 'admin',
        name: 'Administrator',
        role: 'ADMIN' as UserRole,
      },
    };
  }

  return {user: null, reason: 'Admin account is not set up yet.'};
}

export function updateAdminCredentials(input: {
  currentPassword: string;
  newLoginId: string;
  newName: string;
  newPassword?: string;
}) {
  const db = ensureDb();
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const currentPass = input.currentPassword || '';

  let verified = false;
  if (db.admin) {
    verified = verifyPassword(currentPass, db.admin.passwordHash);
  } else if (envPasscode) {
    verified = verifyEnvAdminPasscode(currentPass, envPasscode);
  }

  if (!verified) {
    throw new Error('Current password is incorrect');
  }

  const cleanLogin = input.newLoginId.trim().toLowerCase();
  const cleanName = input.newName.trim() || db.admin?.name || 'Administrator';
  if (cleanLogin.length < 3) {
    throw new Error('New Login ID must be at least 3 characters');
  }

  let nextHash = db.admin?.passwordHash || '';
  if (input.newPassword && input.newPassword.length > 0) {
    if (input.newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters');
    }
    nextHash = hashPassword(input.newPassword);
  } else if (!nextHash) {
    nextHash = hashPassword(currentPass);
  }

  db.admin = {
    loginId: cleanLogin,
    name: cleanName,
    passwordHash: nextHash,
    createdAt: db.admin?.createdAt || Date.now(),
  };
  saveDb(db);

  return {
    id: 'admin-master',
    syncId: 'admin-master',
    loginId: db.admin.loginId,
    name: db.admin.name,
    role: 'ADMIN' as UserRole,
  };
}

export function authenticateEmployee(loginId: string, password: string): {
  user: {id: string; syncId: string; loginId: string; name: string; role: UserRole} | null;
  reason?: string;
} {
  const db = ensureDb();
  if (db.employees.length === 0) {
    return {
      user: null,
      reason: 'No employees created yet. Switch to the Admin Login tab to sign in as Admin first.',
    };
  }
  const cleanLogin = loginId.trim().toLowerCase();
  const emp = db.employees.find((e) => e.loginId === cleanLogin);
  if (!emp) return {user: null, reason: 'Invalid Employee Login ID or password.'};
  if (!emp.isActive) return {user: null, reason: 'This employee account is inactive.'};
  if (!verifyPassword(password, emp.passwordHash)) {
    return {user: null, reason: 'Invalid Employee Login ID or password.'};
  }
  return {
    user: {
      id: emp.id,
      syncId: emp.syncId,
      loginId: emp.loginId,
      name: emp.fullName,
      role: 'EMPLOYEE' as UserRole,
    },
  };
}

export function getPublicEmployees(role: UserRole, requesterId: string) {
  const db = ensureDb();
  const list = role === 'ADMIN' ? db.employees : db.employees.filter((e) => e.id === requesterId);
  return list.map(({passwordHash: _ph, ...safe}) => safe);
}

export function getVisibleCustomers(role: UserRole, requesterId: string) {
  const db = ensureDb();
  if (role === 'ADMIN') return db.customers;
  return db.customers.filter((c) => c.assignedEmployeeId === requesterId);
}

export function getVisibleCollections(role: UserRole, requesterId: string) {
  const db = ensureDb();
  if (role === 'ADMIN') return db.collections;
  return db.collections.filter((p) => p.collectedByEmployeeId === requesterId);
}

export function createEmployee(input: {
  fullName: string;
  loginId: string;
  mobileNumber: string;
  password: string;
}) {
  const db = ensureDb();
  const cleanName = input.fullName.trim();
  const cleanLogin = input.loginId.trim().toLowerCase();
  const cleanMobile = input.mobileNumber.replace(/\D/g, '');
  if (cleanName.length < 2) throw new Error('Employee name is required');
  if (cleanLogin.length < 3) throw new Error('Login ID must be at least 3 characters');
  if (cleanMobile.length !== 10) throw new Error('Valid 10-digit mobile number is required');
  if (input.password.length < 6) throw new Error('Password must be at least 6 characters');
  if (db.employees.some((e) => e.loginId === cleanLogin)) {
    throw new Error('Employee Login ID already exists');
  }

  const now = Date.now();
  const emp: EmployeeRecord = {
    id: crypto.randomUUID(),
    syncId: crypto.randomUUID(),
    fullName: cleanName,
    loginId: cleanLogin,
    mobileNumber: cleanMobile,
    passwordHash: hashPassword(input.password),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  db.employees.push(emp);
  saveDb(db);
  const {passwordHash: _ph, ...safe} = emp;
  return safe;
}

export function updateEmployee(
  employeeId: string,
  input: {
    fullName: string;
    mobileNumber: string;
    isActive: boolean;
    password?: string;
  }
) {
  const db = ensureDb();
  const idx = db.employees.findIndex((e) => e.id === employeeId);
  if (idx === -1) throw new Error('Employee not found');

  const cleanName = input.fullName.trim();
  const cleanMobile = input.mobileNumber.replace(/\D/g, '');
  if (cleanName.length < 2) throw new Error('Employee name is required');
  if (cleanMobile.length !== 10) throw new Error('Valid 10-digit mobile number is required');

  const existing = db.employees[idx];
  let nextHash = existing.passwordHash;
  if (input.password && input.password.length > 0) {
    if (input.password.length < 6) throw new Error('Password must be at least 6 characters');
    nextHash = hashPassword(input.password);
  }

  const updated: EmployeeRecord = {
    ...existing,
    fullName: cleanName,
    mobileNumber: cleanMobile,
    isActive: Boolean(input.isActive),
    passwordHash: nextHash,
    updatedAt: Date.now(),
  };
  db.employees[idx] = updated;

  // Propagate employee name update onto assigned customers
  db.customers = db.customers.map((c) =>
    c.assignedEmployeeId === employeeId ? {...c, assignedEmployeeName: cleanName, updatedAt: Date.now()} : c
  );

  saveDb(db);
  const {passwordHash: _ph, ...safe} = updated;
  return safe;
}

export function removeEmployee(employeeId: string) {
  const db = ensureDb();
  const hasCustomers = db.customers.some((c) => c.assignedEmployeeId === employeeId);
  if (hasCustomers) {
    throw new Error('Cannot remove employee with assigned customers. Reassign or close loans first.');
  }
  const next = db.employees.filter((e) => e.id !== employeeId);
  if (next.length === db.employees.length) throw new Error('Employee not found');
  db.employees = next;
  saveDb(db);
}

export function createCustomer(
  input: {
    syncId?: string;
    fullName: string;
    mobileNumber: string;
    address: string;
    loanAmount: number;
    dailyEmiAmount: number;
    loanStartDate: string;
    assignedEmployeeId: string;
  },
  requesterRole: UserRole,
  requesterId: string
) {
  const db = ensureDb();
  const cleanName = input.fullName.trim();
  const cleanMobile = input.mobileNumber.replace(/\D/g, '');
  const cleanAddress = input.address.trim();
  const loanAmount = Number(input.loanAmount);
  const dailyEmiAmount = Number(input.dailyEmiAmount);
  const targetEmployeeId = requesterRole === 'EMPLOYEE' ? requesterId : input.assignedEmployeeId;

  if (cleanName.length < 2) throw new Error('Customer name is required');
  if (cleanMobile.length !== 10) throw new Error('Valid 10-digit mobile number is required');
  if (cleanAddress.length < 3) throw new Error('Address is required');
  if (!Number.isFinite(loanAmount) || loanAmount <= 0) throw new Error('Loan amount must be positive');
  if (!Number.isFinite(dailyEmiAmount) || dailyEmiAmount <= 0 || dailyEmiAmount > loanAmount) {
    throw new Error('Daily EMI must be between 1 and total loan amount');
  }

  const emp = db.employees.find((e) => e.id === targetEmployeeId);
  if (!emp) throw new Error('Assigned employee not found');

  const now = Date.now();
  const cust: CustomerRecord = {
    id: crypto.randomUUID(),
    syncId: input.syncId || crypto.randomUUID(),
    fullName: cleanName,
    mobileNumber: cleanMobile,
    address: cleanAddress,
    loanAmount,
    dailyEmiAmount,
    loanStartDate: input.loanStartDate || new Date().toISOString().slice(0, 10),
    remainingBalance: loanAmount,
    assignedEmployeeId: emp.id,
    assignedEmployeeSyncId: emp.syncId,
    assignedEmployeeName: emp.fullName,
    isClosed: false,
    createdAt: now,
    updatedAt: now,
  };
  db.customers.push(cust);
  saveDb(db);
  return cust;
}

export function collectDailyEmi(input: {
  customerId: string;
  collectionDate: string;
  collectionTime: string;
  customAmount?: number;
  requesterRole: UserRole;
  requesterId: string;
  requesterName: string;
  requesterSyncId: string;
}) {
  const db = ensureDb();
  const custIdx = db.customers.findIndex((c) => c.id === input.customerId);
  if (custIdx === -1) throw new Error('Customer not found');
  const customer = db.customers[custIdx];

  if (input.requesterRole === 'EMPLOYEE' && customer.assignedEmployeeId !== input.requesterId) {
    throw new Error('Access denied: customer is assigned to another employee');
  }
  if (customer.isClosed || customer.remainingBalance <= 0) {
    throw new Error('Loan is already fully closed');
  }

  const duplicate = db.collections.find(
    (p) => p.customerId === customer.id && p.collectionDate === input.collectionDate
  );
  if (duplicate) {
    const err = new Error('DUPLICATE_EMI_TODAY') as Error & {existingReceipt?: EmiCollectionRecord};
    err.existingReceipt = duplicate;
    throw err;
  }

  let amountCollected = Math.min(customer.dailyEmiAmount, customer.remainingBalance);
  if (input.customAmount !== undefined) {
    const parsed = Number(input.customAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error('Collection amount must be greater than zero');
    }
    if (parsed > customer.remainingBalance) {
      throw new Error('Collection amount cannot exceed remaining balance');
    }
    amountCollected = Number(parsed.toFixed(2));
  }
  const newBalance = Math.max(0, Number((customer.remainingBalance - amountCollected).toFixed(2)));
  const now = Date.now();

  const updatedCustomer: CustomerRecord = {
    ...customer,
    remainingBalance: newBalance,
    isClosed: newBalance <= 0,
    updatedAt: now,
  };
  db.customers[custIdx] = updatedCustomer;

  const receiptNumber = `FP-${input.collectionDate.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const collection: EmiCollectionRecord = {
    id: crypto.randomUUID(),
    syncId: crypto.randomUUID(),
    receiptNumber,
    customerId: customer.id,
    customerSyncId: customer.syncId,
    customerName: customer.fullName,
    customerMobile: customer.mobileNumber,
    collectedByEmployeeId: input.requesterRole === 'EMPLOYEE' ? input.requesterId : customer.assignedEmployeeId,
    collectedByEmployeeSyncId: input.requesterRole === 'EMPLOYEE' ? input.requesterSyncId : customer.assignedEmployeeSyncId,
    collectedByEmployeeName: input.requesterRole === 'EMPLOYEE' ? input.requesterName : `${input.requesterName} (Admin)`,
    amountCollected,
    previousBalance: customer.remainingBalance,
    remainingBalanceAfter: newBalance,
    collectionDate: input.collectionDate,
    collectionTime: input.collectionTime,
    collectedAtIso: new Date(now).toISOString(),
    collectedAtMillis: now,
  };
  db.collections.unshift(collection);
  saveDb(db);

  return {collection, customer: updatedCustomer};
}

export function performIdempotentSync(
  incoming: {
    customers?: Array<Partial<CustomerRecord>>;
    collections?: Array<Partial<EmiCollectionRecord>>;
  },
  requesterRole: UserRole,
  requesterId: string
) {
  const db = ensureDb();
  let mergedCustomers = 0;
  let mergedCollections = 0;
  let skippedDuplicates = 0;

  // 1. Merge offline-created customers idempotently by syncId
  for (const rawCust of incoming.customers ?? []) {
    if (!rawCust.syncId || !rawCust.fullName || !rawCust.mobileNumber) continue;
    const existingIdx = db.customers.findIndex((c) => c.syncId === rawCust.syncId);
    if (existingIdx === -1) {
      const targetEmpId =
        requesterRole === 'EMPLOYEE'
          ? requesterId
          : rawCust.assignedEmployeeId || db.employees[0]?.id || '';
      const emp = db.employees.find((e) => e.id === targetEmpId);
      if (!emp) continue;

      const loanAmt = Number(rawCust.loanAmount) || 0;
      const emiAmt = Number(rawCust.dailyEmiAmount) || 0;
      if (loanAmt <= 0 || emiAmt <= 0 || emiAmt > loanAmt) continue;

      db.customers.push({
        id: rawCust.id || crypto.randomUUID(),
        syncId: rawCust.syncId,
        fullName: String(rawCust.fullName).trim(),
        mobileNumber: String(rawCust.mobileNumber).replace(/\D/g, ''),
        address: String(rawCust.address || '').trim(),
        loanAmount: loanAmt,
        dailyEmiAmount: emiAmt,
        loanStartDate: rawCust.loanStartDate || new Date().toISOString().slice(0, 10),
        remainingBalance: loanAmt,
        assignedEmployeeId: emp.id,
        assignedEmployeeSyncId: emp.syncId,
        assignedEmployeeName: emp.fullName,
        isClosed: false,
        createdAt: rawCust.createdAt || Date.now(),
        updatedAt: rawCust.updatedAt || Date.now(),
      });
      mergedCustomers++;
    }
  }

  // 2. Merge offline-collected EMIs idempotently, preventing duplicates by syncId OR (customerSyncId + collectionDate)
  for (const rawCol of incoming.collections ?? []) {
    if (!rawCol.syncId || !rawCol.customerSyncId || !rawCol.collectionDate) continue;

    const dupBySync = db.collections.some((p) => p.syncId === rawCol.syncId);
    const dupByDate = db.collections.some(
      (p) => p.customerSyncId === rawCol.customerSyncId && p.collectionDate === rawCol.collectionDate
    );
    if (dupBySync || dupByDate) {
      skippedDuplicates++;
      continue;
    }

    const custIdx = db.customers.findIndex((c) => c.syncId === rawCol.customerSyncId);
    if (custIdx === -1) continue;
    const customer = db.customers[custIdx];

    if (requesterRole === 'EMPLOYEE' && customer.assignedEmployeeId !== requesterId) {
      skippedDuplicates++;
      continue;
    }

    const amountCollected = Math.min(
      Number(rawCol.amountCollected) || customer.dailyEmiAmount,
      customer.remainingBalance
    );
    if (amountCollected <= 0) {
      skippedDuplicates++;
      continue;
    }

    const emp = db.employees.find(
      (e) => e.id === (requesterRole === 'EMPLOYEE' ? requesterId : customer.assignedEmployeeId)
    );

    const newBalance = Math.max(0, Number((customer.remainingBalance - amountCollected).toFixed(2)));
    db.customers[custIdx] = {
      ...customer,
      remainingBalance: newBalance,
      isClosed: newBalance <= 0,
      updatedAt: Date.now(),
    };

    db.collections.unshift({
      id: rawCol.id || crypto.randomUUID(),
      syncId: rawCol.syncId,
      receiptNumber:
        rawCol.receiptNumber ||
        `FP-${rawCol.collectionDate.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      customerId: customer.id,
      customerSyncId: customer.syncId,
      customerName: customer.fullName,
      customerMobile: customer.mobileNumber,
      collectedByEmployeeId: emp?.id || customer.assignedEmployeeId,
      collectedByEmployeeSyncId: emp?.syncId || customer.assignedEmployeeSyncId,
      collectedByEmployeeName: emp?.fullName || customer.assignedEmployeeName,
      amountCollected,
      previousBalance: customer.remainingBalance,
      remainingBalanceAfter: newBalance,
      collectionDate: rawCol.collectionDate,
      collectionTime: rawCol.collectionTime || '12:00:00',
      collectedAtIso: rawCol.collectedAtIso || new Date().toISOString(),
      collectedAtMillis: rawCol.collectedAtMillis || Date.now(),
    });
    mergedCollections++;
  }

  saveDb(db);

  return {
    mergedCustomers,
    mergedCollections,
    skippedDuplicates,
    employees: getPublicEmployees(requesterRole, requesterId),
    customers: getVisibleCustomers(requesterRole, requesterId),
    collections: getVisibleCollections(requesterRole, requesterId),
    syncedAt: Date.now(),
  };
}
