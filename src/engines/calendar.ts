import type { Contact, Expense, IncomeSource, Loan, Paise, Repayment } from '../types/finance';
import { addMonthsISO, daysBetweenISO, monthKeyFromISO, todayISO } from './money';
import { getActiveRepaidByLoan } from './debt';

export type ScheduleItemKind = 'emi' | 'rent' | 'recurring' | 'personal_payable' | 'incoming_receivable' | 'income';

export interface ScheduleItem {
  id: string;
  sourceId: string;
  kind: ScheduleItemKind;
  title: string;
  subtitle: string;
  date: string; // YYYY-MM-DD
  amountPaise: Paise;
  direction: 'out' | 'in';
  status: 'upcoming' | 'due_today' | 'overdue' | 'completed';
  contactId?: string;
  loanId?: string;
  expenseId?: string;
}

export interface MonthlyScheduleSummary {
  monthKey: string; // YYYY-MM
  outflowPaise: Paise;
  inflowPaise: Paise;
  netSavingsPaise: Paise;
  items: ScheduleItem[];
}

export interface ScheduleHorizon {
  months: MonthlyScheduleSummary[];
  totalOutflowPaise: Paise;
  totalInflowPaise: Paise;
  totalNetSavingsPaise: Paise;
  allItems: ScheduleItem[];
  overdueItems: ScheduleItem[];
  upcomingItems: ScheduleItem[];
  completedItems: ScheduleItem[];
}

export function buildScheduleHorizon(
  loans: Loan[],
  repayments: Repayment[],
  expenses: Expense[],
  incomeSources: IncomeSource[],
  contacts: Contact[],
  horizonMonths = 6,
  startMonthOffset = 0
): ScheduleHorizon {
  const today = todayISO();
  const baseMonthStart = addMonthsISO(`${today.slice(0, 7)}-01`, startMonthOffset);
  const contactMap = new Map(contacts.map((c) => [c.id, c]));
  const repaidMap = getActiveRepaidByLoan(repayments);

  const monthKeys: string[] = [];
  for (let i = 0; i < horizonMonths; i++) {
    monthKeys.push(monthKeyFromISO(addMonthsISO(baseMonthStart, i)));
  }
  const monthKeySet = new Set(monthKeys);
  const items: ScheduleItem[] = [];

  // 1. Project active loans forward across the horizon
  for (const loan of loans) {
    if (loan.deletedAt || loan.status !== 'active') continue;
    const paid = repaidMap.get(loan.id) ?? 0;
    const scheduled = Math.max(loan.totalScheduledPaise || 0, loan.principalPaise);
    const remaining = Math.max(0, scheduled - paid);
    if (remaining <= 0) continue;

    const contact = loan.contactId ? contactMap.get(loan.contactId) : undefined;
    const direction: 'out' | 'in' = loan.kind === 'personal_given' ? 'in' : 'out';
    const itemKind: ScheduleItemKind =
      loan.kind === 'bank'
        ? 'emi'
        : loan.kind === 'personal_given'
          ? 'incoming_receivable'
          : 'personal_payable';

    if (loan.frequency === 'lump_sum') {
      if (loan.nextDueDate && monthKeySet.has(monthKeyFromISO(loan.nextDueDate))) {
        const diff = daysBetweenISO(today, loan.nextDueDate);
        items.push({
          id: `sch_${loan.id}_${loan.nextDueDate}`,
          sourceId: loan.id,
          kind: itemKind,
          title: loan.title,
          subtitle: contact ? contact.name : loan.lender || loan.category,
          date: loan.nextDueDate,
          amountPaise: remaining,
          direction,
          status: diff < 0 ? 'overdue' : diff === 0 ? 'due_today' : 'upcoming',
          contactId: loan.contactId,
          loanId: loan.id,
        });
      }
      continue;
    }

    const installment = Math.max(0, loan.emiAmountPaise);
    if (installment <= 0) continue;

    let cursor = loan.nextDueDate || today;
    let projectedRemaining = remaining;
    for (let step = 0; step < horizonMonths + 2 && projectedRemaining > 0; step++) {
      const mKey = monthKeyFromISO(cursor);
      const amt = Math.min(installment, projectedRemaining);
      if (monthKeySet.has(mKey)) {
        const diff = daysBetweenISO(today, cursor);
        items.push({
          id: `sch_${loan.id}_${cursor}`,
          sourceId: loan.id,
          kind: itemKind,
          title: loan.title,
          subtitle: contact ? contact.name : loan.lender || loan.category,
          date: cursor,
          amountPaise: amt,
          direction,
          status: diff < 0 ? 'overdue' : diff === 0 ? 'due_today' : 'upcoming',
          contactId: loan.contactId,
          loanId: loan.id,
        });
      }
      projectedRemaining -= amt;
      const stepMonths = loan.frequency === 'quarterly' ? 3 : 1;
      cursor = addMonthsISO(cursor, stepMonths);
    }
  }

  // 2. Project recurring expenses
  for (const exp of expenses) {
    if (exp.deletedAt || exp.kind !== 'recurring') continue;
    const isRent = exp.title.toLowerCase().includes('rent');
    let cursor = exp.nextDueDate || exp.date || today;
    for (let step = 0; step < horizonMonths + 2; step++) {
      const mKey = monthKeyFromISO(cursor);
      if (monthKeySet.has(mKey)) {
        const diff = daysBetweenISO(today, cursor);
        items.push({
          id: `sch_${exp.id}_${cursor}`,
          sourceId: exp.id,
          kind: isRent ? 'rent' : 'recurring',
          title: exp.title,
          subtitle: `${exp.category} • ${exp.method}`,
          date: cursor,
          amountPaise: exp.amountPaise,
          direction: 'out',
          status: diff < 0 ? 'overdue' : diff === 0 ? 'due_today' : 'upcoming',
          expenseId: exp.id,
        });
      }
      const stepMonths = exp.frequency === 'quarterly' ? 3 : exp.frequency === 'annual' ? 12 : 1;
      cursor = addMonthsISO(cursor, stepMonths);
    }
  }

  // 3. Project active monthly income
  for (const inc of incomeSources) {
    if (!inc.isActive || inc.frequency !== 'monthly') continue;
    const day = String(Math.min(28, inc.payDayOfMonth ?? 1)).padStart(2, '0');
    for (const mKey of monthKeys) {
      const dt = `${mKey}-${day}`;
      const diff = daysBetweenISO(today, dt);
      items.push({
        id: `sch_${inc.id}_${dt}`,
        sourceId: inc.id,
        kind: 'income',
        title: inc.title,
        subtitle: 'Recurring income',
        date: dt,
        amountPaise: inc.amountPaise,
        direction: 'in',
        status: diff < 0 ? 'completed' : diff === 0 ? 'due_today' : 'upcoming',
      });
    }
  }

  // 4. Add completed repayments recorded within the horizon
  const loanMap = new Map(loans.map((l) => [l.id, l]));
  for (const rep of repayments) {
    if (rep.deletedAt || rep.isReversal) continue;
    const mKey = monthKeyFromISO(rep.date);
    if (!monthKeySet.has(mKey)) continue;
    const loan = loanMap.get(rep.loanId);
    if (!loan) continue;
    const contact = loan.contactId ? contactMap.get(loan.contactId) : undefined;
    const isIncoming = loan.kind === 'personal_given';
    items.push({
      id: `sch_rep_${rep.id}`,
      sourceId: rep.id,
      kind: isIncoming ? 'incoming_receivable' : loan.kind === 'bank' ? 'emi' : 'personal_payable',
      title: `${loan.title} (Paid)`,
      subtitle: `${contact ? contact.name : loan.lender || 'Repayment'} • ${rep.method}`,
      date: rep.date,
      amountPaise: Math.abs(rep.amountPaise),
      direction: isIncoming ? 'in' : 'out',
      status: 'completed',
      loanId: loan.id,
      contactId: loan.contactId,
    });
  }

  items.sort((a, b) => a.date.localeCompare(b.date));

  const months: MonthlyScheduleSummary[] = monthKeys.map((mKey) => {
    const mItems = items.filter((i) => monthKeyFromISO(i.date) === mKey);
    // Count scheduled (non-completed duplicate) items for forward cashflow projection
    const projectedItems = mItems.filter((i) => i.status !== 'completed' || i.kind === 'income');
    const outflowPaise = projectedItems.filter((i) => i.direction === 'out').reduce((s, i) => s + i.amountPaise, 0);
    const inflowPaise = projectedItems.filter((i) => i.direction === 'in').reduce((s, i) => s + i.amountPaise, 0);
    return {
      monthKey: mKey,
      outflowPaise,
      inflowPaise,
      netSavingsPaise: inflowPaise - outflowPaise,
      items: mItems,
    };
  });

  const totalOutflowPaise = months.reduce((s, m) => s + m.outflowPaise, 0);
  const totalInflowPaise = months.reduce((s, m) => s + m.inflowPaise, 0);

  return {
    months,
    totalOutflowPaise,
    totalInflowPaise,
    totalNetSavingsPaise: totalInflowPaise - totalOutflowPaise,
    allItems: items,
    overdueItems: items.filter((i) => i.status === 'overdue'),
    upcomingItems: items.filter((i) => i.status === 'due_today' || i.status === 'upcoming'),
    completedItems: items.filter((i) => i.status === 'completed'),
  };
}

/** Generate standard RFC 5545 .ics file text for native phone/desktop calendar reminders (₹0!). */
export function generateIcsCalendarEvent(item: {
  title: string;
  description: string;
  dateISO: string; // YYYY-MM-DD
  amountLabel: string;
}): string {
  const dt = item.dateISO.replace(/-/g, '');
  const uid = `sanchi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@sanchi.local`;
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sanchi Finance//Local PWA//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;VALUE=DATE:${dt}`,
    `SUMMARY:${esc(`${item.title} (${item.amountLabel})`)}`,
    `DESCRIPTION:${esc(item.description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(`Reminder: ${item.title} ${item.amountLabel} due tomorrow`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadIcsFile(filename: string, icsContent: string): void {
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
