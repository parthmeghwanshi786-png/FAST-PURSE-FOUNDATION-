import React, {useState} from 'react';
import {AlertCircle, Globe, ShieldCheck, Smartphone, UserCheck} from 'lucide-react';
import {AuthUser, Language, UserRole} from '../types';
import {getTranslations} from '../i18n';
import {PWAInstallButton} from './PWAInstallButton';

interface AuthScreenProps {
  adminConfigured: boolean;
  envManaged: boolean;
  lang: Language;
  onToggleLanguage: () => void;
  onOpenAndroidGuide: () => void;
  onAdminStateChanged: (status: {adminConfigured: boolean; envManaged: boolean}) => void;
  onAuthSuccess: (token: string, user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  adminConfigured,
  envManaged,
  lang,
  onToggleLanguage,
  onOpenAndroidGuide,
  onAdminStateChanged,
  onAuthSuccess,
}) => {
  const t = getTranslations(lang);
  const [roleTab, setRoleTab] = useState<UserRole>(envManaged ? 'ADMIN' : 'EMPLOYEE');
  const [loginId, setLoginId] = useState(envManaged ? 'admin' : '');
  const [adminName, setAdminName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/setup-admin', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({loginId, name: adminName, password}),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === 'ADMIN_MANAGED_BY_ENV' || data.error === 'ADMIN_ALREADY_CONFIGURED') {
          const isEnv = data.error === 'ADMIN_MANAGED_BY_ENV';
          onAdminStateChanged({adminConfigured: true, envManaged: isEnv});
          setRoleTab('ADMIN');
          if (isEnv) setLoginId('admin');
          setError(
            isEnv
              ? lang === 'en'
                ? 'Admin passcode is configured in Secrets. Please sign in with Login ID "admin" and your configured ADMIN_PASSCODE.'
                : 'एडमिन पासकोड Secrets में सेट है। कृपया लॉगिन आईडी "admin" और अपने पासकोड से लॉगिन करें।'
              : lang === 'en'
              ? 'Master Admin account already exists. Please sign in on the Admin Login tab.'
              : 'मास्टर एडमिन खाता पहले से मौजूद है। कृपया एडमिन लॉगिन टैब से साइन इन करें।'
          );
          return;
        }
        throw new Error(data.error || 'Setup failed');
      }
      onAuthSuccess(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin setup failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({role: roleTab, loginId, password}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid credentials');
      onAuthSuccess(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 sm:p-8">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <span className="font-display text-xl font-extrabold tracking-tight text-emerald-900 whitespace-nowrap shrink-0">
          {t.appName}
        </span>

        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenAndroidGuide}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Smartphone className="w-4 h-4 text-emerald-800" />
            {t.androidAppButton}
          </button>
          <button
            type="button"
            onClick={onToggleLanguage}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Globe className="w-4 h-4 text-emerald-800" />
            {lang === 'en' ? 'हिन्दी' : 'English'}
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <section className="lg:col-span-6 space-y-5">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 leading-tight text-balance">
            {lang === 'en'
              ? 'Fast, offline-ready daily EMI collection for finance teams.'
              : 'फाइनेंस टीमों के लिए तेज़, ऑफ़लाइन-सक्षम दैनिक ईएमआई वसूली प्रणाली।'}
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            {lang === 'en'
              ? 'Manage field agents, track customer loan balances, block duplicate same-day installments, issue instant receipts, and export PDF or Excel reports even in low-connectivity routes.'
              : 'फ़ील्ड एजेंट प्रबंधित करें, ग्राहक ऋण शेष ट्रैक करें, डुप्लिकेट दैनिक एंट्री रोकें, तुरंत रसीद जारी करें और बिना इंटरनेट के भी वसूली जारी रखें।'}
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 max-w-md">
            <div className="rounded-xl bg-white border border-slate-200 p-4">
              <p className="text-xs text-slate-500">{lang === 'en' ? 'Offline Storage' : 'ऑफ़लाइन डेटाबेस'}</p>
              <p className="mt-1 font-display text-base font-bold text-slate-900">
                {lang === 'en' ? 'IndexedDB + Room' : 'सुरक्षित लोकल स्टोरेज'}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-4">
              <p className="text-xs text-slate-500">{lang === 'en' ? 'Duplicate Guard' : 'डुप्लिकेट सुरक्षा'}</p>
              <p className="mt-1 font-display text-base font-bold text-slate-900">
                {lang === 'en' ? '1 EMI / Day Lock' : '1 ईएमआई / दिन लॉक'}
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6">
          <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 max-w-md mx-auto lg:ml-auto">
            {!adminConfigured ? (
              <form onSubmit={handleSetupAdmin} className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">{t.adminSetupTitle}</h2>
                  <p className="mt-1 text-sm text-slate-600">{t.adminSetupDesc}</p>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.adminName}</label>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Rajesh Sharma"
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.loginId}</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder="admin"
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.password}</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[50px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 transition-colors disabled:opacity-60"
                >
                  {loading ? '...' : t.createAdmin}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setRoleTab('EMPLOYEE');
                      setError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      roleTab === 'EMPLOYEE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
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
                    className={`flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      roleTab === 'ADMIN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {t.adminLogin}
                  </button>
                </div>

                {envManaged && roleTab === 'ADMIN' && (
                  <p className="text-xs text-slate-600">{t.envManagedNote}</p>
                )}

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.loginId}</label>
                  <input
                    type="text"
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder={roleTab === 'ADMIN' ? 'admin' : 'emp101'}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.password}</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[52px] rounded-xl bg-emerald-800 text-white text-sm font-bold hover:bg-emerald-900 transition-colors disabled:opacity-60"
                >
                  {loading ? '...' : t.signIn}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>FAST PURSE · {t.tagline}</span>
        <span>{lang === 'en' ? 'Kotlin Jetpack Compose + Offline PWA' : 'Kotlin Jetpack Compose + ऑफ़लाइन PWA'}</span>
      </footer>
    </div>
  );
};
