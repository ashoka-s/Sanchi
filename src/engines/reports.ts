import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type { Contact, Expense, IncomeSource, Loan, Repayment } from '../types/finance';
import { formatINR, formatShortDate, paiseToRupees, todayISO } from './money';
import { computeDebtOverview, getActiveRepaidByLoan } from './debt';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(escapeCsvCell).join(','));
  }
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export async function exportExcel(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
): Promise<void> {
  const schemaData: Row[] = [
    headers.map((h) => ({ value: h, fontWeight: 'bold' as const })),
    ...rows.map((r) =>
      r.map((cell) => {
        if (typeof cell === 'number') return { type: Number, value: cell };
        return { type: String, value: String(cell ?? '') };
      })
    ),
  ];
  await writeXlsxFile(schemaData).toFile(filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

function makePdfBase(title: string, subtitle: string): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFillColor(16, 24, 32);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 72, 'F');
  doc.setTextColor(147, 197, 253);
  doc.setFontSize(18);
  doc.text('SANCHI', 40, 32);
  doc.setTextColor(240, 245, 250);
  doc.setFontSize(13);
  doc.text(title, 40, 52);
  doc.setTextColor(150, 165, 180);
  doc.setFontSize(9);
  doc.text(subtitle, 40, 90);
  return doc;
}

export function exportLoansPdf(loans: Loan[], repayments: Repayment[], contacts: Contact[]): void {
  const repaidMap = getActiveRepaidByLoan(repayments);
  const contactMap = new Map(contacts.map((c) => [c.id, c]));
  const doc = makePdfBase(
    'Outstanding Debt & Loans Statement',
    `Generated locally on ${formatShortDate(todayISO())} • All figures in INR`
  );

  const rows = loans
    .filter((l) => !l.deletedAt)
    .map((l) => {
      const paid = repaidMap.get(l.id) ?? 0;
      const total = Math.max(l.totalScheduledPaise || 0, l.principalPaise);
      const rem = Math.max(0, total - paid);
      const party = l.kind === 'bank' ? l.lender || 'Bank' : contactMap.get(l.contactId ?? '')?.name || 'Personal';
      return [
        l.title,
        l.kind === 'bank' ? 'Bank' : l.kind === 'personal_taken' ? 'Taken' : 'Given',
        party,
        l.annualRatePct !== null ? `${l.annualRatePct}%` : '—',
        formatINR(total, { decimals: false }),
        formatINR(paid, { decimals: false }),
        formatINR(rem, { decimals: false }),
        l.status,
      ];
    });

  autoTable(doc, {
    startY: 108,
    head: [['Loan', 'Type', 'Lender / Contact', 'APR', 'Scheduled', 'Paid', 'Remaining', 'Status']],
    body: rows,
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [25, 42, 58] },
  });

  doc.setFontSize(8);
  doc.setTextColor(120, 130, 140);
  doc.text(
    'Generated 100% locally in Sanchi. Figures are based on user-entered records.',
    40,
    doc.internal.pageSize.getHeight() - 28
  );
  doc.save(`sanchi-loans-statement-${todayISO()}.pdf`);
}

export function exportContactStatementPdf(
  contact: Contact,
  loans: Loan[],
  repayments: Repayment[]
): void {
  const doc = makePdfBase(
    `Personal Statement — ${contact.name}`,
    `Generated ${formatShortDate(todayISO())}${contact.phone ? ` • ${contact.phone}` : ''}`
  );
  const cLoans = loans.filter((l) => !l.deletedAt && l.contactId === contact.id);
  const repaidMap = getActiveRepaidByLoan(repayments);

  const summaryRows = cLoans.map((l) => {
    const paid = repaidMap.get(l.id) ?? 0;
    const total = Math.max(l.totalScheduledPaise || 0, l.principalPaise);
    return [
      l.title,
      l.kind === 'personal_given' ? 'Lent (Receivable)' : l.kind === 'personal_taken' ? 'Borrowed (Payable)' : 'Pass-Through Bank',
      formatShortDate(l.startDate),
      formatINR(total, { decimals: false }),
      formatINR(paid, { decimals: false }),
      formatINR(Math.max(0, total - paid), { decimals: false }),
      l.status,
    ];
  });

  autoTable(doc, {
    startY: 108,
    head: [['Title', 'Direction', 'Date', 'Total', 'Settled', 'Remaining', 'Status']],
    body: summaryRows,
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [25, 42, 58] },
  });

  const loanIds = new Set(cLoans.map((l) => l.id));
  const loanMap = new Map(cLoans.map((l) => [l.id, l.title]));
  const historyRows = repayments
    .filter((r) => !r.deletedAt && loanIds.has(r.loanId))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => [
      formatShortDate(r.date),
      loanMap.get(r.loanId) || 'Loan',
      r.method,
      r.utrRef || '—',
      formatINR(r.amountPaise, { decimals: false }),
      r.note || (r.isReversal ? 'Reversal' : ''),
    ]);

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180;
  doc.setFontSize(11);
  doc.setTextColor(30, 40, 50);
  doc.text('Repayment & Settlement History', 40, finalY + 26);

  autoTable(doc, {
    startY: finalY + 36,
    head: [['Date', 'Loan', 'Method', 'UTR / Ref', 'Amount', 'Note']],
    body: historyRows.length > 0 ? historyRows : [['—', 'No repayments recorded yet', '', '', '', '']],
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [40, 62, 82] },
  });

  doc.save(`sanchi-${contact.name.toLowerCase().replace(/\s+/g, '-')}-statement-${todayISO()}.pdf`);
}

export function exportFinancialSummaryPdf(
  loans: Loan[],
  repayments: Repayment[],
  expenses: Expense[],
  incomeSources: IncomeSource[],
  rangeStart: string,
  rangeEnd: string
): void {
  const overview = computeDebtOverview(loans, repayments, expenses, incomeSources);
  const filteredExpenses = expenses.filter((e) => !e.deletedAt && e.date >= rangeStart && e.date <= rangeEnd);
  const expTotal = filteredExpenses.reduce((s, e) => s + e.amountPaise, 0);

  const doc = makePdfBase(
    'Financial Summary Report',
    `Period: ${formatShortDate(rangeStart)} to ${formatShortDate(rangeEnd)}`
  );

  autoTable(doc, {
    startY: 108,
    head: [['Metric', 'Value']],
    body: [
      ['Monthly Income', formatINR(overview.monthlyIncomePaise, { decimals: false })],
      ['Total Payable Debt (incl. interest)', formatINR(overview.totalPayableWithInterestPaise, { decimals: false })],
      ['Total Receivables', formatINR(overview.totalReceivableWithInterestPaise, { decimals: false })],
      ['Legal FOIR (incl. Rent & Pass-Through)', `${overview.legalFoirPct}%`],
      ['Effective FOIR (excl. Pass-Through offset)', `${overview.effectiveFoirPct}%`],
      ['Expenses in Selected Range', formatINR(expTotal, { decimals: false })],
    ],
    styles: { fontSize: 9.5, cellPadding: 6 },
    headStyles: { fillColor: [25, 42, 58] },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220;
  doc.setFontSize(11);
  doc.setTextColor(30, 40, 50);
  doc.text('Expenses in Selected Range', 40, finalY + 26);

  autoTable(doc, {
    startY: finalY + 36,
    head: [['Date', 'Title', 'Category', 'Type', 'Method', 'Amount']],
    body:
      filteredExpenses.length > 0
        ? filteredExpenses.map((e) => [
            formatShortDate(e.date),
            e.title,
            e.category,
            e.kind,
            e.method,
            formatINR(e.amountPaise, { decimals: false }),
          ])
        : [['—', 'No expenses in range', '', '', '', '']],
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [40, 62, 82] },
  });

  doc.save(`sanchi-financial-summary-${rangeStart}-to-${rangeEnd}.pdf`);
}

export function buildExpenseExportRows(expenses: Expense[], rangeStart: string, rangeEnd: string) {
  const headers = ['Date', 'Title', 'Category', 'Kind', 'Method', 'Amount (INR)', 'Notes'];
  const rows = expenses
    .filter((e) => !e.deletedAt && e.date >= rangeStart && e.date <= rangeEnd)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, e.title, e.category, e.kind, e.method, paiseToRupees(e.amountPaise), e.notes ?? '']);
  return { headers, rows };
}

export function buildRepaymentExportRows(
  repayments: Repayment[],
  loans: Loan[],
  rangeStart: string,
  rangeEnd: string
) {
  const loanMap = new Map(loans.map((l) => [l.id, l.title]));
  const headers = ['Date', 'Loan', 'Method', 'UTR/Ref', 'Amount (INR)', 'Type', 'Note'];
  const rows = repayments
    .filter((r) => !r.deletedAt && r.date >= rangeStart && r.date <= rangeEnd)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => [
      r.date,
      loanMap.get(r.loanId) || r.loanId,
      r.method,
      r.utrRef ?? '',
      paiseToRupees(r.amountPaise),
      r.isReversal ? 'Reversal' : r.setOffPairId ? 'Mutual Set-Off' : 'Repayment',
      r.note ?? '',
    ]);
  return { headers, rows };
}

export function buildLoansCsvExportRows(
  loans: Loan[],
  repayments: Repayment[],
  contacts: Contact[]
) {
  const repaidMap = getActiveRepaidByLoan(repayments);
  const contactMap = new Map(contacts.map((c) => [c.id, c]));
  const headers = [
    'Person / Lender',
    'Loan Title',
    'Direction',
    'Type',
    'Principal (INR)',
    'Total Payable (INR)',
    'Paid (INR)',
    'Remaining (INR)',
    'Status',
    'Note',
  ];
  const rows = loans
    .filter((l) => !l.deletedAt)
    .map((l) => {
      const paid = repaidMap.get(l.id) ?? 0;
      const total = Math.max(l.totalScheduledPaise || 0, l.principalPaise);
      const remaining = Math.max(0, total - paid);
      const party =
        l.kind === 'bank' ? l.lender || 'Bank' : contactMap.get(l.contactId ?? '')?.name || 'Personal';
      const direction = l.kind === 'personal_given' ? 'lent' : 'borrowed';
      const type = l.frequency === 'lump_sum' ? 'IOU' : 'EMI';
      return [
        party,
        l.title,
        direction,
        type,
        Math.round(paiseToRupees(l.principalPaise)),
        Math.round(paiseToRupees(total)),
        Math.round(paiseToRupees(paid)),
        Math.round(paiseToRupees(remaining)),
        l.status === 'active' ? 'Active' : l.status === 'settled' ? 'Settled' : 'Closed',
        l.notes ?? '',
      ];
    });
  return { headers, rows };
}
