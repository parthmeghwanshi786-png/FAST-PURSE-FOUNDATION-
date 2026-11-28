import React from 'react';
import {CheckCircle2, Download, MessageSquareShare, Printer, X} from 'lucide-react';
import {EmiCollection, Language} from '../types';
import {getTranslations} from '../i18n';
import {exportReceiptPdf, formatINR} from '../utils/exportReports';

interface ReceiptModalProps {
  receipt: EmiCollection;
  lang: Language;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({receipt, lang, onClose}) => {
  const t = getTranslations(lang);

  const shareText =
    `FAST PURSE - ${t.paymentReceipt}\n` +
    `${t.receiptNumber}: ${receipt.receiptNumber}\n` +
    `${t.customerName}: ${receipt.customerName}\n` +
    `${t.amountPaid}: ${formatINR(receipt.amountCollected)}\n` +
    `${t.closingBalance}: ${formatINR(receipt.remainingBalanceAfter)}\n` +
    `${t.dateTime}: ${receipt.collectionDate} ${receipt.collectionTime}\n` +
    `${t.collectedBy}: ${receipt.collectedByEmployeeName}`;

  const cleanPhone = receipt.customerMobile.replace(/\D/g, '');
  const whatsappHref = `https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(shareText)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-emerald-900 text-white">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-300" />
            <h3 className="font-display text-base font-bold">{t.paymentReceipt}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-emerald-800 transition-colors no-print"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="text-center pb-4 border-b border-dashed border-slate-200">
            <p className="font-display text-sm font-bold text-emerald-900 tracking-wide">FAST PURSE</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {formatINR(receipt.amountCollected)}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-500">
              {receipt.receiptNumber} · {receipt.collectionDate} {receipt.collectionTime}
            </p>
          </div>

          <dl className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">{t.customerName}</dt>
              <dd className="font-semibold text-slate-900 text-right">{receipt.customerName}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">{t.mobileNumber}</dt>
              <dd className="font-mono text-slate-900 tabular-nums">{receipt.customerMobile}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">{t.previousBalance}</dt>
              <dd className="font-mono text-slate-700 tabular-nums">{formatINR(receipt.previousBalance)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">{t.amountPaid}</dt>
              <dd className="font-mono font-bold text-emerald-800 tabular-nums">
                - {formatINR(receipt.amountCollected)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100">
              <dt className="font-semibold text-slate-900">{t.closingBalance}</dt>
              <dd className="font-mono font-bold text-slate-900 tabular-nums">
                {formatINR(receipt.remainingBalanceAfter)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">{t.collectedBy}</dt>
              <dd className="font-medium text-slate-800 text-right">{receipt.collectedByEmployeeName}</dd>
            </div>
          </dl>

          <div className="pt-2 grid grid-cols-2 gap-3 no-print">
            <button
              type="button"
              onClick={() => exportReceiptPdf(receipt)}
              className="flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center justify-center gap-2 min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              {t.printReceipt}
            </button>
          </div>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 min-h-[46px] rounded-xl border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors no-print"
          >
            <MessageSquareShare className="w-4 h-4" />
            {t.sendCustomerReceipt}
          </a>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-slate-100 text-sm font-semibold text-slate-700 hover:bg-slate-200 transition-colors no-print"
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
};
