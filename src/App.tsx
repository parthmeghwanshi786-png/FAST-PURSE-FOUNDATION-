import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  CloudUpload,
  Edit3,
  FileSpreadsheet,
  FileText,
  Globe,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Plus,
  Search,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {AuthScreen} from './components/AuthScreen';
import {AndroidGuideModal} from './components/AndroidGuideModal';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ReceiptModal} from './components/ReceiptModal';
import {
  cacheSnapshotLocally,
  collectEmiOffline,
  getPendingSyncItems,
  loadLocalSnapshot,
  saveCustomerOffline,
} from './db/offlineDb';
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

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const t = getTranslations(lang);

  // Auth state kept strictly in React memory (never localStorage/sessionStorage)
  const [authStatus, setAuthStatus] = useState<{adminConfigured: boolean; envManaged: boolean} | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [collections, setCollections] = useState<EmiCollection[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(0);

  const [toast, setToast] = useState<{type: 'success' | 'error'; text: string} | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<EmiCollection | null>(null);
  const [showAndroidGuide, setShowAndroidGuide] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Search & filters
  const [emiSearch, setEmiSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [reportTab, setReportTab] = useState<'daily' | 'monthly' | 'employee'>('daily');
  const [reportDate, setReportDate] = useState<string>(todayIso());
  const [reportMonth, setReportMonth] = useState<string>(todayIso().slice(0, 7));

  // Modals
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showEmployeeModal, setShowEmployeeModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);

  // Customer form state
  const [custName, setCustName] = useState('');
  const [custMobile, setCustMobile] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custLoanAmount, setCustLoanAmount] = useState('');
  const [custDailyEmi, setCustDailyEmi] = useState('');
  const [custStartDate, setCustStartDate] = useState(todayIso());
  const [custAssignedEmpId, setCustAssignedEmpId] = useState('');

  // Employee form state
  const [empName, setEmpName] = useState('');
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

  useEffect(() => {
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data) => setAuthStatus({adminConfigured: Boolean(data.adminConfigured), envManaged: Boolean(data.envManaged)}))
      .catch(() => setAuthStatus({adminConfigured: true, envManaged: false}));
  }, []);

  const refreshPendingCount = useCallback(async () => {
    const pending = await getPendingSyncItems();
    setPendingCount(pending.customers.length + pending.collections.length);
  }, []);

  const loadWorkspaceData = useCallback(
    async (authToken: string, authUser: AuthUser) => {
      try {
        const res = await fetch('/api/bootstrap', {
          headers: {Authorization: `Bearer ${authToken}`},
        });
        if (!res.ok) throw new Error('Bootstrap failed');
        const data = await res.json();
        await cacheSnapshotLocally(data);
        const merged = await loadLocalSnapshot();
        setEmployees(merged.employees);
        setCustomers(
          authUser.role === 'ADMIN'
            ? merged.customers
            : merged.customers.filter((c) => c.assignedEmployeeId === authUser.id)
        );
        setCollections(
          authUser.role === 'ADMIN'
            ? merged.collections
            : merged.collections.filter((p) => p.collectedByEmployeeId === authUser.id)
        );
        await refreshPendingCount();
      } catch {
        const local = await loadLocalSnapshot();
        setEmployees(local.employees);
        setCustomers(
          authUser.role === 'ADMIN'
            ? local.customers
            : local.customers.filter((c) => c.assignedEmployeeId === authUser.id)
        );
        setCollections(
          authUser.role === 'ADMIN'
            ? local.collections
            : local.collections.filter((p) => p.collectedByEmployeeId === authUser.id)
        );
        await refreshPendingCount();
      }
    },
    [refreshPendingCount]
  );

  const handleAuthSuccess = (newToken: string, newUser: AuthUser) => {
    setToken(newToken);
    setUser(newUser);
    setAuthStatus((prev) => (prev ? {...prev, adminConfigured: true} : {adminConfigured: true, envManaged: false}));
    setActiveTab('dashboard');
    loadWorkspaceData(newToken, newUser);
  };

  const handleSignOut = () => {
    setToken(null);
    setUser(null);
    setEmployees([]);
    setCustomers([]);
    setCollections([]);
    setActiveReceipt(null);
  };

  const handleSyncNow = async () => {
    if (!token || !user) return;
    if (!isOnline) {
      showMessage('error', t.offlineModeBanner);
      return;
    }
    setSyncing(true);
    try {
      const pending = await getPendingSyncItems();
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(pending),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      await cacheSnapshotLocally({
        employees: data.employees,
        customers: data.customers,
        collections: data.collections,
      });
      setEmployees(data.employees);
      setCustomers(data.customers);
      setCollections(data.collections);
      await refreshPendingCount();
      showMessage(
        'success',
        `${t.syncSuccess} (+${data.mergedCustomers + data.mergedCollections}, ${data.skippedDuplicates} dup)`
      );
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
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
    setCustName('');
    setCustMobile('');
    setCustAddress('');
    setCustLoanAmount('');
    setCustDailyEmi('');
    setCustStartDate(todayIso());
    setCustAssignedEmpId(user?.role === 'EMPLOYEE' ? user.id : employees[0]?.id || '');
    setShowCustomerModal(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) return;
    const cleanMobile = custMobile.replace(/\D/g, '');
    const loan = Number(custLoanAmount);
    const emi = Number(custDailyEmi);
    const targetEmpId = user.role === 'EMPLOYEE' ? user.id : custAssignedEmpId;

    if (cleanMobile.length !== 10) {
      showMessage('error', lang === 'en' ? 'Enter a valid 10-digit mobile number' : 'सही 10 अंकों का मोबाइल नंबर दर्ज करें');
      return;
    }
    if (!Number.isFinite(loan) || loan <= 0 || !Number.isFinite(emi) || emi <= 0 || emi > loan) {
      showMessage('error', lang === 'en' ? 'Daily EMI must be positive and not exceed Loan Amount' : 'दैनिक ईएमआई 1 से ऋण राशि के बीच होनी चाहिए');
      return;
    }
    if (!targetEmpId) {
      showMessage('error', lang === 'en' ? 'Add an employee first before assigning a customer' : 'ग्राहक जोड़ने से पहले कम से कम एक कर्मचारी जोड़ें');
      return;
    }

    if (isOnline) {
      try {
        const res = await fetch('/api/customers', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            fullName: custName,
            mobileNumber: cleanMobile,
            address: custAddress,
            loanAmount: loan,
            dailyEmiAmount: emi,
            loanStartDate: custStartDate,
            assignedEmployeeId: targetEmpId,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to add customer');
        await saveCustomerOffline({...data.customer, pendingSync: false});
        setCustomers((prev) => [...prev, data.customer]);
        setShowCustomerModal(false);
        showMessage('success', lang === 'en' ? 'Customer loan added' : 'ग्राहक ऋण जोड़ा गया');
        return;
      } catch (err) {
        if (navigator.onLine) {
          showMessage('error', err instanceof Error ? err.message : 'Failed to save customer');
          return;
        }
      }
    }

    // Offline fallback saved to IndexedDB queue
    const assignedEmp = employees.find((emp) => emp.id === targetEmpId);
    const offlineCust: Customer = {
      id: crypto.randomUUID(),
      syncId: crypto.randomUUID(),
      fullName: custName.trim(),
      mobileNumber: cleanMobile,
      address: custAddress.trim(),
      loanAmount: loan,
      dailyEmiAmount: emi,
      loanStartDate: custStartDate,
      remainingBalance: loan,
      assignedEmployeeId: targetEmpId,
      assignedEmployeeSyncId: assignedEmp?.syncId || user.syncId,
      assignedEmployeeName: assignedEmp?.fullName || user.name,
      isClosed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pendingSync: true,
    };
    await saveCustomerOffline(offlineCust);
    setCustomers((prev) => [...prev, offlineCust]);
    await refreshPendingCount();
    setShowCustomerModal(false);
    showMessage('success', lang === 'en' ? 'Customer saved offline (queued for sync)' : 'ग्राहक ऑफ़लाइन सहेजा गया');
  };

  const handleCollectEmi = async (customer: Customer) => {
    if (!token || !user) return;
    if (paidTodayByCustomerId.has(customer.id)) {
      showMessage('error', t.duplicateEmiError);
      return;
    }

    const colDate = todayIso();
    const colTime = nowTimeStr();

    if (isOnline) {
      try {
        const res = await fetch('/api/collections', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            customerId: customer.id,
            collectionDate: colDate,
            collectionTime: colTime,
          }),
        });
        const data = await res.json();
        if (res.status === 409) {
          showMessage('error', t.duplicateEmiError);
          if (data.existingReceipt) setActiveReceipt(data.existingReceipt);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Collection failed');

        const nextCollections = [data.collection, ...collections];
        const nextCustomers = customers.map((c) => (c.id === data.customer.id ? data.customer : c));
        setCollections(nextCollections);
        setCustomers(nextCustomers);
        await cacheSnapshotLocally({employees, customers: nextCustomers, collections: nextCollections});
        setActiveReceipt(data.collection);
        return;
      } catch (err) {
        if (navigator.onLine) {
          showMessage('error', err instanceof Error ? err.message : 'Collection failed');
          return;
        }
      }
    }

    // Offline collection inside IndexedDB
    try {
      const result = await collectEmiOffline(
        customer,
        user.role === 'EMPLOYEE' ? user.id : customer.assignedEmployeeId,
        user.role === 'EMPLOYEE' ? user.syncId : customer.assignedEmployeeSyncId,
        user.role === 'EMPLOYEE' ? user.name : `${user.name} (Admin)`,
        colDate,
        colTime
      );
      setCollections((prev) => [result.collection, ...prev]);
      setCustomers((prev) => prev.map((c) => (c.id === result.customer.id ? result.customer : c)));
      await refreshPendingCount();
      setActiveReceipt(result.collection);
    } catch (err) {
      showMessage(
        'error',
        err instanceof Error && err.message === 'DUPLICATE_EMI_TODAY' ? t.duplicateEmiError : 'Offline collection failed'
      );
    }
  };

  const openAddEmployeeModal = () => {
    setEditingEmployee(null);
    setEmpName('');
    setEmpLoginId('');
    setEmpMobile('');
    setEmpPassword('');
    setEmpActive(true);
    setShowEmployeeModal(true);
  };

  const openEditEmployeeModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setEmpName(emp.fullName);
    setEmpLoginId(emp.loginId);
    setEmpMobile(emp.mobileNumber);
    setEmpPassword('');
    setEmpActive(emp.isActive);
    setShowEmployeeModal(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      const url = editingEmployee ? `/api/employees/${editingEmployee.id}` : '/api/employees';
      const method = editingEmployee ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: empName,
          loginId: empLoginId,
          mobileNumber: empMobile,
          password: empPassword,
          isActive: empActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save employee');

      if (editingEmployee) {
        setEmployees((prev) => prev.map((item) => (item.id === data.employee.id ? data.employee : item)));
        setCustomers((prev) =>
          prev.map((c) =>
            c.assignedEmployeeId === data.employee.id ? {...c, assignedEmployeeName: data.employee.fullName} : c
          )
        );
      } else {
        setEmployees((prev) => [...prev, data.employee]);
      }
      setShowEmployeeModal(false);
      showMessage('success', lang === 'en' ? 'Employee saved' : 'कर्मचारी सहेजा गया');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Employee save failed');
    }
  };

  const handleRemoveEmployee = async (employeeId: string) => {
    if (!token) return;
    try {
      const res = await fetch(`/api/employees/${employeeId}`, {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${token}`},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cannot remove employee');
      setEmployees((prev) => prev.filter((e) => e.id !== employeeId));
      showMessage('success', lang === 'en' ? 'Employee removed' : 'कर्मचारी हटाया गया');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Failed to remove employee');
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
      (c) => !q || c.fullName.toLowerCase().includes(q) || c.mobileNumber.includes(q) || c.address.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const reportCollections = useMemo(() => {
    if (reportTab === 'daily') return collections.filter((c) => c.collectionDate === reportDate);
    if (reportTab === 'monthly') return collections.filter((c) => c.collectionDate.startsWith(reportMonth));
    return collections;
  }, [collections, reportTab, reportDate, reportMonth]);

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

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Loading FAST PURSE...</div>
      </div>
    );
  }

  if (!user || !token) {
    return (
      <>
        <AuthScreen
          adminConfigured={authStatus.adminConfigured}
          envManaged={authStatus.envManaged}
          lang={lang}
          onToggleLanguage={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
          onOpenAndroidGuide={() => setShowAndroidGuide(true)}
          onAdminStateChanged={(next) => setAuthStatus(next)}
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
          <p className="mt-1 text-xs text-slate-500 truncate">
            {user.name} · {user.role === 'ADMIN' ? t.adminLogin : t.employeeLogin}
          </p>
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
        {/* Top Bar (Strictly 1-row, clean actions) */}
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

            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <CloudUpload className="w-4 h-4 text-emerald-800" />
              <span>{syncing ? '...' : t.syncBackup}</span>
              {pendingCount > 0 && (
                <span className="font-mono text-[11px] font-bold text-amber-700">({pendingCount})</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Globe className="w-4 h-4 text-emerald-800" />
              <span>{lang === 'en' ? 'हिन्दी' : 'EN'}</span>
            </button>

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

        {/* Offline Banner */}
        {!isOnline && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900">
            <CloudOff className="w-4 h-4 shrink-0" />
            <span>{t.offlineModeBanner}</span>
          </div>
        )}

        {/* Toast Feedback */}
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

              {/* Large Field-Ready Action Buttons */}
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
                            <p className="text-xs text-slate-500">{t.dailyEmi}</p>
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
                          <button
                            type="button"
                            onClick={() => handleCollectEmi(cust)}
                            className="w-full min-h-[50px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 transition-colors"
                          >
                            {t.collectNow} ({formatINR(dueToday)})
                          </button>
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
                  <table className="w-full text-left border-collapse min-w-[760px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                        <th className="py-3.5 px-4">{t.customerName}</th>
                        <th className="py-3.5 px-4">{t.mobileNumber}</th>
                        <th className="py-3.5 px-4">{t.loanStartDate}</th>
                        <th className="py-3.5 px-4 text-right">{t.loanAmount}</th>
                        <th className="py-3.5 px-4 text-right">{t.dailyEmi}</th>
                        <th className="py-3.5 px-4 text-right">{t.remainingBalance}</th>
                        <th className="py-3.5 px-4">{t.assignedEmployee}</th>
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
                <div className="inline-flex p-1 rounded-xl bg-slate-200/70 self-start">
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
                    <input
                      type="date"
                      value={reportDate}
                      onChange={(e) => setReportDate(e.target.value)}
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono text-slate-800"
                    />
                  )}
                  {reportTab === 'monthly' && (
                    <input
                      type="month"
                      value={reportMonth}
                      onChange={(e) => setReportMonth(e.target.value)}
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono text-slate-800"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      exportReportToPdf(
                        reportTab === 'daily'
                          ? `Daily Report ${reportDate}`
                          : reportTab === 'monthly'
                          ? `Monthly Report ${reportMonth}`
                          : 'Employee Collection Report',
                        reportCollections,
                        customers
                      )
                    }
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4" />
                    {t.exportPdf}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      exportReportToExcel(
                        reportTab === 'daily'
                          ? `Daily Report ${reportDate}`
                          : reportTab === 'monthly'
                          ? `Monthly Report ${reportMonth}`
                          : 'Employee Collection Report',
                        reportCollections,
                        customers
                      )
                    }
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-800" />
                    {t.exportExcel}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white border border-slate-200 p-5">
                  <p className="text-xs text-slate-500">{t.totalCollected}</p>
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
                              {st.employee.loginId} · {st.employee.mobileNumber}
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
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">{t.employees}</h2>
                  <p className="text-xs text-slate-500">
                    {lang === 'en'
                      ? 'Create employee logins and monitor daily EMI performance.'
                      : 'कर्मचारी लॉगिन बनाएं और दैनिक ईएमआई प्रदर्शन की निगरानी करें।'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openAddEmployeeModal}
                  className="inline-flex items-center gap-2 min-h-[48px] px-5 rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  {t.addEmployee}
                </button>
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
                        <div>
                          <h3 className="font-display text-base font-bold text-slate-900">{st.employee.fullName}</h3>
                          <p className="font-mono text-xs text-slate-500">
                            ID: {st.employee.loginId} · {st.employee.mobileNumber} ·{' '}
                            {st.employee.isActive ? t.active : t.inactive}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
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

      {/* Mobile Bottom Navigation Bar (Ergonomic thumb zone, compact 64px <= 15% cap) */}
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
                    <option value="">-- Select Employee --</option>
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
                  className="flex-1 min-h-[48px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Employee Modal (Admin Only) */}
      {showEmployeeModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6">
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
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              {!editingEmployee && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.loginId}</label>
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
              )}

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
                  {editingEmployee ? `${t.password} (leave blank to keep unchanged)` : t.password}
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
                  className="flex-1 min-h-[48px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900"
                >
                  {t.save}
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
