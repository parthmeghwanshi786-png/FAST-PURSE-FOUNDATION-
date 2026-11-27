import React, {useState} from 'react';
import {Download, Smartphone, X} from 'lucide-react';
import {Language} from '../types';

interface AndroidGuideModalProps {
  lang: Language;
  onClose: () => void;
}

export const AndroidGuideModal: React.FC<AndroidGuideModalProps> = ({lang, onClose}) => {
  const isHi = lang === 'hi';
  const [downloading, setDownloading] = useState(false);

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const res = await fetch('/api/download-android-project');
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'FAST_PURSE_Android_Kotlin.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200">
        <div className="sticky top-0 flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-emerald-800" />
            <h3 className="font-display text-lg font-bold text-slate-900">
              {isHi
                ? 'FAST PURSE — Android Kotlin (Jetpack Compose) इंस्टॉल गाइड'
                : 'FAST PURSE — Native Android (Kotlin + Jetpack Compose) Setup'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 text-sm text-slate-700 leading-relaxed">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-emerald-950">
                {isHi
                  ? 'पूर्ण Android Studio Kotlin प्रोजेक्ट डाउनलोड करें'
                  : 'Download Complete Android Studio Project (.zip)'}
              </p>
              <p className="text-xs text-emerald-900 mt-0.5">
                {isHi
                  ? 'Room + SQLCipher, Jetpack Compose Material 3, PDF/Excel रिपोर्ट और हिंदी/अंग्रेज़ी सपोर्ट शामिल है।'
                  : 'Includes Room + SQLCipher DB, Jetpack Compose Material 3, PdfDocument/Excel export & Hindi/English.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={downloading}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl bg-emerald-800 text-white font-semibold hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {downloading ? '...' : isHi ? 'Kotlin प्रोजेक्ट ZIP' : 'Download Kotlin ZIP'}
            </button>
          </div>

          <div className="space-y-4">
            <h4 className="font-display text-base font-bold text-slate-900">
              {isHi
                ? 'भौतिक Android फ़ोन पर APK कैसे इंस्टॉल और टेस्ट करें'
                : 'How to Build, Install & Test on a Physical Android Phone'}
            </h4>

            <ol className="space-y-3 list-decimal list-inside">
              <li>
                <span className="font-semibold text-slate-900">
                  {isHi ? 'Android Studio में प्रोजेक्ट खोलें:' : 'Open in Android Studio:'}
                </span>{' '}
                {isHi
                  ? 'ZIP फ़ाइल एक्सट्रैक्ट करें और Android Studio (Ladybug या नया) में File → Open से android फोल्डर खोलें। Gradle सिंक पूरा होने दें।'
                  : 'Extract the ZIP and open the extracted folder in Android Studio (Ladybug or newer) via File → Open. Let Gradle sync finish.'}
              </li>
              <li>
                <span className="font-semibold text-slate-900">
                  {isHi ? 'फ़ोन पर USB Debugging चालू करें:' : 'Enable USB Debugging on Phone:'}
                </span>{' '}
                {isHi
                  ? 'Android फ़ोन में Settings → About Phone → Build Number पर 7 बार टैप करें। फिर Developer Options → USB Debugging को ऑन करें और USB केबल से PC से जोड़ें।'
                  : 'On your Android phone go to Settings → About Phone → tap Build Number 7 times. Open Developer Options → enable USB Debugging and connect via USB cable.'}
              </li>
              <li>
                <span className="font-semibold text-slate-900">
                  {isHi ? 'सीधे फ़ोन पर Run करें या APK बनाएं:' : 'Run Directly or Build Installable APK:'}
                </span>{' '}
                {isHi
                  ? 'Android Studio के टॉप बार में अपना फ़ोन चुनें और Run (▶) दबाएं। या Build → Build Bundle(s) / APK(s) → Build APK(s) से app-debug.apk बनाकर फ़ोन में ट्रांसफर करें।'
                  : 'Select your phone in Android Studio device dropdown and click Run (▶), or generate an APK via Build → Build Bundle(s) / APK(s) → Build APK(s) and install app-debug.apk on the device.'}
              </li>
              <li>
                <span className="font-semibold text-slate-900">
                  {isHi ? 'ऑफ़लाइन और लाइव टेस्टिंग:' : 'End-to-End Field Test Checklist:'}
                </span>{' '}
                {isHi
                  ? 'पहली बार खोलने पर मास्टर एडमिन खाता बनाएं → कर्मचारी जोड़ें → ग्राहक जोड़ें → Airplane Mode ऑन करके ऑफ़लाइन ईएमआई जमा करें → रसीद व डुप्लिकेट ब्लॉक जांचें → इंटरनेट ऑन करके Cloud Sync और PDF/Excel एक्सपोर्ट टेस्ट करें।'
                  : 'On first launch create the Master Admin → add an Employee → sign in as Employee → add a Customer → turn on Airplane Mode and collect daily EMI offline → verify duplicate block & receipt → reconnect and test Cloud Sync + PDF/Excel export.'}
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
