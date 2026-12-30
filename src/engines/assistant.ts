import type { Contact, Expense, IncomeSource, Loan, Paise, Repayment } from '../types/finance';
import { formatINR, formatShortDate, todayISO } from './money';
import { computeDebtOverview, compareDebtStrategies, getActiveRepaidByLoan } from './debt';
import { analyzeExpenses } from './expenses';
import { buildScheduleHorizon } from './calendar';

export interface AssistantSourceItem {
  label: string;
  value: string;
  meta?: string;
}

export interface AssistantReply {
  id: string;
  question: string;
  intent: string;
  answer: string;
  headlineMetric?: string;
  sources: AssistantSourceItem[];
  disclaimer: string;
}

export const ASSISTANT_SUGGESTIONS: string[] = [
  'How much debt do I currently have?',
  'How much EMI do I need to pay next month?',
  'Who owes me money?',
  'How much money have I lent this year?',
  'Which expenses are increasing?',
  'When can I become debt-free?',
  'How much money can I save monthly?',
  'What are my biggest financial commitments?',
];

export interface AssistantContext {
  loans: Loan[];
  repayments: Repayment[];
  expenses: Expense[];
  incomeSources: IncomeSource[];
  contacts: Contact[];
}

/**
 * Deterministic, 100% local, zero-cost, zero-hallucination query engine over actual Sanchi records.
 */
export function askSanchiAssistant(rawQuestion: string, ctx: AssistantContext): AssistantReply {
  const q = rawQuestion.trim().toLowerCase();
  const debt = computeDebtOverview(ctx.loans, ctx.repayments, ctx.expenses, ctx.incomeSources);
  const expAnalytics = analyzeExpenses(ctx.expenses, []);
  const schedule = buildScheduleHorizon(ctx.loans, ctx.repayments, ctx.expenses, ctx.incomeSources, ctx.contacts, 2, 0);
  const repaidMap = getActiveRepaidByLoan(ctx.repayments);
  const contactMap = new Map(ctx.contacts.map((c) => [c.id, c]));
  const id = `ast_${Date.now()}`;
  const disclaimer = 'Computed locally from your exact Sanchi records — no external AI or fabricated data.';

  // 1. Total debt / outstanding debt
  if (q.includes('debt') && (q.includes('how much') || q.includes('total') || q.includes('current') || q.includes('owe'))) {
    const sources = debt.payableLoans.map((item) => ({
      label: item.loan.title,
      value: formatINR(item.remainingWithInterestPaise, { decimals: false }),
      meta: `${item.loan.lender || contactMap.get(item.loan.contactId ?? '')?.name || 'Personal'}${item.loan.isPassThrough ? ' • Pass-through' : ''}`,
    }));
    return {
      id,
      question: rawQuestion,
      intent: 'total_debt',
      headlineMetric: formatINR(debt.totalPayableWithInterestPaise, { decimals: false }),
      answer: `Across ${debt.payableLoans.length} active payable loan(s), your total remaining balance (including scheduled interest) is ${formatINR(debt.totalPayableWithInterestPaise, { decimals: false })}. Estimated remaining principal alone is ${formatINR(debt.totalPayablePrincipalEstPaise, { decimals: false })}.`,
      sources,
      disclaimer,
    };
  }

  // 2. Debt-free date / when free
  if (q.includes('debt-free') || q.includes('debt free') || q.includes('when can i')) {
    const comparison = compareDebtStrategies(debt.payableLoans, 0, true);
    const estMonths = debt.estimatedDebtFreeMonths;
    const dateStr = debt.estimatedDebtFreeDate ? formatShortDate(debt.estimatedDebtFreeDate) : 'Already debt-free';
    const sources: AssistantSourceItem[] = [
      { label: 'All Payable Loans (incl. pass-through)', value: estMonths > 0 ? `${estMonths} months (${dateStr})` : '0 months' },
      {
        label: 'Avalanche (excluding pass-through)',
        value: `${comparison.avalanche.monthsToPayoff} months`,
        meta: `Est. interest: ${formatINR(comparison.avalanche.totalInterestPaise, { decimals: false })}`,
      },
      {
        label: 'Snowball (excluding pass-through)',
        value: `${comparison.snowball.monthsToPayoff} months`,
        meta: `Est. interest: ${formatINR(comparison.snowball.totalInterestPaise, { decimals: false })}`,
      },
    ];
    return {
      id,
      question: rawQuestion,
      intent: 'debt_free_date',
      headlineMetric: estMonths > 0 ? `${Math.floor(estMonths / 12)}y ${estMonths % 12}m` : 'Debt-Free',
      answer:
        estMonths > 0
          ? `At your current repayment schedule, you are projected to clear all active payable loans in about ${estMonths} months (around ${dateStr}). Visit Loans → Debt Strategy to test adding extra monthly payments.`
          : 'You currently have no active payable loans remaining.',
      sources,
      disclaimer,
    };
  }

  // 3. Next month EMI
  if (q.includes('emi') || q.includes('next month')) {
    const nextMonth = schedule.months[1] ?? schedule.months[0];
    const emiItems = nextMonth.items.filter(
      (i) => (i.kind === 'emi' || i.kind === 'personal_payable') && i.status !== 'completed'
    );
    const total = emiItems.reduce((s, i) => s + i.amountPaise, 0);
    return {
      id,
      question: rawQuestion,
      intent: 'next_month_emi',
      headlineMetric: formatINR(total, { decimals: false }),
      answer: `For ${nextMonth.monthKey}, you have ${emiItems.length} scheduled loan repayment(s) totaling ${formatINR(total, { decimals: false })}.`,
      sources: emiItems.map((i) => ({
        label: i.title,
        value: formatINR(i.amountPaise, { decimals: false }),
        meta: `Due ${formatShortDate(i.date)} • ${i.subtitle}`,
      })),
      disclaimer,
    };
  }

  // 4. Who owes me money
  if (q.includes('who owes') || q.includes('receiv') || q.includes('collect') || q.includes('pending repayment')) {
    const byContact = new Map<string, Paise>();
    for (const item of debt.receivableLoans) {
      const name = contactMap.get(item.loan.contactId ?? '')?.name || 'Unnamed Contact';
      byContact.set(name, (byContact.get(name) ?? 0) + item.remainingWithInterestPaise);
    }
    const sources = Array.from(byContact.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, amt]) => ({ label: name, value: formatINR(amt, { decimals: false }), meta: 'Pending receivable' }));
    return {
      id,
      question: rawQuestion,
      intent: 'who_owes_me',
      headlineMetric: formatINR(debt.totalReceivableWithInterestPaise, { decimals: false }),
      answer:
        sources.length > 0
          ? `${sources.length} contact(s) owe you a total of ${formatINR(debt.totalReceivableWithInterestPaise, { decimals: false })} across ${debt.receivableLoans.length} active loan(s).`
          : 'No one currently owes you money in Sanchi.',
      sources,
      disclaimer,
    };
  }

  // 5. Money lent this year
  if (q.includes('lent') && (q.includes('year') || q.includes('how much'))) {
    const year = todayISO().slice(0, 4);
    const lentThisYear = ctx.loans.filter(
      (l) => !l.deletedAt && l.kind === 'personal_given' && l.startDate.startsWith(year)
    );
    const totalLent = lentThisYear.reduce((s, l) => s + l.principalPaise, 0);
    const totalRec = lentThisYear.reduce((s, l) => s + (repaidMap.get(l.id) ?? 0), 0);
    return {
      id,
      question: rawQuestion,
      intent: 'lent_this_year',
      headlineMetric: formatINR(totalLent, { decimals: false }),
      answer: `In ${year}, you have lent ${formatINR(totalLent, { decimals: false })} across ${lentThisYear.length} loan(s). Received back so far: ${formatINR(totalRec, { decimals: false })}.`,
      sources: lentThisYear.map((l) => ({
        label: l.title,
        value: formatINR(l.principalPaise, { decimals: false }),
        meta: `${contactMap.get(l.contactId ?? '')?.name || 'Contact'} • ${formatShortDate(l.startDate)}`,
      })),
      disclaimer,
    };
  }

  // 6. Increasing expenses
  if (q.includes('expense') || q.includes('increasing') || q.includes('spending')) {
    const rising = expAnalytics.byCategory.filter((t) => t.deltaPaise > 0).sort((a, b) => b.deltaPaise - a.deltaPaise);
    return {
      id,
      question: rawQuestion,
      intent: 'increasing_expenses',
      headlineMetric: rising[0]
        ? `${rising[0].category}${rising[0].deltaPct !== null ? ` +${rising[0].deltaPct}%` : ''}`
        : 'Stable',
      answer:
        rising.length > 0
          ? `${rising.length} expense category(s) increased compared with ${expAnalytics.previousMonthKey}. Top increase: ${rising[0].category} (${formatINR(rising[0].currentMonthPaise, { decimals: false })} vs ${formatINR(rising[0].previousMonthPaise, { decimals: false })}).`
          : `No expense categories increased compared with ${expAnalytics.previousMonthKey}.`,
      sources: rising.map((r) => ({
        label: r.category,
        value: formatINR(r.currentMonthPaise, { decimals: false }),
        meta:
          r.deltaPct !== null
            ? `+${r.deltaPct}% vs last month (${formatINR(r.previousMonthPaise, { decimals: false })})`
            : `New this month (+${formatINR(r.deltaPaise, { decimals: false })})`,
      })),
      disclaimer,
    };
  }

  // 7. Monthly savings capacity
  if (q.includes('save') || q.includes('savings') || q.includes('surplus')) {
    const income = debt.monthlyIncomePaise;
    const totalOut = debt.monthlyEffectiveDebtEmiPaise + expAnalytics.currentMonthTotalPaise;
    const surplus = income - totalOut;
    return {
      id,
      question: rawQuestion,
      intent: 'monthly_savings',
      headlineMetric: income > 0 ? formatINR(surplus, { decimals: false }) : 'Income not set',
      answer:
        income > 0
          ? `Based on monthly income of ${formatINR(income, { decimals: false })}, effective EMIs (${formatINR(debt.monthlyEffectiveDebtEmiPaise, { decimals: false })}), and tracked expenses (${formatINR(expAnalytics.currentMonthTotalPaise, { decimals: false })}), your estimated monthly savings capacity is ${formatINR(surplus, { decimals: false })}.`
          : 'Please add your monthly income in More → Preferences so Sanchi can calculate your monthly savings capacity.',
      sources: [
        { label: 'Monthly Income', value: formatINR(income, { decimals: false }) },
        { label: 'Effective Monthly EMIs', value: formatINR(debt.monthlyEffectiveDebtEmiPaise, { decimals: false }) },
        { label: 'Current Month Expenses', value: formatINR(expAnalytics.currentMonthTotalPaise, { decimals: false }) },
      ],
      disclaimer,
    };
  }

  // 8. Biggest financial commitments
  if (q.includes('biggest') || q.includes('largest') || q.includes('commitment')) {
    const commitments: { label: string; amount: Paise; meta: string }[] = [
      ...debt.payableLoans.map((p) => ({
        label: p.loan.title,
        amount: p.monthlyObligationPaise,
        meta: `Loan EMI • ${p.loan.lender || contactMap.get(p.loan.contactId ?? '')?.name || 'Personal'}`,
      })),
      ...ctx.expenses
        .filter((e) => !e.deletedAt && e.kind === 'recurring')
        .map((e) => ({
          label: e.title,
          amount: e.amountPaise,
          meta: `Recurring • ${e.category}`,
        })),
    ]
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    return {
      id,
      question: rawQuestion,
      intent: 'biggest_commitments',
      headlineMetric: commitments[0] ? formatINR(commitments[0].amount, { decimals: false }) : '₹0',
      answer:
        commitments.length > 0
          ? `Your largest recurring monthly commitment is "${commitments[0].label}" at ${formatINR(commitments[0].amount, { decimals: false })}/month. Together, your top commitments total ${formatINR(commitments.reduce((s, c) => s + c.amount, 0), { decimals: false })}/month.`
          : 'You have not added any monthly EMIs or recurring commitments yet.',
      sources: commitments.map((c) => ({
        label: c.label,
        value: `${formatINR(c.amount, { decimals: false })}/mo`,
        meta: c.meta,
      })),
      disclaimer,
    };
  }

  // Friendly fallback summary
  return {
    id,
    question: rawQuestion,
    intent: 'summary',
    headlineMetric: formatINR(debt.totalPayableWithInterestPaise, { decimals: false }),
    answer: `Here is your quick snapshot: Payable debt is ${formatINR(debt.totalPayableWithInterestPaise, { decimals: false })}, receivables are ${formatINR(debt.totalReceivableWithInterestPaise, { decimals: false })}, effective FOIR is ${debt.effectiveFoirPct}%, and current-month expenses are ${formatINR(expAnalytics.currentMonthTotalPaise, { decimals: false })}. Try tapping one of the suggested questions for a detailed breakdown.`,
    sources: [
      { label: 'Active Payable Loans', value: `${debt.payableLoans.length} loans` },
      { label: 'Active Receivables', value: `${debt.receivableLoans.length} loans` },
      { label: 'Effective FOIR', value: `${debt.effectiveFoirPct}%` },
    ],
    disclaimer,
  };
}
