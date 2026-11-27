import {jsPDF} from 'jspdf';
import * as XLSX from 'xlsx';
import {Customer, EmiCollection} from '../types';

export function formatINR(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value);
}

export function exportReportToPdf(
  title: string,
  collections: EmiCollection[],
  customers: Customer[]
) {
  const doc = new jsPDF({orientation: 'portrait', unit: 'pt', format: 'a4'});
  const totalCollected = collections.reduce((acc, c) => acc + c.amountCollected, 0);
  const totalOutstanding = customers.reduce((acc, c) => acc + c.remainingBalance, 0);

  doc.setFontSize(18);
  doc.setTextColor(6, 95, 70);
  doc.text(`FAST PURSE — ${title}`, 40, 48);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN')}`, 40, 68);

  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Collected: INR ${totalCollected.toFixed(2)}`, 40, 92);
  doc.text(`Total Loan Outstanding: INR ${totalOutstanding.toFixed(2)}`, 300, 92);

  let y = 124;
  doc.setFontSize(9);
  doc.setTextColor(6, 95, 70);
  doc.text('Date', 40, y);
  doc.text('Receipt', 105, y);
  doc.text('Customer', 200, y);
  doc.text('Agent', 325, y);
  doc.text('Paid (INR)', 430, y);
  doc.text('Balance (INR)', 500, y);
  y += 14;
  doc.setDrawColor(226, 232, 240);
  doc.line(40, y - 6, 555, y - 6);

  doc.setTextColor(15, 23, 42);
  for (const row of collections) {
    if (y > 780) {
      doc.addPage();
      y = 48;
    }
    doc.text(row.collectionDate, 40, y);
    doc.text(row.receiptNumber.slice(0, 16), 105, y);
    doc.text(row.customerName.slice(0, 20), 200, y);
    doc.text(row.collectedByEmployeeName.slice(0, 16), 325, y);
    doc.text(row.amountCollected.toFixed(2), 430, y);
    doc.text(row.remainingBalanceAfter.toFixed(2), 500, y);
    y += 18;
  }

  doc.save(`FastPurse_${title.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportReportToExcel(
  title: string,
  collections: EmiCollection[],
  customers: Customer[]
) {
  const collectionRows = collections.map((c) => ({
    'Receipt Number': c.receiptNumber,
    Date: c.collectionDate,
    Time: c.collectionTime,
    Customer: c.customerName,
    Mobile: c.customerMobile,
    'Collected By': c.collectedByEmployeeName,
    'Amount Collected (INR)': c.amountCollected,
    'Previous Balance (INR)': c.previousBalance,
    'Closing Balance (INR)': c.remainingBalanceAfter,
  }));

  const customerRows = customers.map((cust) => ({
    'Customer Name': cust.fullName,
    Mobile: cust.mobileNumber,
    Address: cust.address,
    'Loan Amount (INR)': cust.loanAmount,
    'Daily EMI (INR)': cust.dailyEmiAmount,
    'Start Date': cust.loanStartDate,
    'Remaining Balance (INR)': cust.remainingBalance,
    'Assigned Employee': cust.assignedEmployeeName,
    Status: cust.isClosed ? 'Closed' : 'Active',
  }));

  const wb = XLSX.utils.book_new();
  const wsCollections = XLSX.utils.json_to_sheet(
    collectionRows.length > 0 ? collectionRows : [{Message: 'No collection records for selected period'}]
  );
  const wsCustomers = XLSX.utils.json_to_sheet(
    customerRows.length > 0 ? customerRows : [{Message: 'No customers'}]
  );

  XLSX.utils.book_append_sheet(wb, wsCollections, 'Collections');
  XLSX.utils.book_append_sheet(wb, wsCustomers, 'Customers');
  XLSX.writeFile(wb, `FastPurse_${title.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportReceiptPdf(receipt: EmiCollection) {
  const doc = new jsPDF({orientation: 'portrait', unit: 'pt', format: [360, 480]});
  doc.setFontSize(16);
  doc.setTextColor(6, 95, 70);
  doc.text('FAST PURSE', 28, 42);
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('Daily EMI Payment Receipt', 28, 58);

  doc.setDrawColor(226, 232, 240);
  doc.line(28, 72, 332, 72);

  const lines: Array<[string, string]> = [
    ['Receipt No.', receipt.receiptNumber],
    ['Date & Time', `${receipt.collectionDate} ${receipt.collectionTime}`],
    ['Customer', receipt.customerName],
    ['Mobile', receipt.customerMobile],
    ['Collected By', receipt.collectedByEmployeeName],
    ['Previous Balance', `INR ${receipt.previousBalance.toFixed(2)}`],
    ['EMI Paid', `INR ${receipt.amountCollected.toFixed(2)}`],
    ['Closing Balance', `INR ${receipt.remainingBalanceAfter.toFixed(2)}`],
  ];

  let y = 104;
  doc.setFontSize(10);
  for (const [label, val] of lines) {
    doc.setTextColor(100, 116, 139);
    doc.text(label, 28, y);
    doc.setTextColor(15, 23, 42);
    doc.text(val, 155, y);
    y += 28;
  }

  doc.line(28, y + 8, 332, y + 8);
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Thank you for your timely payment.', 28, y + 32);

  doc.save(`${receipt.receiptNumber}.pdf`);
}
