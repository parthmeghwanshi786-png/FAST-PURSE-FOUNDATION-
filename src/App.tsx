import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {onAuthStateChanged, signOut} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Edit3,
  FileSpreadsheet,
  FileText,
  Globe,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MailCheck,
  Plus,
  Search,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {AndroidGuideModal} from './components/AndroidGuideModal';
import {AuthScreen} from './components/AuthScreen';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ReceiptModal} from './components/ReceiptModal';
import {
  auth,
  db,
  handleFirestoreError,
  hashPassword,
  OperationType,
  timestampToMillis,
  verifyPassword,
} from './firebase';
import {getTranslations} from './i18n';
import {AppTab, AuthUser, Customer, EmiCollection, Employee, Language} from './types';
import {exportReportToExcel, exportReportToPdf, formatINR} from './utils/exportReports';

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function nowTimeStr(): string {
  return new Date().toTimeString().slice(0, 8);
}

function normalizeEmployee(raw: Record<string, unknown>, id: string): Employee {
  return {
    id: String(raw.id || id),
    adminUid: String(raw.adminUid || raw.createdByUid || ''),
    fullName: String(raw.fullName || ''),
    loginId: String(raw.loginId || ''),
    mobileNumber: String(raw.mobileNumber || ''),
    invitedEmail: String(raw.invitedEmail || '').toLowerCase(),
    passwordHash: String(raw.passwordHash || ''),
    isActive: Boolean(raw.isActive),
    createdByUid: String(raw.createdByUid || ''),
    createdAt: timestampToMillis(raw.createdAt),
    updatedAt: timestampToMillis(raw.updatedAt),
  };
}

function normalizeCustomer(raw: Record<string, unknown>, id: string): Customer {
  return {
    id: String(raw.id || id),
    adminUid: String(raw.adminUid || ''),
    fullName: String(raw.fullName || ''),
    mobileNumber: String(raw.mobileNumber || ''),
    address: String(raw.address || ''),
    loanAmount: Number(raw.loanAmount || 0),
    dailyEmiAmount: Number(raw.dailyEmiAmount || 0),
    loanStartDate: String(raw.loanStartDate || ''),
    remainingBalance: Number(raw.remainingBalance || 0),
    assignedEmployeeId: String(raw.assignedEmployeeId || ''),
    assignedEmployeeName: String(raw.assignedEmployeeName || ''),
    assignedEmployeeEmail: String(raw.assignedEmployeeEmail || '').toLowerCase(),
    isClosed: Boolean(raw.isClosed),
    lastCollectionDate: String(raw.lastCollectionDate || ''),
    createdAt: timestampToMillis(raw.createdAt),
    updatedAt: timestampToMillis(raw.updatedAt),
  };
}

function normalizeCollection(raw: Record<string, unknown>, id: string): EmiCollection {
  return {
    id: String(raw.id || id),
    adminUid: String(raw.adminUid || ''),
    receiptNumber: String(raw.receiptNumber || ''),
    customerId: String(raw.customerId || ''),
    customerName: String(raw.customerName || ''),
    customerMobile: String(raw.customerMobile || ''),
    collectedByEmployeeId: String(raw.collectedByEmployeeId || ''),
    collectedByEmployeeName: String(raw.collectedByEmployeeName || ''),
    collectedByEmail: String(raw.collectedByEmail || '').toLowerCase(),
    amountCollected: Number(raw.amountCollected || 0),
    previousBalance: Number(raw.previousBalance || 0),
    remainingBalanceAfter: Number(raw.remainingBalanceAfter || 0),
    collectionDate: String(raw.collectionDate || ''),
    collectionTime: String(raw.collectionTime || ''),
    collectedAtIso: String(raw.collectedAtIso || ''),
    collectedAtMillis: Number(raw.collectedAtMillis || 0),
    createdAt: timestampToMillis(raw.createdAt),
  };
}

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const t = getTranslations(lang);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  userRef.current = user;

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [collections, setCollections] = useState<EmiCollection[]>([]);

  const [toast, setToast] = useState<{type: 'success' | 'error'; text: string} | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<EmiCollection | null>(null);
  const [showAndroidGuide, setShowAndroidGuide] = useState(false);

  // Search & filters
  const [emiSearch, setEmiSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [reportTab, setReportTab] = useState<'daily' | 'monthly' | 'yearly' | 'employee'>('daily');
  const [reportDate, setReportDate] = useState<string>(todayIso());
  const [reportMonth, setReportMonth] = useState<string>(todayIso().slice(0, 7));
  const [reportYear, setReportYear] = useState<string>(todayIso().slice(0, 4));
  const [selectedDailyAgentId, setSelectedDailyAgentId] = useState<string>('ALL');
  const [customEmiByCustomerId, setCustomEmiByCustomerId] = useState<Record<string, string>>({});

  // Modals
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const [showEmployeeModal, setShowEmployeeModal] = useState(false);
  const [showAdminCredsModal, setShowAdminCredsModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Admin credential update form
  const [adminCurrPass, setAdminCurrPass] = useState('');
  const [adminNewName, setAdminNewName] = useState('');
  const [adminNewLoginId, setAdminNewLoginId] = useState('');
  const [adminNewPass, setAdminNewPass] = useState('');

  // Customer form state
  const [custName, setCustName] = useState('');
  const [custMobile, setCustMobile] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custLoanAmount, setCustLoanAmount] = useState('');
  const [custDailyEmi, setCustDailyEmi] = useState('');
  const [custStartDate, setCustStartDate] = useState(todayIso());
  const [custAssignedEmpId, setCustAssignedEmpId] = useState('');

  // Employee invite/form state (Admin only)
  const [empName, setEmpName] = useState('');
  const [empInvitedEmail, setEmpInvitedEmail] = useState('');
  const [empLoginId, setEmpLoginId] = useState('');
  const [empMobile, setEmpMobile] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empActive, setEmpActive] = useState(true);

  const showMessage = useCallback((type: 'success' | 'error', text: string) => {
    setToast({type, text});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Restore existing verified Firebase Google session on load/reload
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setEmployees([]);
        setCustomers([]);
        setCollections([]);
        setAuthReady(true);
        return;
      }

      if (userRef.current?.uid === fbUser.uid) {
        setAuthReady(true);
        return;
      }

      const emailLower = (fbUser.email || '').trim().toLowerCase();
      try {
        if (fbUser.emailVerified && emailLower) {
          const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
          if (adminSnap.exists()) {
            const data = adminSnap.data();
            if (data.loginId && data.passwordHash) {
              setUser({
                id: fbUser.uid,
                uid: fbUser.uid,
                adminUid: fbUser.uid,
                role: 'ADMIN',
                loginId: String(data.loginId),
                name: String(data.name || fbUser.displayName || 'Admin'),
                email: emailLower,
              });
              return;
            }
          }

          const sessionSnap = await getDoc(doc(db, 'agentSessions', fbUser.uid));
          if (sessionSnap.exists()) {
            const sessionData = sessionSnap.data();
            const empId = String(sessionData.employeeId || '');
            if (empId) {
              const empSnap = await getDoc(doc(db, 'employees', empId));
              if (empSnap.exists()) {
                const emp = normalizeEmployee(empSnap.data(), empSnap.id);
                if (emp.isActive && emp.invitedEmail === emailLower) {
                  setUser({
                    id: emp.id,
                    uid: fbUser.uid,
                    adminUid: emp.adminUid,
                    role: 'EMPLOYEE',
                    loginId: emp.loginId,
                    name: emp.fullName,
                    email: emailLower,
                  });
                }
              }
            }
          }
        }
      } catch {
        // Leave on AuthScreen if session cannot be restored automatically
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  // Live Cloud Firestore listeners scoped strictly by verified role and adminUid
  useEffect(() => {
    if (!authReady || !user) return;

    const unsubscribers: Array<() => void> = [];

    if (user.role === 'ADMIN') {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'employees'), where('adminUid', '==', user.uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => normalizeEmployee(d.data(), d.id))
              .sort((a, b) => a.createdAt - b.createdAt);
            setEmployees(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
        )
      );

      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'customers'), where('adminUid', '==', user.uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => normalizeCustomer(d.data(), d.id))
              .sort((a, b) => b.createdAt - a.createdAt);
            setCustomers(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
        )
      );

      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'collections'), where('adminUid', '==', user.uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => normalizeCollection(d.data(), d.id))
              .sort((a, b) => b.collectedAtMillis - a.collectedAtMillis);
            setCollections(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'collections')
        )
      );
    } else {
      unsubscribers.push(
        onSnapshot(
          doc(db, 'employees', user.id),
          (snap) => {
            if (!snap.exists()) {
              void signOut(auth);
              setUser(null);
              return;
            }
            const emp = normalizeEmployee(snap.data(), snap.id);
            if (!emp.isActive || emp.invitedEmail !== user.email) {
              void signOut(auth);
              setUser(null);
              return;
            }
            setEmployees([emp]);
          },
          (err) => handleFirestoreError(err, OperationType.GET, `employees/${user.id}`)
        )
      );

      const custQuery = query(
        collection(db, 'customers'),
        where('assignedEmployeeEmail', '==', user.email)
      );
      unsubscribers.push(
        onSnapshot(
          custQuery,
          (snap) => {
            const list = snap.docs
              .map((d) => normalizeCustomer(d.data(), d.id))
              .filter((c) => c.adminUid === user.adminUid)
              .sort((a, b) => b.createdAt - a.createdAt);
            setCustomers(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
        )
      );

      const colQuery = query(
        collection(db, 'collections'),
        where('collectedByEmail', '==', user.email)
      );
      unsubscribers.push(
        onSnapshot(
          colQuery,
          (snap) => {
            const list = snap.docs
              .map((d) => normalizeCollection(d.data(), d.id))
              .filter((c) => c.adminUid === user.adminUid)
              .sort((a, b) => b.collectedAtMillis - a.collectedAtMillis);
            setCollections(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'collections')
        )
      );
    }

    return () => {
      for (const unsub of unsubscribers) unsub();
    };
  }, [authReady, user]);

  const handleAuthSuccess = (newUser: AuthUser) => {
    setUser(newUser);
    setActiveTab('dashboard');
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } finally {
      setUser(null);
      setEmployees([]);
      setCustomers([]);
      setCollections([]);
      setActiveReceipt(null);
    }
  };

  // Dashboard metrics
  const today = todayIso();
  const currentMonth = today.slice(0, 7);

  const metrics = useMemo(() => {
    const totalCustomers = customers.length;
    const activeLoans = customers.filter((c) => !c.isClosed && c.remainingBalance > 0).length;
    const todaysCollection = collections
      .filter((c) => c.collectionDate === today)
      .reduce((acc, c) => acc + c.amountCollected, 0);
    const monthlyCollection = collections
      .filter((c) => c.collectionDate.startsWith(currentMonth))
      .reduce((acc, c) => acc + c.amountCollected, 0);
    const totalOutstanding = customers.reduce((acc, c) => acc + c.remainingBalance, 0);
    const totalCollected = collections.reduce((acc, c) => acc + c.amountCollected, 0);

    return {
      totalCustomers,
      activeLoans,
      todaysCollection,
      monthlyCollection,
      totalOutstanding,
      totalCollected,
    };
  }, [customers, collections, today, currentMonth]);

  const paidTodayByCustomerId = useMemo(() => {
    const map = new Map<string, EmiCollection>();
    for (const c of collections) {
      if (c.collectionDate === today) {
        map.set(c.customerId, c);
      }
    }
    return map;
  }, [collections, today]);

  const openAddCustomerModal = () => {
    const activeEmps = employees.filter((e) => e.isActive);
    setCustName('');
    setCustMobile('');
    setCustAddress('');
    setCustLoanAmount('');
    setCustDailyEmi('');
    setCustStartDate(todayIso());
    setCustAssignedEmpId(user?.role === 'EMPLOYEE' ? user.id : activeEmps[0]?.id || employees[0]?.id || '');
    setShowCustomerModal(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanName = custName.trim();
    const cleanMobile = custMobile.replace(/\D/g, '');
    const cleanAddress = custAddress.trim();
    const loan = Number(custLoanAmount);
    const emi = Number(custDailyEmi);
    const targetEmpId = user.role === 'EMPLOYEE' ? user.id : custAssignedEmpId;

    if (cleanName.length < 2 || cleanName.length > 120) {
      showMessage('error', lang === 'en' ? 'Customer name must be 2–120 characters' : 'ग्राहक नाम 2–120 अक्षरों का होना चाहिए');
      return;
    }
    if (cleanMobile.length !== 10) {
      showMessage('error', lang === 'en' ? 'Enter a valid 10-digit mobile number' : 'सही 10 अंकों का मोबाइल नंबर दर्ज करें');
      return;
    }
    if (cleanAddress.length < 2 || cleanAddress.length > 240) {
      showMessage('error', lang === 'en' ? 'Address must be 2–240 characters' : 'पता 2–240 अक्षरों का होना चाहिए');
      return;
    }
    if (!Number.isFinite(loan) || loan <= 0 || !Number.isFinite(emi) || emi <= 0 || emi > loan) {
      showMessage('error', lang === 'en' ? 'Daily EMI must be positive and not exceed Loan Amount' : 'दैनिक ईएमआई 1 से ऋण राशि के बीच होनी चाहिए');
      return;
    }
    if (!targetEmpId) {
      showMessage('error', lang === 'en' ? 'Invite an agent first before assigning a customer' : 'ग्राहक जोड़ने से पहले कम से कम एक एजेंट आमंत्रित करें');
      return;
    }

    const assignedEmp = employees.find((emp) => emp.id === targetEmpId);
    const assignedEmployeeName = assignedEmp?.fullName || user.name;
    const assignedEmployeeEmail = (assignedEmp?.invitedEmail || user.email).toLowerCase();

    if (!assignedEmployeeEmail) {
      showMessage('error', lang === 'en' ? 'Assigned agent must have a valid Gmail address' : 'एजेंट का सही Gmail होना आवश्यक है');
      return;
    }

    setSubmitting(true);
    const customerId = crypto.randomUUID();
    const path = `customers/${customerId}`;
    try {
      await setDoc(doc(db, 'customers', customerId), {
        id: customerId,
        adminUid: user.adminUid,
        fullName: cleanName,
        mobileNumber: cleanMobile,
        address: cleanAddress,
        loanAmount: Number(loan.toFixed(2)),
        dailyEmiAmount: Number(emi.toFixed(2)),
        loanStartDate: custStartDate,
        remainingBalance: Number(loan.toFixed(2)),
        assignedEmployeeId: targetEmpId,
        assignedEmployeeName,
        assignedEmployeeEmail,
        isClosed: false,
        lastCollectionDate: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowCustomerModal(false);
      showMessage('success', lang === 'en' ? 'Customer loan saved online' : 'ग्राहक ऋण ऑनलाइन सहेजा गया');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  const commitEmiCollection = async (customer: Customer, finalAmount: number): Promise<EmiCollection> => {
    if (!user) throw new Error('UNAUTHENTICATED');

    const colDate = todayIso();
    const colTime = nowTimeStr();
    const collectionId = `${customer.id}_${colDate}`;

    const collectedByEmployeeId = user.role === 'EMPLOYEE' ? user.id : customer.assignedEmployeeId;
    const collectedByEmployeeName =
      user.role === 'EMPLOYEE' ? user.name : `${user.name} (Admin)`;
    const collectedByEmail = user.email.toLowerCase();

    const receiptNumber = `FP-${colDate.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const collectedAtIso = new Date().toISOString();
    const collectedAtMillis = Date.now();

    return runTransaction(db, async (tx) => {
      const custRef = doc(db, 'customers', customer.id);
      const colRef = doc(db, 'collections', collectionId);

      const custSnap = await tx.get(custRef);
      const colSnap = await tx.get(colRef);

      if (colSnap.exists()) {
        throw new Error('DUPLICATE_EMI_TODAY');
      }
      if (!custSnap.exists()) {
        throw new Error('CUSTOMER_NOT_FOUND');
      }

      const fresh = normalizeCustomer(custSnap.data(), custSnap.id);
      if (fresh.isClosed || fresh.remainingBalance <= 0) {
        throw new Error('LOAN_ALREADY_CLOSED');
      }
      if (finalAmount > fresh.remainingBalance) {
        throw new Error('INVALID_CUSTOM_AMOUNT');
      }

      const previousBalance = Number(fresh.remainingBalance.toFixed(2));
      const remainingBalanceAfter = Math.max(0, Number((previousBalance - finalAmount).toFixed(2)));
      const isClosed = remainingBalanceAfter <= 0;

      const payload: Omit<EmiCollection, 'createdAt'> = {
        id: collectionId,
        adminUid: fresh.adminUid,
        receiptNumber,
        customerId: fresh.id,
        customerName: fresh.fullName,
        customerMobile: fresh.mobileNumber,
        collectedByEmployeeId,
        collectedByEmployeeName,
        collectedByEmail,
        amountCollected: finalAmount,
        previousBalance,
        remainingBalanceAfter,
        collectionDate: colDate,
        collectionTime: colTime,
        collectedAtIso,
        collectedAtMillis,
      };

      tx.set(colRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });

      tx.update(custRef, {
        remainingBalance: remainingBalanceAfter,
        isClosed,
        lastCollectionDate: colDate,
        updatedAt: serverTimestamp(),
      });

      return payload;
    });
  };

  const handleCollectEmi = async (customer: Customer, customAmountInput?: string) => {
    if (!user) return;
    if (paidTodayByCustomerId.has(customer.id)) {
      showMessage('error', t.duplicateEmiError);
      return;
    }

    const defaultDue = Math.min(customer.dailyEmiAmount, customer.remainingBalance);
    const parsedAmount =
      customAmountInput !== undefined && customAmountInput.trim() !== ''
        ? Number(customAmountInput)
        : defaultDue;

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > customer.remainingBalance) {
      showMessage('error', t.invalidCustomAmount);
      return;
    }

    const finalAmount = Number(parsedAmount.toFixed(2));
    const colDate = todayIso();

    try {
      const createdReceipt = await commitEmiCollection(customer, finalAmount);
      setCustomEmiByCustomerId((prev) => {
        const copy = {...prev};
        delete copy[customer.id];
        return copy;
      });
      setActiveReceipt(createdReceipt);
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_EMI_TODAY') {
        showMessage('error', t.duplicateEmiError);
        return;
      }
      if (err instanceof Error && err.message === 'INVALID_CUSTOM_AMOUNT') {
        showMessage('error', t.invalidCustomAmount);
        return;
      }
      if (err instanceof Error && err.message === 'LOAN_ALREADY_CLOSED') {
        showMessage('error', t.loanClosed);
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, `collections/${customer.id}_${colDate}`);
    }
  };

  const handleDeleteCustomerDirectly = async (customer: Customer) => {
    if (!user) return;
    setSubmitting(true);
    try {
      await deleteDoc(doc(db, 'customers', customer.id));
      setCustomerToDelete(null);
      showMessage('success', t.customerRemovedSuccess);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `customers/${customer.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleAndDeleteCustomer = async (customer: Customer) => {
    if (!user) return;
    setSubmitting(true);
    try {
      let receipt: EmiCollection | null = null;
      if (!customer.isClosed && customer.remainingBalance > 0 && !paidTodayByCustomerId.has(customer.id)) {
        receipt = await commitEmiCollection(customer, Number(customer.remainingBalance.toFixed(2)));
      }
      await deleteDoc(doc(db, 'customers', customer.id));
      setCustomerToDelete(null);
      if (receipt) setActiveReceipt(receipt);
      showMessage('success', t.customerRemovedSuccess);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `customers/${customer.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  const openAddEmployeeModal = () => {
    setEditingEmployee(null);
    setEmpName('');
    setEmpInvitedEmail('');
    setEmpLoginId('');
    setEmpMobile('');
    setEmpPassword('');
    setEmpActive(true);
    setShowEmployeeModal(true);
  };

  const openEditEmployeeModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setEmpName(emp.fullName);
    setEmpInvitedEmail(emp.invitedEmail);
    setEmpLoginId(emp.loginId);
    setEmpMobile(emp.mobileNumber);
    setEmpPassword('');
    setEmpActive(emp.isActive);
    setShowEmployeeModal(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || user.role !== 'ADMIN') return;

    const cleanName = empName.trim();
    const cleanEmail = empInvitedEmail.trim().toLowerCase();
    const cleanLoginId = empLoginId.trim();
    const cleanMobile = empMobile.replace(/\D/g, '');

    if (cleanName.length < 2 || cleanName.length > 100) {
      showMessage('error', lang === 'en' ? 'Agent name must be 2–100 characters' : 'एजेंट नाम 2–100 अक्षरों का होना चाहिए');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 180) {
      showMessage('error', lang === 'en' ? 'Enter a valid Gmail address for the agent' : 'एजेंट का सही Gmail पता दर्ज करें');
      return;
    }
    if (cleanEmail === user.email.toLowerCase()) {
      showMessage(
        'error',
        lang === 'en'
          ? 'Your own Admin Gmail cannot be added as an Agent account.'
          : 'आपका अपना एडमिन Gmail एजेंट खाते के रूप में नहीं जोड़ा जा सकता।'
      );
      return;
    }
    if (cleanLoginId.length < 3 || cleanLoginId.length > 64) {
      showMessage('error', lang === 'en' ? 'Agent Login ID must be 3–64 characters' : 'एजेंट लॉगिन आईडी 3–64 अक्षरों की होनी चाहिए');
      return;
    }
    if (cleanMobile.length !== 10) {
      showMessage('error', lang === 'en' ? 'Enter a valid 10-digit mobile number' : 'सही 10 अंकों का मोबाइल नंबर दर्ज करें');
      return;
    }

    const duplicateLogin = employees.find(
      (item) =>
        item.id !== editingEmployee?.id &&
        item.loginId.trim().toLowerCase() === cleanLoginId.toLowerCase()
    );
    if (duplicateLogin) {
      showMessage('error', lang === 'en' ? 'This Agent Login ID is already assigned' : 'यह एजेंट लॉगिन आईडी पहले से उपयोग में है');
      return;
    }

    if (!editingEmployee && empPassword.length < 6) {
      showMessage('error', lang === 'en' ? 'Password must be at least 6 characters' : 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए');
      return;
    }
    if (editingEmployee && empPassword.length > 0 && empPassword.length < 6) {
      showMessage('error', lang === 'en' ? 'New password must be at least 6 characters' : 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए');
      return;
    }

    setSubmitting(true);
    try {
      const passwordHash =
        empPassword.length >= 6
          ? await hashPassword(empPassword)
          : editingEmployee?.passwordHash || '';

      if (editingEmployee) {
        const empRef = doc(db, 'employees', editingEmployee.id);
        await updateDoc(empRef, {
          fullName: cleanName,
          loginId: cleanLoginId,
          mobileNumber: cleanMobile,
          invitedEmail: cleanEmail,
          passwordHash,
          isActive: empActive,
          updatedAt: serverTimestamp(),
        });

        if (
          cleanName !== editingEmployee.fullName ||
          cleanEmail !== editingEmployee.invitedEmail
        ) {
          const affectedCustomers = customers.filter(
            (c) => c.assignedEmployeeId === editingEmployee.id
          );
          if (affectedCustomers.length > 0) {
            const batch = writeBatch(db);
            for (const c of affectedCustomers) {
              batch.update(doc(db, 'customers', c.id), {
                assignedEmployeeName: cleanName,
                assignedEmployeeEmail: cleanEmail,
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          }
        }
      } else {
        const empId = crypto.randomUUID();
        await setDoc(doc(db, 'employees', empId), {
          id: empId,
          adminUid: user.uid,
          fullName: cleanName,
          loginId: cleanLoginId,
          mobileNumber: cleanMobile,
          invitedEmail: cleanEmail,
          passwordHash,
          isActive: true,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setShowEmployeeModal(false);
      showMessage(
        'success',
        lang === 'en' ? 'Agent invite & credentials saved online' : 'एजेंट आमंत्रण व लॉगिन विवरण सहेजे गए'
      );
    } catch (err) {
      handleFirestoreError(
        err,
        editingEmployee ? OperationType.UPDATE : OperationType.CREATE,
        editingEmployee ? `employees/${editingEmployee.id}` : 'employees'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveEmployee = async (employeeId: string) => {
    if (!user || user.role !== 'ADMIN') return;
    const assignedCount = customers.filter((c) => c.assignedEmployeeId === employeeId).length;
    if (assignedCount > 0) {
      showMessage(
        'error',
        lang === 'en'
          ? `Cannot remove agent with ${assignedCount} assigned customers. Deactivate instead.`
          : `इस एजेंट के पास ${assignedCount} ग्राहक हैं। हटाने के बजाय निष्क्रिय करें।`
      );
      return;
    }

    try {
      await deleteDoc(doc(db, 'employees', employeeId));
      const sessSnap = await getDocs(
        query(
          collection(db, 'agentSessions'),
          where('adminUid', '==', user.uid),
          where('employeeId', '==', employeeId)
        )
      );
      for (const s of sessSnap.docs) {
        await deleteDoc(doc(db, 'agentSessions', s.id));
      }
      showMessage('success', lang === 'en' ? 'Agent removed' : 'एजेंट हटाया गया');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `employees/${employeeId}`);
    }
  };

  const openAdminCredsModal = () => {
    setAdminCurrPass('');
    setAdminNewName(user?.name || '');
    setAdminNewLoginId(user?.loginId || '');
    setAdminNewPass('');
    setShowAdminCredsModal(true);
  };

  const handleSaveAdminCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || user.role !== 'ADMIN') return;

    const cleanName = adminNewName.trim();
    const cleanLoginId = adminNewLoginId.trim();
    if (cleanName.length < 1 || cleanName.length > 100) {
      showMessage('error', lang === 'en' ? 'Enter a valid Admin name' : 'सही एडमिन नाम दर्ज करें');
      return;
    }
    if (cleanLoginId.length < 3 || cleanLoginId.length > 64) {
      showMessage('error', lang === 'en' ? 'Login ID must be 3–64 characters' : 'लॉगिन आईडी 3–64 अक्षरों की होनी चाहिए');
      return;
    }
    if (adminNewPass.length > 0 && adminNewPass.length < 6) {
      showMessage('error', lang === 'en' ? 'New password must be at least 6 characters' : 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए');
      return;
    }

    setSubmitting(true);
    try {
      const adminRef = doc(db, 'admins', user.uid);
      const snap = await getDoc(adminRef);
      if (!snap.exists()) throw new Error('Admin record not found');
      const existing = snap.data() as {passwordHash?: string};
      if (existing.passwordHash) {
        const ok = await verifyPassword(adminCurrPass, existing.passwordHash);
        if (!ok) {
          showMessage('error', lang === 'en' ? 'Current password is incorrect' : 'वर्तमान पासवर्ड गलत है');
          return;
        }
      }

      const nextHash =
        adminNewPass.length >= 6
          ? await hashPassword(adminNewPass)
          : existing.passwordHash || (await hashPassword(adminCurrPass));

      await updateDoc(adminRef, {
        name: cleanName,
        loginId: cleanLoginId,
        passwordHash: nextHash,
        updatedAt: serverTimestamp(),
      });

      setUser((prev) =>
        prev ? {...prev, name: cleanName, loginId: cleanLoginId} : prev
      );
      setShowAdminCredsModal(false);
      showMessage('success', t.credentialsUpdated);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `admins/${user.uid}`);
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered lists
  const emiCustomers = useMemo(() => {
    const q = emiSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !c.isClosed &&
        c.remainingBalance > 0 &&
        (!q || c.fullName.toLowerCase().includes(q) || c.mobileNumber.includes(q))
    );
  }, [customers, emiSearch]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        c.mobileNumber.includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const reportCollections = useMemo(() => {
    if (reportTab === 'daily') {
      return collections.filter(
        (c) =>
          c.collectionDate === reportDate &&
          (selectedDailyAgentId === 'ALL' || c.collectedByEmployeeId === selectedDailyAgentId)
      );
    }
    if (reportTab === 'monthly') return collections.filter((c) => c.collectionDate.startsWith(reportMonth));
    if (reportTab === 'yearly') return collections.filter((c) => c.collectionDate.startsWith(`${reportYear}-`));
    return collections;
  }, [collections, reportTab, reportDate, reportMonth, reportYear, selectedDailyAgentId]);

  const dailyAgentBreakdown = useMemo(() => {
    const dayCols = collections.filter((c) => c.collectionDate === reportDate);
    return employees.map((emp) => {
      const empDayCols = dayCols.filter((c) => c.collectedByEmployeeId === emp.id);
      return {
        employee: emp,
        count: empDayCols.length,
        total: empDayCols.reduce((sum, c) => sum + c.amountCollected, 0),
      };
    });
  }, [collections, employees, reportDate]);

  const yearlyMonthlyBreakdown = useMemo(() => {
    const yearCols = collections.filter((c) => c.collectionDate.startsWith(`${reportYear}-`));
    const byMonth = new Map<string, {month: string; count: number; total: number}>();
    for (const c of yearCols) {
      const m = c.collectionDate.slice(0, 7);
      const prev = byMonth.get(m) || {month: m, count: 0, total: 0};
      prev.count += 1;
      prev.total += c.amountCollected;
      byMonth.set(m, prev);
    }
    return Array.from(byMonth.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [collections, reportYear]);

  const employeeStats = useMemo(() => {
    return employees.map((emp) => {
      const empCols = collections.filter((c) => c.collectedByEmployeeId === emp.id);
      const todayTotal = empCols.filter((c) => c.collectionDate === today).reduce((a, b) => a + b.amountCollected, 0);
      const monthTotal = empCols
        .filter((c) => c.collectionDate.startsWith(currentMonth))
        .reduce((a, b) => a + b.amountCollected, 0);
      const totalAll = empCols.reduce((a, b) => a + b.amountCollected, 0);
      const assignedCustomers = customers.filter((c) => c.assignedEmployeeId === emp.id);
      const outstanding = assignedCustomers.reduce((a, b) => a + b.remainingBalance, 0);
      return {
        employee: emp,
        collectionsCount: empCols.length,
        todayTotal,
        monthTotal,
        totalAll,
        customerCount: assignedCustomers.length,
        outstanding,
      };
    });
  }, [employees, collections, customers, today, currentMonth]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Loading FAST PURSE...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen
          lang={lang}
          onToggleLanguage={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
          onOpenAndroidGuide={() => setShowAndroidGuide(true)}
          onAuthSuccess={handleAuthSuccess}
        />
        {showAndroidGuide && <AndroidGuideModal lang={lang} onClose={() => setShowAndroidGuide(false)} />}
      </>
    );
  }

  const isAdmin = user.role === 'ADMIN';
  const navItems: Array<{id: AppTab; label: string; icon: React.ReactNode}> = [
    {id: 'dashboard', label: t.dashboard, icon: <LayoutDashboard className="w-5 h-5" />},
    {id: 'collect', label: t.collectEmi, icon: <IndianRupee className="w-5 h-5" />},
    {id: 'customers', label: t.customers, icon: <Users className="w-5 h-5" />},
    {id: 'reports', label: t.reports, icon: <FileText className="w-5 h-5" />},
    ...(isAdmin ? [{id: 'employees' as AppTab, label: t.employees, icon: <Wallet className="w-5 h-5" />}] : []),
  ];

  const reportTotalCollected = reportCollections.reduce((acc, c) => acc + c.amountCollected, 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="px-6 py-5 border-b border-slate-200">
          <div className="font-display text-xl font-extrabold tracking-tight text-emerald-900">{t.appName}</div>
          <p className="mt-1 text-xs font-semibold text-slate-800 truncate">
            {user.name} · {user.role === 'ADMIN' ? t.adminLogin : t.employeeLogin}
          </p>
          <p className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">{user.email}</p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 min-h-[46px] rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                  active ? 'bg-emerald-800 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200/70 px-3 py-2 text-xs text-emerald-900">
            <MailCheck className="w-4 h-4 text-emerald-800 shrink-0" />
            <span className="truncate font-medium">{t.onlineCloudBadge}</span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={openAdminCredsModal}
              className="w-full flex items-center justify-center gap-2 min-h-[42px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4 text-emerald-800" />
              {t.adminSettings}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAndroidGuide(true)}
            className="w-full flex items-center justify-center gap-2 min-h-[42px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Smartphone className="w-4 h-4 text-emerald-800" />
            {t.androidAppButton}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 min-h-[42px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            {t.signOut}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen pb-20 lg:pb-8">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display text-lg font-extrabold text-emerald-900 whitespace-nowrap shrink-0">
              {t.appName}
            </span>
            <h1 className="hidden lg:block font-display text-base font-bold text-slate-900 truncate">
              {navItems.find((i) => i.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />

            <div className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-900 whitespace-nowrap">
              <Cloud className="w-4 h-4 text-emerald-800" />
              <span>{t.syncBackup}</span>
            </div>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Globe className="w-4 h-4 text-emerald-800" />
              <span>{lang === 'en' ? 'हिन्दी' : 'EN'}</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={openAdminCredsModal}
                aria-label={t.adminSettings}
                className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-emerald-800"
              >
                <KeyRound className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              aria-label={t.signOut}
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {!isOnline && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900">
            <CloudOff className="w-4 h-4 shrink-0" />
            <span>{t.offlineModeBanner}</span>
          </div>
        )}

        {toast && (
          <div className="px-4 sm:px-6 pt-4">
            <div
              className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 ${
                toast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{toast.text}</span>
              </div>
              <button type="button" onClick={() => setToast(null)} className="text-current opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
          {/* DASHBOARD VIEW */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
                <div className="md:col-span-5 rounded-2xl bg-emerald-900 text-white p-6 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-medium text-emerald-200">{t.todaysCollection}</p>
                    <p className="mt-2 font-mono text-3xl sm:text-4xl font-bold tabular-nums">
                      {formatINR(metrics.todaysCollection)}
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-emerald-800 flex items-center justify-between text-xs text-emerald-100">
                    <span>{t.monthlyCollection}</span>
                    <span className="font-mono font-semibold tabular-nums">{formatINR(metrics.monthlyCollection)}</span>
                  </div>
                </div>

                <div className="md:col-span-7 grid grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-white border border-slate-200 p-5">
                    <p className="text-xs font-medium text-slate-500">{t.totalCustomers}</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {metrics.totalCustomers}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white border border-slate-200 p-5">
                    <p className="text-xs font-medium text-slate-500">{t.activeLoans}</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {metrics.activeLoans}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white border border-slate-200 p-5 col-span-2 sm:col-span-1">
                    <p className="text-xs font-medium text-slate-500">{t.totalOutstanding}</p>
                    <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {formatINR(metrics.totalOutstanding)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white border border-slate-200 p-5 col-span-2 sm:col-span-1">
                    <p className="text-xs font-medium text-slate-500">{t.totalCollected}</p>
                    <p className="mt-2 font-mono text-xl font-bold text-emerald-800 tabular-nums">
                      {formatINR(metrics.totalCollected)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Separate Agent-Wise Daily Collections (Admin) */}
              {isAdmin && employeeStats.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-slate-700">{t.agentWiseSeparate}</h2>
                    <button
                      type="button"
                      onClick={() => {
                        setReportTab('daily');
                        setReportDate(today);
                        setSelectedDailyAgentId('ALL');
                        setActiveTab('reports');
                      }}
                      className="text-xs font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                    >
                      {t.dailyReport} →
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {employeeStats.map((st) => (
                      <button
                        key={st.employee.id}
                        type="button"
                        onClick={() => {
                          setReportTab('daily');
                          setReportDate(today);
                          setSelectedDailyAgentId(st.employee.id);
                          setActiveTab('reports');
                        }}
                        className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-300 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-slate-900 truncate">
                              {st.employee.fullName}
                            </p>
                            <p className="font-mono text-xs text-slate-500 truncate">
                              {st.employee.loginId} · {st.customerCount} {t.customers}
                            </p>
                          </div>
                          <span className="font-mono text-base font-bold text-emerald-800 tabular-nums shrink-0">
                            {formatINR(st.todayTotal)}
                          </span>
                        </div>
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                          <span>{t.todaysCollection}</span>
                          <span className="font-mono tabular-nums">
                            {t.totalOutstanding}: {formatINR(st.outstanding)}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Actions */}
              <div className="space-y-3">
                <h2 className="font-display text-sm font-bold text-slate-700">{t.quickActions}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab('collect')}
                    className="flex items-center justify-center gap-2.5 min-h-[56px] rounded-xl bg-emerald-800 text-white font-bold text-sm hover:bg-emerald-900 transition-colors px-4"
                  >
                    <IndianRupee className="w-5 h-5" />
                    <span>{t.collectEmi}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAddCustomerModal}
                    className="flex items-center justify-center gap-2.5 min-h-[56px] rounded-xl bg-white border border-slate-200 text-slate-900 font-semibold text-sm hover:bg-slate-50 transition-colors px-4"
                  >
                    <Plus className="w-5 h-5 text-emerald-800" />
                    <span>{t.addCustomer}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('reports')}
                    className="flex items-center justify-center gap-2.5 min-h-[56px] rounded-xl bg-white border border-slate-200 text-slate-900 font-semibold text-sm hover:bg-slate-50 transition-colors px-4"
                  >
                    <FileText className="w-5 h-5 text-emerald-800" />
                    <span>{t.reports}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAndroidGuide(true)}
                    className="flex items-center justify-center gap-2.5 min-h-[56px] rounded-xl bg-white border border-slate-200 text-slate-900 font-semibold text-sm hover:bg-slate-50 transition-colors px-4"
                  >
                    <Smartphone className="w-5 h-5 text-emerald-800" />
                    <span>{t.androidAppButton}</span>
                  </button>
                </div>
              </div>

              {/* Recent Collections Table */}
              <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {lang === 'en' ? 'Recent EMI Collections' : 'हालिया ईएमआई वसूली'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('reports')}
                    className="text-xs font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                  >
                    {t.reports} →
                  </button>
                </div>
                {collections.length === 0 ? (
                  <div className="p-8 text-center">
                    <p className="text-sm font-semibold text-slate-900">{t.noCollectionsTitle}</p>
                    <p className="mt-1 text-xs text-slate-500">{t.noCollectionsDesc}</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {collections.slice(0, 8).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveReceipt(item)}
                        className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 text-left transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{item.customerName}</p>
                          <p className="text-xs text-slate-500 truncate font-mono">
                            {item.receiptNumber} · {item.collectionDate} {item.collectionTime} · {item.collectedByEmployeeName}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-sm font-bold text-emerald-800 tabular-nums">
                            +{formatINR(item.amountCollected)}
                          </p>
                          <p className="font-mono text-xs text-slate-500 tabular-nums">
                            {formatINR(item.remainingBalanceAfter)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* COLLECT EMI VIEW */}
          {activeTab === 'collect' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={emiSearch}
                  onChange={(e) => setEmiSearch(e.target.value)}
                  placeholder={t.searchHint}
                  className="w-full min-h-[50px] pl-11 pr-4 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              {emiCustomers.length === 0 ? (
                <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center space-y-3">
                  <p className="text-base font-bold text-slate-900">{t.noCustomersTitle}</p>
                  <p className="text-sm text-slate-500">{t.noCustomersDesc}</p>
                  <button
                    type="button"
                    onClick={openAddCustomerModal}
                    className="inline-flex items-center gap-2 min-h-[46px] px-5 rounded-xl bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900"
                  >
                    <Plus className="w-4 h-4" />
                    {t.addCustomer}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {emiCustomers.map((cust) => {
                    const existingReceipt = paidTodayByCustomerId.get(cust.id);
                    const dueToday = Math.min(cust.dailyEmiAmount, cust.remainingBalance);
                    const rawInput = customEmiByCustomerId[cust.id] ?? String(dueToday);
                    const numericInput = Number(rawInput);
                    const isValidCustom =
                      Number.isFinite(numericInput) &&
                      numericInput > 0 &&
                      numericInput <= cust.remainingBalance;

                    return (
                      <div key={cust.id} className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-3">
                            <h3 className="font-display text-base font-bold text-slate-900">{cust.fullName}</h3>
                            <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                              {cust.mobileNumber}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {cust.address} · {t.assignedEmployee}: {cust.assignedEmployeeName}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100">
                          <div>
                            <p className="text-xs text-slate-500">{t.scheduledEmi}</p>
                            <p className="font-mono text-lg font-bold text-emerald-800 tabular-nums">
                              {formatINR(dueToday)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-slate-500">{t.remainingBalance}</p>
                            <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                              {formatINR(cust.remainingBalance)}
                            </p>
                          </div>
                        </div>

                        {existingReceipt ? (
                          <button
                            type="button"
                            onClick={() => setActiveReceipt(existingReceipt)}
                            className="w-full min-h-[48px] rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition-colors"
                          >
                            {t.collectedToday} · {t.viewTodayReceipt}
                          </button>
                        ) : (
                          <div className="space-y-2.5">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                {t.customEmiAmount}
                              </label>
                              <input
                                type="number"
                                inputMode="decimal"
                                min={1}
                                max={cust.remainingBalance}
                                step="any"
                                value={rawInput}
                                onChange={(e) =>
                                  setCustomEmiByCustomerId((prev) => ({
                                    ...prev,
                                    [cust.id]: e.target.value,
                                  }))
                                }
                                className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-base font-bold text-slate-900 tabular-nums focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCollectEmi(cust, rawInput)}
                              className="w-full min-h-[50px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 transition-colors"
                            >
                              {t.collectNow} ({isValidCustom ? formatINR(numericInput) : formatINR(dueToday)})
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* CUSTOMERS VIEW */}
          {activeTab === 'customers' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder={t.searchHint}
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <button
                  type="button"
                  onClick={openAddCustomerModal}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  {t.addCustomer}
                </button>
              </div>

              {filteredCustomers.length === 0 ? (
                <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center space-y-2">
                  <p className="text-base font-bold text-slate-900">{t.noCustomersTitle}</p>
                  <p className="text-sm text-slate-500">{t.noCustomersDesc}</p>
                </div>
              ) : (
                <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                        <th className="py-3.5 px-4">{t.customerName}</th>
                        <th className="py-3.5 px-4">{t.mobileNumber}</th>
                        <th className="py-3.5 px-4">{t.loanStartDate}</th>
                        <th className="py-3.5 px-4 text-right">{t.loanAmount}</th>
                        <th className="py-3.5 px-4 text-right">{t.dailyEmi}</th>
                        <th className="py-3.5 px-4 text-right">{t.remainingBalance}</th>
                        <th className="py-3.5 px-4">{t.assignedEmployee}</th>
                        <th className="py-3.5 px-4 text-right">{t.removeCustomer}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredCustomers.map((cust) => (
                        <tr key={cust.id} className="hover:bg-slate-50">
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-900">{cust.fullName}</p>
                            <p className="text-xs text-slate-500 truncate max-w-[200px]">{cust.address}</p>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-slate-700 tabular-nums">{cust.mobileNumber}</td>
                          <td className="py-3.5 px-4 font-mono text-slate-600 tabular-nums">{cust.loanStartDate}</td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-700 tabular-nums">
                            {formatINR(cust.loanAmount)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-700 tabular-nums">
                            {formatINR(cust.dailyEmiAmount)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
                            {cust.isClosed ? t.closed : formatINR(cust.remainingBalance)}
                          </td>
                          <td className="py-3.5 px-4 text-slate-700">{cust.assignedEmployeeName}</td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setCustomerToDelete(cust)}
                              aria-label={`${t.removeCustomer} ${cust.fullName}`}
                              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t.removeCustomer}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* REPORTS VIEW */}
          {activeTab === 'reports' && (
            <div className="space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-200/70 self-start">
                  <button
                    type="button"
                    onClick={() => setReportTab('daily')}
                    className={`px-3.5 min-h-[40px] rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      reportTab === 'daily' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t.dailyReport}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportTab('monthly')}
                    className={`px-3.5 min-h-[40px] rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      reportTab === 'monthly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t.monthlyReport}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportTab('yearly')}
                    className={`px-3.5 min-h-[40px] rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      reportTab === 'yearly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t.yearlyReport}
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setReportTab('employee')}
                      className={`px-3.5 min-h-[40px] rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                        reportTab === 'employee' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {t.employeeReport}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {reportTab === 'daily' && (
                    <>
                      <input
                        type="date"
                        value={reportDate}
                        onChange={(e) => setReportDate(e.target.value)}
                        className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono text-slate-800"
                      />
                      {isAdmin && (
                        <select
                          value={selectedDailyAgentId}
                          onChange={(e) => setSelectedDailyAgentId(e.target.value)}
                          className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                        >
                          <option value="ALL">{t.allAgents}</option>
                          {employees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.fullName}
                            </option>
                          ))}
                        </select>
                      )}
                    </>
                  )}
                  {reportTab === 'monthly' && (
                    <input
                      type="month"
                      value={reportMonth}
                      onChange={(e) => setReportMonth(e.target.value)}
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono text-slate-800"
                    />
                  )}
                  {reportTab === 'yearly' && (
                    <select
                      value={reportYear}
                      onChange={(e) => setReportYear(e.target.value)}
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono text-slate-800"
                    >
                      {Array.from({length: 11}, (_, idx) => String(2022 + idx)).map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const selectedAgentName =
                        selectedDailyAgentId === 'ALL'
                          ? ''
                          : `_${employees.find((e) => e.id === selectedDailyAgentId)?.fullName || ''}`;
                      const title =
                        reportTab === 'daily'
                          ? `Daily Report ${reportDate}${selectedAgentName}`
                          : reportTab === 'monthly'
                          ? `Monthly Consolidated Report ${reportMonth}`
                          : reportTab === 'yearly'
                          ? `Yearly Consolidated Report ${reportYear}`
                          : 'Employee Collection Report';
                      exportReportToPdf(title, reportCollections, customers, employeeStats, reportTab);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4" />
                    {t.exportPdf}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const selectedAgentName =
                        selectedDailyAgentId === 'ALL'
                          ? ''
                          : `_${employees.find((e) => e.id === selectedDailyAgentId)?.fullName || ''}`;
                      const title =
                        reportTab === 'daily'
                          ? `Daily Report ${reportDate}${selectedAgentName}`
                          : reportTab === 'monthly'
                          ? `Monthly Consolidated Report ${reportMonth}`
                          : reportTab === 'yearly'
                          ? `Yearly Consolidated Report ${reportYear}`
                          : 'Employee Collection Report';
                      exportReportToExcel(title, reportCollections, customers, employeeStats);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-800" />
                    {t.exportExcel}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white border border-slate-200 p-5">
                  <p className="text-xs text-slate-500">
                    {reportTab === 'monthly' || reportTab === 'yearly'
                      ? t.consolidatedAllAgents
                      : selectedDailyAgentId !== 'ALL' && reportTab === 'daily'
                      ? employees.find((e) => e.id === selectedDailyAgentId)?.fullName || t.totalCollected
                      : t.totalCollected}
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-800 tabular-nums">
                    {formatINR(reportTotalCollected)}
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-5">
                  <p className="text-xs text-slate-500">{t.totalOutstanding}</p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {formatINR(metrics.totalOutstanding)}
                  </p>
                </div>
              </div>

              {reportTab === 'daily' && isAdmin && dailyAgentBreakdown.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-600">
                    {t.agentWiseSeparate} · {reportDate}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {dailyAgentBreakdown.map((item) => {
                      const active = selectedDailyAgentId === item.employee.id;
                      return (
                        <button
                          key={item.employee.id}
                          type="button"
                          onClick={() =>
                            setSelectedDailyAgentId((prev) =>
                              prev === item.employee.id ? 'ALL' : item.employee.id
                            )
                          }
                          className={`rounded-xl border p-4 text-left transition-colors ${
                            active
                              ? 'bg-emerald-50 border-emerald-700'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {item.employee.fullName}
                            </span>
                            <span className="font-mono text-sm font-bold text-emerald-800 tabular-nums shrink-0">
                              {formatINR(item.total)}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-xs text-slate-500">
                            {item.count} {t.collectionsCount} · {item.employee.loginId}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {reportTab === 'yearly' && yearlyMonthlyBreakdown.length > 0 && (
                <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
                  <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-700">
                    {t.consolidatedAllAgents} · {reportYear}
                  </div>
                  <table className="w-full text-left border-collapse min-w-[420px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                        <th className="py-2.5 px-4">{t.selectMonth}</th>
                        <th className="py-2.5 px-4 text-right">{t.collectionsCount}</th>
                        <th className="py-2.5 px-4 text-right">{t.totalCollected}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {yearlyMonthlyBreakdown.map((m) => (
                        <tr key={m.month} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{m.month}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{m.count}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold text-emerald-800 tabular-nums">
                            {formatINR(m.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {reportTab === 'employee' && isAdmin ? (
                <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[640px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                        <th className="py-3.5 px-4">{t.employees}</th>
                        <th className="py-3.5 px-4 text-right">{t.customers}</th>
                        <th className="py-3.5 px-4 text-right">{t.collectionsCount}</th>
                        <th className="py-3.5 px-4 text-right">{t.todaysCollection}</th>
                        <th className="py-3.5 px-4 text-right">{t.monthlyCollection}</th>
                        <th className="py-3.5 px-4 text-right">{t.activePortfolio}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {employeeStats.map((st) => (
                        <tr key={st.employee.id} className="hover:bg-slate-50">
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-900">{st.employee.fullName}</p>
                            <p className="text-xs text-slate-500 font-mono">
                              {st.employee.loginId} · {st.employee.invitedEmail}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums">{st.customerCount}</td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums">{st.collectionsCount}</td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-emerald-800 tabular-nums">
                            {formatINR(st.todayTotal)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-800 tabular-nums">
                            {formatINR(st.monthTotal)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-900 tabular-nums">
                            {formatINR(st.outstanding)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
                  {reportCollections.length === 0 ? (
                    <div className="p-10 text-center">
                      <p className="text-sm font-bold text-slate-900">{t.noCollectionsTitle}</p>
                      <p className="mt-1 text-xs text-slate-500">{t.noCollectionsDesc}</p>
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse min-w-[680px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                          <th className="py-3.5 px-4">{t.receiptNumber}</th>
                          <th className="py-3.5 px-4">{t.dateTime}</th>
                          <th className="py-3.5 px-4">{t.customerName}</th>
                          <th className="py-3.5 px-4">{t.collectedBy}</th>
                          <th className="py-3.5 px-4 text-right">{t.amountPaid}</th>
                          <th className="py-3.5 px-4 text-right">{t.closingBalance}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {reportCollections.map((item) => (
                          <tr
                            key={item.id}
                            onClick={() => setActiveReceipt(item)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-3.5 px-4 font-mono text-xs font-semibold text-emerald-900">
                              {item.receiptNumber}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                              {item.collectionDate} {item.collectionTime}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-slate-900">{item.customerName}</p>
                              <p className="font-mono text-xs text-slate-500">{item.customerMobile}</p>
                            </td>
                            <td className="py-3.5 px-4 text-slate-700">{item.collectedByEmployeeName}</td>
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-800 tabular-nums">
                              {formatINR(item.amountCollected)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono text-slate-900 tabular-nums">
                              {formatINR(item.remainingBalanceAfter)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          )}

          {/* EMPLOYEES VIEW (Admin Only) */}
          {activeTab === 'employees' && isAdmin && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">{t.employees}</h2>
                  <p className="text-xs text-slate-500">{t.onlyAdminCanEditCreds}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={openAdminCredsModal}
                    className="inline-flex items-center gap-2 min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <KeyRound className="w-4 h-4 text-emerald-800" />
                    {t.adminSettings}
                  </button>
                  <button
                    type="button"
                    onClick={openAddEmployeeModal}
                    className="inline-flex items-center gap-2 min-h-[48px] px-5 rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    {t.addEmployee}
                  </button>
                </div>
              </div>

              {employees.length === 0 ? (
                <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center space-y-2">
                  <p className="text-base font-bold text-slate-900">{t.noEmployeesTitle}</p>
                  <p className="text-sm text-slate-500">{t.noEmployeesDesc}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {employeeStats.map((st) => (
                    <div key={st.employee.id} className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-bold text-slate-900 truncate">
                            {st.employee.fullName}
                          </h3>
                          <p className="font-mono text-xs text-slate-600 truncate">
                            {st.employee.invitedEmail}
                          </p>
                          <p className="font-mono text-xs text-slate-500 mt-0.5">
                            ID: {st.employee.loginId} · {st.employee.mobileNumber} ·{' '}
                            {st.employee.isActive ? t.active : t.inactive}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditEmployeeModal(st.employee)}
                            aria-label="Edit employee"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveEmployee(st.employee.id)}
                            aria-label="Remove employee"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-xs">
                        <div>
                          <p className="text-slate-500">{t.customers}</p>
                          <p className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">{st.customerCount}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">{t.todaysCollection}</p>
                          <p className="mt-0.5 font-mono font-bold text-emerald-800 tabular-nums">
                            {formatINR(st.todayTotal)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-slate-500">{t.totalCollected}</p>
                          <p className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                            {formatINR(st.totalAll)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-flow-col auto-cols-fr items-center px-1">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                active ? 'text-emerald-800' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[72px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Add Customer Modal */}
      {showCustomerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-display text-lg font-bold text-slate-900">{t.addCustomer}</h3>
              <button
                type="button"
                onClick={() => setShowCustomerModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.customerName}</label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.mobileNumber}</label>
                  <input
                    type="tel"
                    required
                    value={custMobile}
                    onChange={(e) => setCustMobile(e.target.value)}
                    placeholder="9876543210"
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.loanStartDate}</label>
                  <input
                    type="date"
                    required
                    value={custStartDate}
                    onChange={(e) => setCustStartDate(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.address}</label>
                <input
                  type="text"
                  required
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.loanAmount} (₹)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={custLoanAmount}
                    onChange={(e) => setCustLoanAmount(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.dailyEmi} (₹)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={custDailyEmi}
                    onChange={(e) => setCustDailyEmi(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                  />
                </div>
              </div>

              {isAdmin && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.assignedEmployee}</label>
                  <select
                    required
                    value={custAssignedEmpId}
                    onChange={(e) => setCustAssignedEmpId(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
                  >
                    <option value="">-- Select Agent --</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.loginId})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowCustomerModal(false)}
                  className="flex-1 min-h-[48px] rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 disabled:opacity-60"
                >
                  {submitting ? '...' : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Remove / Early Payoff Customer Confirmation Modal */}
      {customerToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-display text-lg font-bold text-slate-900">{t.deleteCustomerTitle}</h3>
              <button
                type="button"
                onClick={() => setCustomerToDelete(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">{t.deleteCustomerDesc}</p>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{customerToDelete.fullName}</span>
                <span className="font-mono text-xs text-slate-500">{customerToDelete.mobileNumber}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span>{t.remainingBalance}</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatINR(customerToDelete.remainingBalance)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              {!customerToDelete.isClosed &&
                customerToDelete.remainingBalance > 0 &&
                !paidTodayByCustomerId.has(customerToDelete.id) && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSettleAndDeleteCustomer(customerToDelete)}
                    className="w-full min-h-[48px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 disabled:opacity-60 px-4"
                  >
                    {submitting
                      ? '...'
                      : `${t.payoffAndRemoveCustomer} (${formatINR(customerToDelete.remainingBalance)})`}
                  </button>
                )}

              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDeleteCustomerDirectly(customerToDelete)}
                className="w-full min-h-[48px] rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700 disabled:opacity-60 px-4"
              >
                {submitting ? '...' : t.removeCustomerOnly}
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setCustomerToDelete(null)}
                className="w-full min-h-[46px] rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invite / Edit Agent Modal (Admin Only) */}
      {showEmployeeModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingEmployee ? t.editEmployee : t.addEmployee}
              </h3>
              <button
                type="button"
                onClick={() => setShowEmployeeModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="Ramesh Verma"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.agentGmail}</label>
                <input
                  type="email"
                  required
                  value={empInvitedEmail}
                  onChange={(e) => setEmpInvitedEmail(e.target.value)}
                  placeholder="agent.name@gmail.com"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.agentLoginId}</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={empLoginId}
                  onChange={(e) => setEmpLoginId(e.target.value)}
                  placeholder="emp101"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.mobileNumber}</label>
                <input
                  type="tel"
                  required
                  value={empMobile}
                  onChange={(e) => setEmpMobile(e.target.value)}
                  placeholder="9876543210"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {editingEmployee
                    ? lang === 'en'
                      ? `${t.password} (leave blank to keep unchanged)`
                      : `${t.password} (बदलने के लिए नया लिखें)`
                    : t.password}
                </label>
                <input
                  type="password"
                  required={!editingEmployee}
                  minLength={editingEmployee ? undefined : 6}
                  value={empPassword}
                  onChange={(e) => setEmpPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              {editingEmployee && (
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 pt-1">
                  <input
                    type="checkbox"
                    checked={empActive}
                    onChange={(e) => setEmpActive(e.target.checked)}
                    className="w-4 h-4 accent-emerald-800"
                  />
                  <span>{t.active}</span>
                </label>
              )}

              <p className="text-[11px] text-slate-500">{t.onlyAdminCanEditCreds}</p>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowEmployeeModal(false)}
                  className="flex-1 min-h-[48px] rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 disabled:opacity-60"
                >
                  {submitting ? '...' : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin ID & Password Change Modal */}
      {showAdminCredsModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-display text-lg font-bold text-slate-900">{t.changeAdminCredentials}</h3>
              <button
                type="button"
                onClick={() => setShowAdminCredsModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdminCredentials} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.currentPassword}</label>
                <input
                  type="password"
                  required
                  value={adminCurrPass}
                  onChange={(e) => setAdminCurrPass(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.adminName}</label>
                <input
                  type="text"
                  required
                  value={adminNewName}
                  onChange={(e) => setAdminNewName(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.newLoginId}</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={adminNewLoginId}
                  onChange={(e) => setAdminNewLoginId(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.newPassword}</label>
                <input
                  type="password"
                  minLength={6}
                  value={adminNewPass}
                  onChange={(e) => setAdminNewPass(e.target.value)}
                  placeholder="••••••"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowAdminCredsModal(false)}
                  className="flex-1 min-h-[48px] rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 disabled:opacity-60"
                >
                  {submitting ? '...' : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeReceipt && <ReceiptModal receipt={activeReceipt} lang={lang} onClose={() => setActiveReceipt(null)} />}
      {showAndroidGuide && <AndroidGuideModal lang={lang} onClose={() => setShowAndroidGuide(false)} />}
    </div>
  );
}
