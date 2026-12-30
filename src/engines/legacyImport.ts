import { createDefaultSettings } from '../db/sanchiDb';
import type {
  AppSettings,
  Contact,
  InterestType,
  Loan,
  Repayment,
  SanchiExportPayload,
} from '../types/finance';
import { calculateEMI } from './emi';
import { addMonthsISO, makeId, rupeesToPaise, todayISO } from './money';

interface LegacyUdhaariPayment {
  id?: string;
  amount: number;
  date?: string;
  note?: string;
}

interface LegacyUdhaariLoan {
  id?: string;
  direction?: 'lent' | 'borrowed';
  person?: string;
  note?: string;
  structure?: 'emi' | 'iou';
  principal?: number;
  interestType?: 'reducing' | 'flat' | 'none';
  rate?: number;
  tenure?: number;
  startDate?: string;
  dueDate?: string;
  paidInstallments?: number[];
  payments?: LegacyUdhaariPayment[];
}

export function isLegacyUdhaariArray(parsed: unknown): parsed is LegacyUdhaariLoan[] {
  if (!Array.isArray(parsed)) return false;
  if (parsed.length === 0) return true;
  const first = parsed[0];
  return (
    typeof first === 'object' &&
    first !== null &&
    ('principal' in first || 'person' in first || 'direction' in first)
  );
}

/**
 * Converts a backup JSON array exported by the single-file Udhaari HTML tracker
 * into a full Sanchi v1 backup payload with integer-paise precision.
 */
export function convertLegacyUdhaariBackup(
  entries: LegacyUdhaariLoan[],
  currentSettings?: AppSettings
): SanchiExportPayload {
  const now = new Date().toISOString();
  const today = todayISO();
  const contactsByName = new Map<string, Contact>();
  const loans: Loan[] = [];
  const repayments: Repayment[] = [];

  for (const item of entries) {
    const personName = (item.person || 'Unknown Contact').trim();
    const key = personName.toLowerCase();
    let contact = contactsByName.get(key);
    if (!contact) {
      contact = {
        id: makeId('cnt'),
        name: personName,
        relationship: 'Contact',
        isFavorite: false,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      contactsByName.set(key, contact);
    }

    const isLent = item.direction === 'lent';
    const isEmi = item.structure === 'emi';
    const principalPaise = Math.max(0, rupeesToPaise(item.principal ?? 0));
    const rate = Number(item.rate) || 0;
    const interestType: InterestType =
      !isEmi || rate <= 0 ? 'none' : item.interestType === 'flat' ? 'flat' : 'reducing';
    const tenureMonths = isEmi ? Math.max(1, Math.round(Number(item.tenure) || 12)) : null;
    const startDate = item.startDate || today;

    let emiPaise = principalPaise;
    let totalScheduledPaise = principalPaise;
    let scheduleLen = 0;
    let paidFromInstallmentsPaise = 0;
    let nextDueDate = item.dueDate || startDate;

    const loanId = makeId('loan');

    if (isEmi && tenureMonths && principalPaise > 0) {
      const calc = calculateEMI({
        principalPaise,
        annualRatePct: rate,
        tenureMonths,
        interestType,
      });
      emiPaise = calc.emiPaise;
      totalScheduledPaise = calc.totalRepaymentPaise;
      scheduleLen = calc.schedule.length;

      const paidSet = new Set(Array.isArray(item.paidInstallments) ? item.paidInstallments : []);
      const sortedPaid = Array.from(paidSet).sort((a, b) => a - b);

      for (const monthNum of sortedPaid) {
        const row = calc.schedule.find((r) => r.month === monthNum);
        const amt = row ? row.emiPaise : emiPaise;
        paidFromInstallmentsPaise += amt;
        repayments.push({
          id: makeId('rep'),
          idempotencyKey: `legacy_${item.id ?? loanId}_inst_${monthNum}`,
          loanId,
          amountPaise: amt,
          date: addMonthsISO(startDate, monthNum),
          method: 'Other',
          note: `Installment #${monthNum} (imported)`,
          createdAt: now,
          deletedAt: null,
        });
      }

      // Compute next unpaid installment date
      let nextUnpaid = 1;
      while (paidSet.has(nextUnpaid) && nextUnpaid <= scheduleLen) {
        nextUnpaid++;
      }
      nextDueDate = addMonthsISO(startDate, Math.min(nextUnpaid, scheduleLen));
    }

    let extraPaidPaise = 0;
    for (const pay of item.payments ?? []) {
      const amt = Math.max(0, rupeesToPaise(pay.amount ?? 0));
      if (amt <= 0) continue;
      extraPaidPaise += amt;
      repayments.push({
        id: makeId('rep'),
        idempotencyKey: `legacy_${item.id ?? loanId}_pay_${pay.id ?? makeId('p')}`,
        loanId,
        amountPaise: amt,
        date: pay.date || today,
        method: 'UPI',
        note: pay.note || 'Imported payment',
        createdAt: now,
        deletedAt: null,
      });
    }

    const totalPaid = paidFromInstallmentsPaise + extraPaidPaise;
    const isSettled = totalScheduledPaise > 0 && totalPaid >= totalScheduledPaise - 100;

    loans.push({
      id: loanId,
      kind: isLent ? 'personal_given' : 'personal_taken',
      title: (item.note || `${isLent ? 'Loan to' : 'Loan from'} ${personName}`).trim(),
      category: 'Friends & Family',
      contactId: contact.id,
      principalPaise,
      annualRatePct: interestType === 'none' ? 0 : rate,
      interestType,
      tenureMonths,
      processingFeePaise: 0,
      emiAmountPaise: emiPaise,
      totalScheduledPaise,
      frequency: isEmi ? 'monthly' : 'lump_sum',
      startDate,
      nextDueDate,
      dueDayOfMonth: Number(startDate.slice(8, 10)) || 1,
      status: isSettled ? 'settled' : 'active',
      closedAt: isSettled ? now : null,
      reminderDaysBefore: 2,
      notes: item.note || undefined,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  }

  return {
    schemaVersion: 1,
    app: 'Sanchi',
    exportedAt: now,
    contacts: Array.from(contactsByName.values()),
    loans,
    repayments,
    expenses: [],
    incomeSources: [],
    budgets: [],
    savingsGoals: [],
    categoryRules: [],
    auditLog: [
      {
        id: makeId('aud'),
        entityType: 'backup',
        entityId: 'legacy-import',
        action: 'import',
        summary: `Imported ${loans.length} loan entry(s) from JSON backup.`,
        timestamp: now,
      },
    ],
    settings: {
      ...(currentSettings ?? createDefaultSettings()),
      isDemoData: false,
      onboardingCompleted: true,
      updatedAt: now,
    },
  };
}
