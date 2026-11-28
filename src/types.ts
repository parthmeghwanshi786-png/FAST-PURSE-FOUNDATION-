export type UserRole = 'ADMIN' | 'EMPLOYEE';

export interface AuthUser {
  id: string;
  uid: string;
  adminUid: string;
  role: UserRole;
  loginId: string;
  name: string;
  email: string;
}

export interface Employee {
  id: string;
  adminUid: string;
  fullName: string;
  loginId: string;
  mobileNumber: string;
  invitedEmail: string;
  passwordHash: string;
  isActive: boolean;
  createdByUid: string;
  createdAt: number;
  updatedAt: number;
}

export interface Customer {
  id: string;
  adminUid: string;
  fullName: string;
  mobileNumber: string;
  address: string;
  loanAmount: number;
  dailyEmiAmount: number;
  loanStartDate: string;
  remainingBalance: number;
  assignedEmployeeId: string;
  assignedEmployeeName: string;
  assignedEmployeeEmail: string;
  isClosed: boolean;
  lastCollectionDate: string;
  createdAt: number;
  updatedAt: number;
}

export interface EmiCollection {
  id: string;
  adminUid: string;
  receiptNumber: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  collectedByEmployeeId: string;
  collectedByEmployeeName: string;
  collectedByEmail: string;
  amountCollected: number;
  previousBalance: number;
  remainingBalanceAfter: number;
  collectionDate: string;
  collectionTime: string;
  collectedAtIso: string;
  collectedAtMillis: number;
  createdAt?: number;
}

export type AppTab = 'dashboard' | 'collect' | 'customers' | 'reports' | 'employees';
export type Language = 'en' | 'hi';
