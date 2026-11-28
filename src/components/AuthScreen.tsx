import React, {useState} from 'react';
import {signInWithPopup, signOut} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
  Smartphone,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  hashPassword,
  OperationType,
  verifyPassword,
} from '../firebase';
import {getTranslations} from '../i18n';
import {AuthUser, Employee, Language, UserRole} from '../types';
import {PWAInstallButton} from './PWAInstallButton';

interface AuthScreenProps {
  lang: Language;
  onToggleLanguage: () => void;
  onOpenAndroidGuide: () => void;
  onAuthSuccess: (user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  lang,
  onToggleLanguage,
  onOpenAndroidGuide,
  onAuthSuccess,
}) => {
  const t = getTranslations(lang);
  const [roleTab, setRoleTab] = useState<UserRole>('ADMIN');
  const [adminMode, setAdminMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');

  const [adminName, setAdminName] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedLoginId = loginId.trim();
    const trimmedName = adminName.trim();

    if (adminMode === 'REGISTER') {
      if (trimmedName.length < 2 || trimmedName.length > 100) {
        setError(lang === 'en' ? 'Enter your full name (2–100 chars).' : 'अपना पूरा नाम दर्ज करें (2–100 अक्षर)।');
        return;
      }
      if (trimmedLoginId.length < 3 || trimmedLoginId.length > 64) {
        setError(lang === 'en' ? 'Login ID must be 3–64 characters.' : 'लॉगिन आईडी 3–64 अक्षरों की होनी चाहिए।');
        return;
      }
      if (password.length < 6) {
        setError(lang === 'en' ? 'Password must be at least 6 characters.' : 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।');
        return;
      }
    } else if (!trimmedLoginId || !password) {
      setError(t.adminCredentialsMismatch);
      return;
    }

    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      const emailLower = (fbUser.email || '').trim().toLowerCase();

      if (!fbUser.emailVerified || !emailLower) {
        await signOut(auth);
        setError(t.adminAccountNotFound);
        return;
      }

      // Check if this Gmail is already bound as an Agent (strict RBAC: agents cannot log in or register as Admin)
      const sessionSnap = await getDoc(doc(db, 'agentSessions', fbUser.uid));
      if (sessionSnap.exists()) {
        await signOut(auth);
        setError(t.agentCannotRegisterAsAdmin);
        return;
      }

      let invitedAsAgent = false;
      try {
        const empCheck = await getDocs(
          query(collection(db, 'employees'), where('invitedEmail', '==', emailLower))
        );
        invitedAsAgent = !empCheck.empty;
      } catch {
        // Ignore if not invited
      }
      if (invitedAsAgent) {
        await signOut(auth);
        setError(t.agentCannotRegisterAsAdmin);
        return;
      }

      const adminRef = doc(db, 'admins', fbUser.uid);
      let adminSnap;
      try {
        adminSnap = await getDoc(adminRef);
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.GET, `admins/${fbUser.uid}`);
      }

      if (adminMode === 'REGISTER') {
        if (adminSnap.exists()) {
          await signOut(auth);
          setAdminMode('LOGIN');
          setError(t.adminAlreadyRegistered);
          return;
        }

        const passwordHash = await hashPassword(password);
        try {
          await setDoc(adminRef, {
            uid: fbUser.uid,
            email: emailLower,
            name: trimmedName,
            loginId: trimmedLoginId,
            passwordHash,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.CREATE, `admins/${fbUser.uid}`);
        }

        onAuthSuccess({
          id: fbUser.uid,
          uid: fbUser.uid,
          adminUid: fbUser.uid,
          role: 'ADMIN',
          loginId: trimmedLoginId,
          name: trimmedName,
          email: emailLower,
        });
        return;
      }

      // Admin Sign In
      if (!adminSnap.exists()) {
        await signOut(auth);
        setAdminMode('REGISTER');
        setError(t.adminAccountNotFound);
        return;
      }

      const data = adminSnap.data() as {
        name?: string;
        loginId?: string;
        passwordHash?: string;
      };

      // Seamless upgrade if an Admin profile existed before loginId/passwordHash were added
      if (!data.passwordHash || !data.loginId) {
        const newHash = await hashPassword(password);
        const upgradeName = (data.name || fbUser.displayName || 'Admin').trim().slice(0, 100);
        try {
          await updateDoc(adminRef, {
            name: upgradeName,
            loginId: trimmedLoginId,
            passwordHash: newHash,
            updatedAt: serverTimestamp(),
          });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.UPDATE, `admins/${fbUser.uid}`);
        }
        onAuthSuccess({
          id: fbUser.uid,
          uid: fbUser.uid,
          adminUid: fbUser.uid,
          role: 'ADMIN',
          loginId: trimmedLoginId,
          name: upgradeName,
          email: emailLower,
        });
        return;
      }

      if (data.loginId.trim().toLowerCase() !== trimmedLoginId.toLowerCase()) {
        await signOut(auth);
        setError(t.adminCredentialsMismatch);
        return;
      }

      const passOk = await verifyPassword(password, data.passwordHash);
      if (!passOk) {
        await signOut(auth);
        setError(t.adminCredentialsMismatch);
        return;
      }

      onAuthSuccess({
        id: fbUser.uid,
        uid: fbUser.uid,
        adminUid: fbUser.uid,
        role: 'ADMIN',
        loginId: data.loginId,
        name: String(data.name || fbUser.displayName || 'Admin'),
        email: emailLower,
      });
    } catch (err) {
      const code = (err as {code?: string})?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setError(err instanceof Error ? err.message : 'Google Sign-In failed');
    } finally {
      setLoading(false);
    }
  };

  const handleEmployeeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedLoginId = loginId.trim();
    if (!trimmedLoginId || !password) {
      setError(t.agentCredentialsMismatch);
      return;
    }

    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      const emailLower = (fbUser.email || '').trim().toLowerCase();

      if (!fbUser.emailVerified || !emailLower) {
        await signOut(auth);
        setError(t.agentNotInvitedError);
        return;
      }

      const adminCheck = await getDoc(doc(db, 'admins', fbUser.uid));
      if (adminCheck.exists()) {
        await signOut(auth);
        setError(t.useAdminTabError);
        return;
      }

      let matchedEmployees: Employee[] = [];
      try {
        const q = query(collection(db, 'employees'), where('invitedEmail', '==', emailLower));
        const snap = await getDocs(q);
        matchedEmployees = snap.docs.map((d) => d.data() as Employee);
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.LIST, 'employees');
      }

      if (matchedEmployees.length === 0) {
        await signOut(auth);
        setError(t.agentNotInvitedError);
        return;
      }

      const candidate = matchedEmployees.find(
        (emp) => emp.loginId.trim().toLowerCase() === trimmedLoginId.toLowerCase()
      );

      if (!candidate) {
        await signOut(auth);
        setError(t.agentCredentialsMismatch);
        return;
      }

      if (!candidate.isActive) {
        await signOut(auth);
        setError(t.agentInactiveError);
        return;
      }

      const passwordOk = await verifyPassword(password, candidate.passwordHash);
      if (!passwordOk) {
        await signOut(auth);
        setError(t.agentCredentialsMismatch);
        return;
      }

      const sessionRef = doc(db, 'agentSessions', fbUser.uid);
      try {
        const sessionSnap = await getDoc(sessionRef);
        if (!sessionSnap.exists()) {
          await setDoc(sessionRef, {
            uid: fbUser.uid,
            adminUid: candidate.adminUid,
            employeeId: candidate.id,
            invitedEmail: emailLower,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(sessionRef, {
            updatedAt: serverTimestamp(),
          });
        }
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.WRITE, `agentSessions/${fbUser.uid}`);
      }

      onAuthSuccess({
        id: candidate.id,
        uid: fbUser.uid,
        adminUid: candidate.adminUid,
        role: 'EMPLOYEE',
        loginId: candidate.loginId,
        name: candidate.fullName,
        email: emailLower,
      });
    } catch (err) {
      const code = (err as {code?: string})?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const ledgerHighlights =
    lang === 'en'
      ? [
          {label: 'Open Admin Registration', detail: 'Register with any Gmail + your ID & password', metric: 'Multi-Admin'},
          {label: 'Invite-Only Agents', detail: 'Each Admin invites agents & manages credentials', metric: 'Strict RBAC'},
          {label: 'Flexible EMI + Reports', detail: 'Custom EMI, separate daily & combined yearly', metric: 'PDF · XLSX'},
        ]
      : [
          {label: 'ओपन एडमिन रजिस्ट्रेशन', detail: 'कोई भी यूज़र अपने Gmail से ID व पासवर्ड बनाए', metric: 'मल्टी-एडमिन'},
          {label: 'केवल आमंत्रित एजेंट', detail: 'हर एडमिन अपने एजेंट को आमंत्रित कर ID/पासवर्ड दे', metric: 'सुरक्षित'},
          {label: 'कस्टम ईएमआई व रिपोर्ट', detail: 'अलग दैनिक व संयुक्त मासिक/वार्षिक रिपोर्ट', metric: 'PDF · XLSX'},
        ];

  return (
    <div className="min-h-screen bg-slate-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Brand & Ledger Panel (Deep Forest Emerald) */}
      <aside
        className="lg:col-span-6 bg-emerald-950 text-white relative overflow-hidden flex flex-col justify-between p-6 sm:p-10 lg:p-12"
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 18%, rgba(16, 185, 129, 0.22), transparent 48%), radial-gradient(circle at 85% 88%, rgba(217, 119, 6, 0.16), transparent 44%), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 36px 36px, 36px 36px',
        }}
      >
        <div className="relative z-10 flex items-center justify-between gap-4">
          <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
            {t.appName}
          </span>

          <div className="flex lg:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenAndroidGuide}
              aria-label={t.androidAppButton}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-800 bg-emerald-900/70 px-3 min-h-[40px] text-xs font-semibold text-emerald-100 hover:bg-emerald-900 transition-colors whitespace-nowrap"
            >
              <Smartphone className="w-4 h-4 text-amber-400" />
              APK
            </button>
            <button
              type="button"
              onClick={onToggleLanguage}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-800 bg-emerald-900/70 px-3 min-h-[40px] text-xs font-semibold text-white hover:bg-emerald-900 transition-colors whitespace-nowrap"
            >
              <Globe className="w-4 h-4 text-emerald-300" />
              {lang === 'en' ? 'हिन्दी' : 'English'}
            </button>
          </div>
        </div>

        <div className="relative z-10 my-8 lg:my-0 space-y-8 max-w-xl">
          <div className="space-y-4">
            <p className="text-xs font-semibold tracking-wide text-amber-300">{t.tagline}</p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold text-white leading-[1.14] text-balance">
              {lang === 'en'
                ? 'Online daily EMI ledger backed by your Gmail Cloud.'
                : 'आपके Gmail क्लाउड से जुड़ा ऑनलाइन दैनिक ईएमआई खाता।'}
            </h1>
            <p className="text-sm sm:text-base text-emerald-100/80 leading-relaxed">
              {lang === 'en'
                ? 'Register with any Gmail account to create your private Admin ID & password, invite your own field agents, and track every collection live online.'
                : 'कोई भी नया यूज़र अपने Gmail से रजिस्ट्रेशन करके एडमिन ID व पासवर्ड बना सकता है, अपने एजेंट आमंत्रित कर सकता है और पूरा हिसाब ऑनलाइन रख सकता है।'}
            </p>
          </div>

          <div className="hidden sm:block border-t border-emerald-800/80 divide-y divide-emerald-800/70">
            {ledgerHighlights.map((row) => (
              <div key={row.label} className="py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{row.label}</p>
                  <p className="text-xs text-emerald-200/75 truncate">{row.detail}</p>
                </div>
                <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                  {row.metric}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 hidden lg:flex items-center gap-2.5 text-xs text-emerald-200/70">
          <span>Cloud Firestore</span>
          <span aria-hidden="true">·</span>
          <span>Open Gmail Registration</span>
          <span aria-hidden="true">·</span>
          <span>1 EMI / Day Lock</span>
        </div>
      </aside>

      {/* Right Workspace Login Canvas */}
      <main className="lg:col-span-6 flex flex-col justify-between p-5 sm:p-8 lg:p-12">
        <div className="hidden lg:flex items-center justify-end gap-2.5">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenAndroidGuide}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 min-h-[42px] text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-4 h-4 text-emerald-800" />
            {t.androidAppButton}
          </button>
          <button
            type="button"
            onClick={onToggleLanguage}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 min-h-[42px] text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4 text-emerald-800" />
            {lang === 'en' ? 'हिन्दी' : 'English'}
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-4 lg:my-auto">
          <div className="rounded-3xl bg-white border border-slate-200/90 shadow-xl shadow-slate-900/5 overflow-hidden">
            {/* Accent Top Strip */}
            <div className="px-6 sm:px-8 py-5 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800 text-white flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-emerald-200">
                  {roleTab === 'ADMIN'
                    ? adminMode === 'REGISTER'
                      ? t.adminSetupTitle
                      : t.adminLogin
                    : t.employeeLogin}
                </p>
                <h2 className="font-display text-lg font-bold text-white">
                  {roleTab === 'ADMIN' && adminMode === 'REGISTER'
                    ? lang === 'en'
                      ? 'Create Admin Workspace'
                      : 'नया एडमिन खाता बनाएं'
                    : lang === 'en'
                    ? 'Sign in to FAST PURSE'
                    : 'FAST PURSE में लॉगिन करें'}
                </h2>
              </div>
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                {roleTab === 'ADMIN' ? (
                  adminMode === 'REGISTER' ? (
                    <UserPlus className="w-5 h-5 text-amber-300" />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-amber-300" />
                  )
                ) : (
                  <UserCheck className="w-5 h-5 text-emerald-200" />
                )}
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-5">
              {/* Role Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('EMPLOYEE');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                    roleTab === 'EMPLOYEE'
                      ? 'bg-emerald-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  {t.employeeLogin}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('ADMIN');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                    roleTab === 'ADMIN'
                      ? 'bg-emerald-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  {t.adminLogin}
                </button>
              </div>

              {roleTab === 'ADMIN' && (
                <div className="grid grid-cols-2 gap-2 border-b border-slate-100 pb-3">
                  <button
                    type="button"
                    onClick={() => {
                      setAdminMode('LOGIN');
                      setError(null);
                    }}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      adminMode === 'LOGIN'
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.adminSignInTab}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminMode('REGISTER');
                      setError(null);
                    }}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      adminMode === 'REGISTER'
                        ? 'bg-amber-50 text-amber-950 border border-amber-200'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.adminRegisterTab}
                  </button>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {roleTab === 'ADMIN' ? (
                <form onSubmit={handleAdminSubmit} className="space-y-4">
                  <div className="rounded-xl bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed">
                    {adminMode === 'REGISTER' ? t.adminSetupDesc : t.adminGmailNote}
                  </div>

                  {adminMode === 'REGISTER' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.adminName}</label>
                      <input
                        type="text"
                        required
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="Rajesh Sharma"
                        className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.loginId}</label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={loginId}
                        onChange={(e) => setLoginId(e.target.value)}
                        placeholder="admin101"
                        className="w-full min-h-[50px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3.5 text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.password}</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={adminMode === 'REGISTER' ? 6 : undefined}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[50px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-11 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[52px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    <MailCheck className="w-4 h-4 text-amber-300" />
                    <span>
                      {loading ? '...' : adminMode === 'REGISTER' ? t.registerWithGmail : t.signInWithGmail}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleEmployeeLogin} className="space-y-4">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed">
                    {t.agentLoginNote}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.agentLoginId}</label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={loginId}
                        onChange={(e) => setLoginId(e.target.value)}
                        placeholder="emp101"
                        className="w-full min-h-[50px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3.5 text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.password}</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[50px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-11 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">{t.onlyAdminCanEditCreds}</p>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[52px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    <MailCheck className="w-4 h-4 text-emerald-200" />
                    <span>{loading ? '...' : t.verifyGmailAndSignIn}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          </div>

          <div className="mt-4 flex lg:hidden justify-center">
            <PWAInstallButton />
          </div>
        </div>

        <footer className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-4">
          <span>FAST PURSE · {t.tagline}</span>
          <span>{t.onlineCloudBadge}</span>
        </footer>
      </main>
    </div>
  );
};
