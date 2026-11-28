import {jsPDF} from 'jspdf';
import * as XLSX from 'xlsx';
import {Customer, EmiCollection, Employee} from '../types';

export interface EmployeeReportRow {
  employee: Employee;
  collectionsCount: number;
  todayTotal: number;
  monthTotal: number;
  totalAll: number;
  customerCount: number;
  outstanding: number;
}

export function formatINR(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value);
}

function downloadBlobFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}...`;
}

function createA4Canvas(): {canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D} {
  const canvas = document.createElement('canvas');
  canvas.width = 1240; // A4 @ 150 DPI
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return {canvas, ctx};
}

export function exportReportToPdf(
  title: string,
  collections: EmiCollection[],
  customers: Customer[],
  employeeStats?: EmployeeReportRow[],
  mode: 'daily' | 'monthly' | 'yearly' | 'employee' = 'daily'
) {
  const totalCollected =
    mode === 'employee' && employeeStats
      ? employeeStats.reduce((acc, s) => acc + s.totalAll, 0)
      : collections.reduce((acc, c) => acc + c.amountCollected, 0);
  const totalOutstanding = customers.reduce((acc, c) => acc + c.remainingBalance, 0);

  const doc = new jsPDF({orientation: 'portrait', unit: 'pt', format: 'a4'});
  const pages: HTMLCanvasElement[] = [];

  const startNewPage = (pageNum: number) => {
    const {canvas, ctx} = createA4Canvas();
    pages.push(canvas);

    // Header band
    ctx.fillStyle = '#065F46';
    ctx.fillRect(60, 54, 1120, 92);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText('FAST PURSE', 90, 102);
    ctx.font = '20px "DM Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillStyle = '#D1FAE5';
    ctx.fillText(title, 90, 132);

    ctx.textAlign = 'right';
    ctx.font = '18px "JetBrains Mono", monospace';
    ctx.fillStyle = '#ECFDF5';
    ctx.fillText(`Page ${pageNum}`, 1150, 96);
    ctx.fillText(new Date().toLocaleDateString('en-IN'), 1150, 126);
    ctx.textAlign = 'left';

    // Summary KPI strip
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.fillRect(60, 168, 1120, 88);
    ctx.strokeRect(60, 168, 1120, 88);

    ctx.fillStyle = '#475569';
    ctx.font = '18px "DM Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText('Total Collected', 90, 202);
    ctx.fillText('Total Loan Outstanding', 470, 202);
    ctx.fillText('Records', 900, 202);

    ctx.fillStyle = '#065F46';
    ctx.font = 'bold 26px "JetBrains Mono", monospace';
    ctx.fillText(formatINR(totalCollected), 90, 238);
    ctx.fillStyle = '#0F172A';
    ctx.fillText(formatINR(totalOutstanding), 470, 238);
    const countVal = mode === 'employee' && employeeStats ? employeeStats.length : collections.length;
    ctx.fillText(String(countVal), 900, 238);

    return {canvas, ctx, y: 292};
  };

  let {ctx, y} = startNewPage(1);

  if (mode === 'employee' && employeeStats) {
    const drawEmpHeader = (topY: number) => {
      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(60, topY, 1120, 44);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 17px "DM Sans", "Noto Sans Devanagari", sans-serif';
      ctx.fillText('Employee', 76, topY + 28);
      ctx.fillText('Login ID', 330, topY + 28);
      ctx.textAlign = 'right';
      ctx.fillText('Cust.', 545, topY + 28);
      ctx.fillText('Count', 640, topY + 28);
      ctx.fillText('Today', 805, topY + 28);
      ctx.fillText('Monthly', 980, topY + 28);
      ctx.fillText('Total', 1164, topY + 28);
      ctx.textAlign = 'left';
    };

    drawEmpHeader(y);
    y += 46;

    if (employeeStats.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = '20px "DM Sans", "Noto Sans Devanagari", sans-serif';
      ctx.fillText('No employee collection records available.', 76, y + 42);
    } else {
      for (const row of employeeStats) {
        if (y > 1640) {
          ({ctx, y} = startNewPage(pages.length + 1));
          drawEmpHeader(y);
          y += 46;
        }
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(60, y + 46);
        ctx.lineTo(1180, y + 46);
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.font = '18px "DM Sans", "Noto Sans Devanagari", sans-serif';
        ctx.fillText(fitText(ctx, row.employee.fullName, 240), 76, y + 30);
        ctx.font = '17px "JetBrains Mono", monospace';
        ctx.fillStyle = '#475569';
        ctx.fillText(fitText(ctx, row.employee.loginId, 140), 330, y + 30);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#0F172A';
        ctx.fillText(String(row.customerCount), 545, y + 30);
        ctx.fillText(String(row.collectionsCount), 640, y + 30);
        ctx.fillStyle = '#065F46';
        ctx.fillText(formatINR(row.todayTotal), 805, y + 30);
        ctx.fillStyle = '#0F172A';
        ctx.fillText(formatINR(row.monthTotal), 980, y + 30);
        ctx.fillText(formatINR(row.totalAll), 1164, y + 30);
        ctx.textAlign = 'left';
        y += 48;
      }
    }
  } else {
    const drawColHeader = (topY: number) => {
      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(60, topY, 1120, 44);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 17px "DM Sans", "Noto Sans Devanagari", sans-serif';
      ctx.fillText('Date', 74, topY + 28);
      ctx.fillText('Receipt No.', 205, topY + 28);
      ctx.fillText('Customer', 415, topY + 28);
      ctx.fillText('Agent', 670, topY + 28);
      ctx.textAlign = 'right';
      ctx.fillText('Paid', 990, topY + 28);
      ctx.fillText('Balance', 1166, topY + 28);
      ctx.textAlign = 'left';
    };

    drawColHeader(y);
    y += 46;

    if (collections.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = '20px "DM Sans", "Noto Sans Devanagari", sans-serif';
      ctx.fillText('No collection entries found for this period.', 74, y + 42);
    } else {
      for (const row of collections) {
        if (y > 1640) {
          ({ctx, y} = startNewPage(pages.length + 1));
          drawColHeader(y);
          y += 46;
        }
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(60, y + 46);
        ctx.lineTo(1180, y + 46);
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = '16px "JetBrains Mono", monospace';
        ctx.fillText(row.collectionDate, 74, y + 30);
        ctx.fillText(fitText(ctx, row.receiptNumber, 195), 205, y + 30);

        ctx.fillStyle = '#0F172A';
        ctx.font = '18px "DM Sans", "Noto Sans Devanagari", sans-serif';
        ctx.fillText(fitText(ctx, row.customerName, 240), 415, y + 30);
        ctx.fillStyle = '#475569';
        ctx.fillText(fitText(ctx, row.collectedByEmployeeName, 175), 670, y + 30);

        ctx.textAlign = 'right';
        ctx.font = 'bold 17px "JetBrains Mono", monospace';
        ctx.fillStyle = '#065F46';
        ctx.fillText(formatINR(row.amountCollected), 990, y + 30);
        ctx.font = '17px "JetBrains Mono", monospace';
        ctx.fillStyle = '#0F172A';
        ctx.fillText(formatINR(row.remainingBalanceAfter), 1166, y + 30);
        ctx.textAlign = 'left';
        y += 48;
      }
    }
  }

  pages.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage();
    const imgData = canvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', 0, 0, 595.28, 841.89);
  });

  const pdfBlob = doc.output('blob');
  downloadBlobFile(pdfBlob, `FastPurse_${title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`);
}

export function exportReportToExcel(
  title: string,
  collections: EmiCollection[],
  customers: Customer[],
  employeeStats: EmployeeReportRow[] = []
) {
  const totalCollected = collections.reduce((acc, c) => acc + c.amountCollected, 0);
  const totalLoan = customers.reduce((acc, c) => acc + c.loanAmount, 0);
  const totalOutstanding = customers.reduce((acc, c) => acc + c.remainingBalance, 0);

  const collectionRows: Array<Record<string, string | number>> = collections.map((c) => ({
    'Receipt Number': c.receiptNumber,
    Date: c.collectionDate,
    Time: c.collectionTime,
    'Customer Name': c.customerName,
    Mobile: c.customerMobile,
    'Collected By': c.collectedByEmployeeName,
    'Amount Collected (INR)': Number(c.amountCollected.toFixed(2)),
    'Previous Balance (INR)': Number(c.previousBalance.toFixed(2)),
    'Closing Balance (INR)': Number(c.remainingBalanceAfter.toFixed(2)),
  }));

  collectionRows.push({
    'Receipt Number': 'TOTAL',
    Date: '',
    Time: '',
    'Customer Name': `${collections.length} entries`,
    Mobile: '',
    'Collected By': '',
    'Amount Collected (INR)': Number(totalCollected.toFixed(2)),
    'Previous Balance (INR)': '',
    'Closing Balance (INR)': Number(totalOutstanding.toFixed(2)),
  });

  const employeeRows: Array<Record<string, string | number>> = employeeStats.map((s) => ({
    'Employee Name': s.employee.fullName,
    'Login ID': s.employee.loginId,
    Mobile: s.employee.mobileNumber,
    Status: s.employee.isActive ? 'Active' : 'Inactive',
    'Assigned Customers': s.customerCount,
    'Collections Count': s.collectionsCount,
    "Today's Collection (INR)": Number(s.todayTotal.toFixed(2)),
    'Monthly Collection (INR)': Number(s.monthTotal.toFixed(2)),
    'Total Collected (INR)': Number(s.totalAll.toFixed(2)),
    'Outstanding Portfolio (INR)': Number(s.outstanding.toFixed(2)),
  }));

  if (employeeRows.length > 0) {
    employeeRows.push({
      'Employee Name': 'TOTAL',
      'Login ID': '',
      Mobile: '',
      Status: '',
      'Assigned Customers': employeeStats.reduce((a, s) => a + s.customerCount, 0),
      'Collections Count': employeeStats.reduce((a, s) => a + s.collectionsCount, 0),
      "Today's Collection (INR)": Number(employeeStats.reduce((a, s) => a + s.todayTotal, 0).toFixed(2)),
      'Monthly Collection (INR)': Number(employeeStats.reduce((a, s) => a + s.monthTotal, 0).toFixed(2)),
      'Total Collected (INR)': Number(employeeStats.reduce((a, s) => a + s.totalAll, 0).toFixed(2)),
      'Outstanding Portfolio (INR)': Number(employeeStats.reduce((a, s) => a + s.outstanding, 0).toFixed(2)),
    });
  }

  const customerRows: Array<Record<string, string | number>> = customers.map((cust) => ({
    'Customer Name': cust.fullName,
    Mobile: cust.mobileNumber,
    Address: cust.address,
    'Loan Amount (INR)': Number(cust.loanAmount.toFixed(2)),
    'Daily EMI (INR)': Number(cust.dailyEmiAmount.toFixed(2)),
    'Start Date': cust.loanStartDate,
    'Remaining Balance (INR)': Number(cust.remainingBalance.toFixed(2)),
    'Assigned Employee': cust.assignedEmployeeName,
    Status: cust.isClosed ? 'Closed' : 'Active',
  }));

  customerRows.push({
    'Customer Name': 'TOTAL',
    Mobile: '',
    Address: `${customers.length} customers`,
    'Loan Amount (INR)': Number(totalLoan.toFixed(2)),
    'Daily EMI (INR)': '',
    'Start Date': '',
    'Remaining Balance (INR)': Number(totalOutstanding.toFixed(2)),
    'Assigned Employee': '',
    Status: '',
  });

  const wb = XLSX.utils.book_new();

  const wsCollections = XLSX.utils.json_to_sheet(collectionRows);
  wsCollections['!cols'] = [
    {wch: 22},
    {wch: 13},
    {wch: 11},
    {wch: 24},
    {wch: 14},
    {wch: 22},
    {wch: 20},
    {wch: 20},
    {wch: 20},
  ];
  XLSX.utils.book_append_sheet(wb, wsCollections, 'Collections');

  if (employeeRows.length > 0) {
    const wsEmp = XLSX.utils.json_to_sheet(employeeRows);
    wsEmp['!cols'] = [
      {wch: 22},
      {wch: 14},
      {wch: 14},
      {wch: 10},
      {wch: 18},
      {wch: 16},
      {wch: 20},
      {wch: 22},
      {wch: 20},
      {wch: 24},
    ];
    XLSX.utils.book_append_sheet(wb, wsEmp, 'Employee Summary');
  }

  const wsCustomers = XLSX.utils.json_to_sheet(customerRows);
  wsCustomers['!cols'] = [
    {wch: 24},
    {wch: 14},
    {wch: 28},
    {wch: 18},
    {wch: 15},
    {wch: 13},
    {wch: 22},
    {wch: 22},
    {wch: 10},
  ];
  XLSX.utils.book_append_sheet(wb, wsCustomers, 'Customers Ledger');

  const arrayBuffer = XLSX.write(wb, {bookType: 'xlsx', type: 'array'}) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlobFile(blob, `FastPurse_${title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.xlsx`);
}

export function exportReceiptPdf(receipt: EmiCollection) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#065F46';
  ctx.fillRect(0, 0, canvas.width, 130);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('FAST PURSE', 44, 62);
  ctx.fillStyle = '#D1FAE5';
  ctx.font = '20px "DM Sans", sans-serif';
  ctx.fillText('Daily EMI Payment Receipt', 44, 98);

  const rows: Array<[string, string]> = [
    ['Receipt No.', receipt.receiptNumber],
    ['Date & Time', `${receipt.collectionDate} ${receipt.collectionTime}`],
    ['Customer', receipt.customerName],
    ['Mobile', receipt.customerMobile],
    ['Collected By', receipt.collectedByEmployeeName],
    ['Previous Balance', formatINR(receipt.previousBalance)],
    ['EMI Paid', formatINR(receipt.amountCollected)],
    ['Closing Balance', formatINR(receipt.remainingBalanceAfter)],
  ];

  let y = 195;
  for (const [label, val] of rows) {
    ctx.fillStyle = '#64748B';
    ctx.font = '20px "DM Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(label, 44, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = label === 'EMI Paid' ? '#065F46' : '#0F172A';
    ctx.font = label === 'EMI Paid' || label === 'Closing Balance'
      ? 'bold 22px "JetBrains Mono", "Noto Sans Devanagari", sans-serif'
      : '20px "DM Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(fitText(ctx, val, 390), 676, y);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(44, y + 24);
    ctx.lineTo(676, y + 24);
    ctx.stroke();
    y += 74;
  }

  ctx.fillStyle = '#64748B';
  ctx.font = '18px "DM Sans", sans-serif';
  ctx.fillText('Thank you for your timely payment.', 44, y + 40);

  const doc = new jsPDF({orientation: 'portrait', unit: 'pt', format: [360, 480]});
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 360, 480);
  downloadBlobFile(doc.output('blob'), `${receipt.receiptNumber}.pdf`);
}
