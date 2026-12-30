import type { Expense, IncomeSource, Loan, Paise, Repayment } from '../types/finance';
import { addMonthsISO, todayISO } from './money';

export interface LoanBalanceSummary {
  loan: Loan;
  paidPaise: Paise;
  remainingPrincipalEstimatePaise: Paise;
  remainingWithInterestPaise: Paise;
  progressPct: number;
  monthlyObligationPaise: Paise;
}

export interface DebtOverview {
  payableLoans: LoanBalanceSummary[];
  receivableLoans: LoanBalanceSummary[];
  totalPayableWithInterestPaise: Paise;
  totalPayablePrincipalEstPaise: Paise;
  totalReceivableWithInterestPaise: Paise;
  totalReceivablePrincipalEstPaise: Paise;
  totalPaidOnPayablesPaise: Paise;
  overallProgressPct: number;
  monthlyIncomePaise: Paise;
  monthlyDebtEmiPaise: Paise;
  monthlyEffectiveDebtEmiPaise: Paise;
  monthlyRecurringExpensesPaise: Paise;
  monthlyTotalObligationsPaise: Paise;
  /** Pure debt-only DTI (legal liability, includes pass-through bank EMIs) */
  legalDtiPct: number;
  /** Effective debt-only DTI (subtracts linked pass-through receivables) */
  effectiveDtiPct: number;
  /** Fixed Obligation to Income Ratio (EMIs + Recurring Fixed Expenses like Rent) */
  legalFoirPct: number;
  effectiveFoirPct: number;
  dtiBand: 'Healthy' | 'Moderate' | 'Elevated' | 'Critical';
  estimatedDebtFreeMonths: number;
  estimatedDebtFreeDate: string | null;
  highestAprLoan: LoanBalanceSummary | null;
}

export interface StrategySimulationResult {
  strategy: 'snowball' | 'avalanche';
  monthsToPayoff: number;
  debtFreeDate: string | null;
  totalInterestPaise: Paise;
  totalPaidPaise: Paise;
  payoffOrder: { loanId: string; title: string; lender: string; monthCleared: number }[];
  monthlyBalances: { month: number; totalBalancePaise: Paise }[];
  excludedMissingRateCount: number;
  assumptions: string[];
}

export interface StrategyComparison {
  snowball: StrategySimulationResult;
  avalanche: StrategySimulationResult;
  interestSavedByAvalanchePaise: Paise;
  monthsSavedByAvalanche: number;
  hasSufficientRateData: boolean;
}

export function getActiveRepaidByLoan(repayments: Repayment[]): Map<string, Paise> {
  const map = new Map<string, Paise>();
  for (const r of repayments) {
    if (r.deletedAt) continue;
    const prev = map.get(r.loanId) ?? 0;
    map.set(r.loanId, Math.max(0, prev + r.amountPaise));
  }
  return map;
}

export function monthlyAmountFromFrequency(amountPaise: Paise, frequency?: string): Paise {
  switch (frequency) {
    case 'weekly':
      return Math.round((amountPaise * 52) / 12);
    case 'biweekly':
      return Math.round((amountPaise * 26) / 12);
    case 'quarterly':
      return Math.round(amountPaise / 3);
    case 'lump_sum':
    case 'annual':
      return Math.round(amountPaise / 12);
    case 'monthly':
    default:
      return Math.round(amountPaise);
  }
}

export function computeMonthlyIncomePaise(incomeSources: IncomeSource[]): Paise {
  return incomeSources
    .filter((i) => i.isActive)
    .reduce((sum, src) => {
      if (src.frequency === 'monthly') return sum + src.amountPaise;
      if (src.frequency === 'biweekly') return sum + Math.round((src.amountPaise * 26) / 12);
      if (src.frequency === 'annual') return sum + Math.round(src.amountPaise / 12);
      return sum;
    }, 0);
}

export function computeLoanBalanceSummary(loan: Loan, paidPaise: Paise): LoanBalanceSummary {
  const scheduled = Math.max(loan.totalScheduledPaise || 0, loan.principalPaise);
  const remainingWithInterest = Math.max(0, scheduled - paidPaise);
  const ratio = scheduled > 0 ? Math.min(1, paidPaise / scheduled) : 0;
  // Estimate remaining principal proportionally if exact split isn't individually stored
  const remainingPrincipalEst = Math.max(0, Math.round(loan.principalPaise * (1 - ratio)));
  const monthlyObligation =
    loan.status === 'active' && loan.frequency !== 'lump_sum' ? loan.emiAmountPaise : 0;

  return {
    loan,
    paidPaise,
    remainingPrincipalEstimatePaise: remainingPrincipalEst,
    remainingWithInterestPaise: remainingWithInterest,
    progressPct: Math.round(ratio * 100),
    monthlyObligationPaise: loan.status === 'active' ? monthlyAmountFromFrequency(monthlyObligation, loan.frequency) : 0,
  };
}

export function computeDebtOverview(
  loans: Loan[],
  repayments: Repayment[],
  expenses: Expense[],
  incomeSources: IncomeSource[]
): DebtOverview {
  const repaidMap = getActiveRepaidByLoan(repayments);
  const activeLoans = loans.filter((l) => !l.deletedAt && l.status === 'active');

  const payableLoans = activeLoans
    .filter((l) => l.kind === 'bank' || l.kind === 'personal_taken')
    .map((l) => computeLoanBalanceSummary(l, repaidMap.get(l.id) ?? 0));

  const receivableLoans = activeLoans
    .filter((l) => l.kind === 'personal_given')
    .map((l) => computeLoanBalanceSummary(l, repaidMap.get(l.id) ?? 0));

  const totalPayableWithInterest = payableLoans.reduce((s, x) => s + x.remainingWithInterestPaise, 0);
  const totalPayablePrincipalEst = payableLoans.reduce((s, x) => s + x.remainingPrincipalEstimatePaise, 0);
  const totalReceivableWithInterest = receivableLoans.reduce((s, x) => s + x.remainingWithInterestPaise, 0);
  const totalReceivablePrincipalEst = receivableLoans.reduce((s, x) => s + x.remainingPrincipalEstimatePaise, 0);

  const totalScheduledPayable = payableLoans.reduce(
    (s, x) => s + Math.max(x.loan.totalScheduledPaise || 0, x.loan.principalPaise),
    0
  );
  const totalPaidOnPayables = payableLoans.reduce((s, x) => s + x.paidPaise, 0);
  const overallProgressPct =
    totalScheduledPayable > 0 ? Math.min(100, Math.round((totalPaidOnPayables / totalScheduledPayable) * 100)) : 0;

  const monthlyIncome = computeMonthlyIncomePaise(incomeSources);
  const monthlyDebtEmi = payableLoans.reduce((s, x) => s + x.monthlyObligationPaise, 0);

  // Subtract EMI covered by linked pass-through receivables
  const linkedPassThroughOffset = payableLoans.reduce((s, x) => {
    if (!x.loan.isPassThrough) return s;
    const linked = receivableLoans.find((r) => r.loan.id === x.loan.linkedReceivableLoanId);
    const offset = linked ? Math.min(x.monthlyObligationPaise, linked.monthlyObligationPaise) : x.monthlyObligationPaise;
    return s + offset;
  }, 0);
  const monthlyEffectiveDebtEmi = Math.max(0, monthlyDebtEmi - linkedPassThroughOffset);

  const monthlyRecurringExpenses = expenses
    .filter((e) => !e.deletedAt && e.kind === 'recurring')
    .reduce((s, e) => s + monthlyAmountFromFrequency(e.amountPaise, e.frequency), 0);

  const monthlyTotalObligations = monthlyDebtEmi + monthlyRecurringExpenses;

  const legalDti = monthlyIncome > 0 ? (monthlyDebtEmi / monthlyIncome) * 100 : 0;
  const effectiveDti = monthlyIncome > 0 ? (monthlyEffectiveDebtEmi / monthlyIncome) * 100 : 0;
  const legalFoir = monthlyIncome > 0 ? (monthlyTotalObligations / monthlyIncome) * 100 : 0;
  const effectiveFoir =
    monthlyIncome > 0 ? ((monthlyEffectiveDebtEmi + monthlyRecurringExpenses) / monthlyIncome) * 100 : 0;

  let dtiBand: DebtOverview['dtiBand'] = 'Healthy';
  if (effectiveFoir >= 65) dtiBand = 'Critical';
  else if (effectiveFoir >= 50) dtiBand = 'Elevated';
  else if (effectiveFoir >= 35) dtiBand = 'Moderate';

  // Estimate remaining months using longest active payable loan remaining/EMI
  let maxMonths = 0;
  for (const item of payableLoans) {
    if (item.monthlyObligationPaise > 0 && item.remainingWithInterestPaise > 0) {
      const m = Math.ceil(item.remainingWithInterestPaise / item.monthlyObligationPaise);
      if (m > maxMonths) maxMonths = m;
    }
  }
  const debtFreeDate = maxMonths > 0 ? addMonthsISO(todayISO(), maxMonths) : null;

  const withApr = payableLoans.filter((p) => (p.loan.annualRatePct ?? 0) > 0);
  const highestAprLoan =
    withApr.length > 0
      ? withApr.reduce((best, cur) => ((cur.loan.annualRatePct ?? 0) > (best.loan.annualRatePct ?? 0) ? cur : best))
      : null;

  return {
    payableLoans,
    receivableLoans,
    totalPayableWithInterestPaise: totalPayableWithInterest,
    totalPayablePrincipalEstPaise: totalPayablePrincipalEst,
    totalReceivableWithInterestPaise: totalReceivableWithInterest,
    totalReceivablePrincipalEstPaise: totalReceivablePrincipalEst,
    totalPaidOnPayablesPaise: totalPaidOnPayables,
    overallProgressPct,
    monthlyIncomePaise: monthlyIncome,
    monthlyDebtEmiPaise: monthlyDebtEmi,
    monthlyEffectiveDebtEmiPaise: monthlyEffectiveDebtEmi,
    monthlyRecurringExpensesPaise: monthlyRecurringExpenses,
    monthlyTotalObligationsPaise: monthlyTotalObligations,
    legalDtiPct: Number(legalDti.toFixed(2)),
    effectiveDtiPct: Number(effectiveDti.toFixed(2)),
    legalFoirPct: Number(legalFoir.toFixed(2)),
    effectiveFoirPct: Number(effectiveFoir.toFixed(2)),
    dtiBand,
    estimatedDebtFreeMonths: maxMonths,
    estimatedDebtFreeDate: debtFreeDate,
    highestAprLoan,
  };
}

/**
 * Simulates Snowball (lowest balance first) vs Avalanche (highest APR first)
 * across active payable loans using integer-paise monthly compounding.
 */
export function compareDebtStrategies(
  payableSummaries: LoanBalanceSummary[],
  extraMonthlyPaise: Paise = 0,
  excludePassThrough = false
): StrategyComparison {
  const eligible = payableSummaries.filter(
    (s) =>
      s.remainingPrincipalEstimatePaise > 0 &&
      s.monthlyObligationPaise > 0 &&
      !(excludePassThrough && s.loan.isPassThrough)
  );
  const missingRateCount = eligible.filter((s) => s.loan.annualRatePct === null || s.loan.annualRatePct === undefined).length;

  const runSim = (strategy: 'snowball' | 'avalanche'): StrategySimulationResult => {
    const state = eligible.map((item) => ({
      loanId: item.loan.id,
      title: item.loan.title,
      lender: item.loan.lender || 'Friends & Family',
      balance: item.remainingPrincipalEstimatePaise,
      minPayment: item.monthlyObligationPaise,
      monthlyRate: Math.max(0, item.loan.annualRatePct ?? 0) / 12 / 100,
      annualRate: Math.max(0, item.loan.annualRatePct ?? 0),
      cleared: false,
      monthCleared: 0,
    }));

    let month = 0;
    let totalInterest = 0;
    let totalPaid = 0;
    const payoffOrder: StrategySimulationResult['payoffOrder'] = [];
    const monthlyBalances: StrategySimulationResult['monthlyBalances'] = [
      { month: 0, totalBalancePaise: state.reduce((s, x) => s + x.balance, 0) },
    ];
    const maxMonths = 240;

    while (state.some((x) => !x.cleared) && month < maxMonths) {
      month++;
      // 1. Accrue monthly interest
      for (const acc of state) {
        if (acc.cleared) continue;
        const interest = Math.round(acc.balance * acc.monthlyRate);
        acc.balance += interest;
        totalInterest += interest;
      }

      // 2. Pay minimum payments first; roll freed minimums into snowball/avalanche pool
      let extraPool = Math.max(0, Math.round(extraMonthlyPaise));
      for (const acc of state) {
        if (acc.cleared) {
          extraPool += acc.minPayment;
          continue;
        }
        const payment = Math.min(acc.balance, acc.minPayment);
        acc.balance -= payment;
        totalPaid += payment;
        if (payment < acc.minPayment) {
          extraPool += acc.minPayment - payment;
        }
        if (acc.balance <= 0) {
          acc.balance = 0;
          acc.cleared = true;
          acc.monthCleared = month;
          payoffOrder.push({ loanId: acc.loanId, title: acc.title, lender: acc.lender, monthCleared: month });
        }
      }

      // 3. Apply extra pool according to chosen strategy
      while (extraPool > 0) {
        const remaining = state.filter((x) => !x.cleared && x.balance > 0);
        if (remaining.length === 0) break;
        remaining.sort((a, b) => {
          if (strategy === 'snowball') return a.balance - b.balance;
          if (b.annualRate !== a.annualRate) return b.annualRate - a.annualRate;
          return a.balance - b.balance;
        });
        const target = remaining[0];
        const payment = Math.min(target.balance, extraPool);
        target.balance -= payment;
        totalPaid += payment;
        extraPool -= payment;
        if (target.balance <= 0) {
          target.balance = 0;
          target.cleared = true;
          target.monthCleared = month;
          payoffOrder.push({ loanId: target.loanId, title: target.title, lender: target.lender, monthCleared: month });
        }
      }

      monthlyBalances.push({
        month,
        totalBalancePaise: state.reduce((s, x) => s + x.balance, 0),
      });
    }

    return {
      strategy,
      monthsToPayoff: month,
      debtFreeDate: month > 0 && month < maxMonths ? addMonthsISO(todayISO(), month) : null,
      totalInterestPaise: totalInterest,
      totalPaidPaise: totalPaid,
      payoffOrder,
      monthlyBalances,
      excludedMissingRateCount: missingRateCount,
      assumptions: [
        'Assumes constant interest rates (floating rates may change).',
        'Assumes freed EMIs are rolled directly into the next priority loan.',
        'Does not include prepayment/foreclosure penalties (2%–4% + GST may apply on fixed-rate personal loans).',
        missingRateCount > 0
          ? `${missingRateCount} loan(s) had no APR entered and were modeled at 0% — add rates for exact interest comparisons.`
          : 'All eligible loans include interest rate data.',
      ],
    };
  };

  const snowball = runSim('snowball');
  const avalanche = runSim('avalanche');

  return {
    snowball,
    avalanche,
    interestSavedByAvalanchePaise: Math.max(0, snowball.totalInterestPaise - avalanche.totalInterestPaise),
    monthsSavedByAvalanche: Math.max(0, snowball.monthsToPayoff - avalanche.monthsToPayoff),
    hasSufficientRateData: eligible.length > 0 && missingRateCount < eligible.length,
  };
}
