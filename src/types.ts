export type UserRole = 'ADMIN' | 'EMPLOYEE';

export interface AuthUser {
  id: string;
  syncId: string;
  role: UserRole;
  loginId: string;
  name: string;
}

export interface Employee {
  id: string;
  syncId: string;
  fullName: string;
  loginId: string;
  mobileNumber: string;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Customer {
  id: string;
  syncId: string;
  fullName: string;
  mobileNumber: string;
  address: string;
  loanAmount: number;
  dailyEmiAmount: number;
  loanStartDate: string;
  remainingBalance: number;
  assignedEmployeeId: string;
  assignedEmployeeSyncId: string;
  assignedEmployeeName: string;
  isClosed: boolean;
  createdAt: number;
  updatedAt: number;
  pendingSync?: boolean;
}

export interface EmiCollection {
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
  collectionDate: string;
  collectionTime: string;
  collectedAtIso: string;
  collectedAtMillis: number;
  pendingSync?: boolean;
}

export type AppTab = 'dashboard' | 'collect' | 'customers' | 'reports' | 'employees';
export type Language = 'en' | 'hi';
