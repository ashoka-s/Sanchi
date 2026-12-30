import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  Landmark,
  MessageCircle,
  Plus,
  Star,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Contact, InterestType, Loan, LoanCategory, Repayment } from '../types/finance';
import { compareDebtStrategies, computeLoanBalanceSummary, getActiveRepaidByLoan } from '../engines/debt';
import { calculateEMI } from '../engines/emi';
import { addMonthsISO, formatINR, formatINRCompact, formatShortDate, rupeesToPaise, todayISO } from '../engines/money';

type LoansSubTab = 'bank' | 'ff' | 'strategy' | 'calculator';

interface LoansPageProps {
  loans: Loan[];
  contacts: Contact[];
  repayments: Repayment[];
  onSelectLoan: (loan: Loan) => void;
  onSelectContact: (contact: Contact) => void;
  onOpenReminder: (contact: Contact, loan: Loan, amountPaise: number) => void;
  onSaveCalculatedLoan: (loan: Omit<Loan, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Loan>;
  onOpenQuickAddLoan: () => void;
  onToast: (msg: string) => void;
}

export const LoansPage: React.FC<LoansPageProps> = ({
  loans,
  contacts,
  repayments,
  onSelectLoan,
  onSelectContact,
  onOpenReminder,
  onSaveCalculatedLoan,
  onOpenQuickAddLoan,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<LoansSubTab>('bank');
  const [bankFilter, setBankFilter] = useState<string>('All');
  const [ffFilter, setFfFilter] = useState<'All' | 'Taken' | 'Given'>('All');

  // Strategy simulation state
  const [extraMonthlyRupees, setExtraMonthlyRupees] = useState('5000');
  const [excludePassThrough, setExcludePassThrough] = useState(true);

  // EMI Calculator state
  const [calcTitle, setCalcTitle] = useState('New Loan Plan');
  const [calcPrincipal, setCalcPrincipal] = useState('500000');
  const [calcRate, setCalcRate] = useState('11.5');
  const [calcTenure, setCalcTenure] = useState('3');
  const [calcUnit, setCalcUnit] = useState<'years' | 'months'>('years');
  const [calcFee, setCalcFee] = useState('5000');
  const [calcType, setCalcType] = useState<InterestType>('reducing');

  const repaidMap = useMemo(() => getActiveRepaidByLoan(repayments), [repayments]);
  const contactMap = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);

  const bankLoans = loans.filter((l) => l.kind === 'bank' && l.status === 'active');
  const bankCategories = Array.from(new Set(['All', ...bankLoans.map((l) => l.category)]));
  const filteredBankLoans =
    bankFilter === 'All' ? bankLoans : bankLoans.filter((l) => l.category === bankFilter);

  const takenLoans = loans.filter((l) => l.kind === 'personal_taken' && l.status === 'active');
  const givenLoans = loans.filter((l) => l.kind === 'personal_given' && l.status === 'active');
  const closedLoans = loans.filter((l) => l.status !== 'active');

  const payableSummaries = useMemo(
    () =>
      loans
        .filter((l) => l.status === 'active' && (l.kind === 'bank' || l.kind === 'personal_taken'))
        .map((l) => computeLoanBalanceSummary(l, repaidMap.get(l.id) ?? 0)),
    [loans, repaidMap]
  );

  const strategy = useMemo(
    () => compareDebtStrategies(payableSummaries, rupeesToPaise(extraMonthlyRupees), excludePassThrough),
    [payableSummaries, extraMonthlyRupees, excludePassThrough]
  );

  const chartData = useMemo(() => {
    const maxLen = Math.max(strategy.snowball.monthlyBalances.length, strategy.avalanche.monthlyBalances.length);
    const points = [];
    for (let i = 0; i < maxLen; i++) {
      const sb = strategy.snowball.monthlyBalances[i]?.totalBalancePaise ?? 0;
      const av = strategy.avalanche.monthlyBalances[i]?.totalBalancePaise ?? 0;
      points.push({
        month: `M${i}`,
        Snowball: Math.round(sb / 100),
        Avalanche: Math.round(av / 100),
      });
    }
    return points;
  }, [strategy]);

  const tenureMonths = calcUnit === 'years' ? Math.max(1, Number(calcTenure) * 12) : Math.max(1, Number(calcTenure));
  const emiResult = useMemo(
    () =>
      calculateEMI({
        principalPaise: rupeesToPaise(calcPrincipal),
        annualRatePct: Number(calcRate) || 0,
        tenureMonths,
        processingFeePaise: rupeesToPaise(calcFee),
        interestType: calcType,
      }),
    [calcPrincipal, calcRate, tenureMonths, calcFee, calcType]
  );

  // Group contacts for unified bilateral badge summary
  const contactBalances = useMemo(() => {
    return contacts.map((c) => {
      const cTaken = takenLoans
        .filter((l) => l.contactId === c.id)
        .reduce((s, l) => s + computeLoanBalanceSummary(l, repaidMap.get(l.id) ?? 0).remainingWithInterestPaise, 0);
      const cGiven = givenLoans
        .filter((l) => l.contactId === c.id)
        .reduce((s, l) => s + computeLoanBalanceSummary(l, repaidMap.get(l.id) ?? 0).remainingWithInterestPaise, 0);
      return { contact: c, youOwe: cTaken, owesYou: cGiven, net: cGiven - cTaken };
    });
  }, [contacts, takenLoans, givenLoans, repaidMap]);

  const handleSaveFromCalc = async () => {
    const p = rupeesToPaise(calcPrincipal);
    if (p <= 0) return;
    await onSaveCalculatedLoan({
      kind: 'bank',
      title: calcTitle.trim() || 'Calculated Loan',
      category: 'Personal Loan' as LoanCategory,
      lender: 'Planned Lender',
      principalPaise: p,
      annualRatePct: calcType === 'none' ? 0 : Number(calcRate) || 0,
      interestType: calcType,
      tenureMonths,
      processingFeePaise: rupeesToPaise(calcFee),
      emiAmountPaise: emiResult.emiPaise,
      totalScheduledPaise: emiResult.totalRepaymentPaise,
      frequency: 'monthly',
      startDate: todayISO(),
      nextDueDate: addMonthsISO(todayISO(), 1),
      dueDayOfMonth: Number(todayISO().slice(8, 10)) || 1,
      status: 'active',
      reminderDaysBefore: 2,
      deletedAt: null,
    });
    onToast(`Saved "${calcTitle.trim() || 'Calculated Loan'}" to Bank Loans!`);
    setSubTab('bank');
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Loans</h1>
          <p className="page-subtitle">Bank EMIs, Friends & Family udhaari, payoff strategies & EMI calculator</p>
        </div>
        <button className="btn btn-primary" onClick={onOpenQuickAddLoan}>
          <Plus size={16} /> Add Loan
        </button>
      </div>

      <div className="segmented-tabs">
        {(
          [
            ['bank', 'Bank Loans'],
            ['ff', 'Friends & Family'],
            ['strategy', 'Debt Strategy'],
            ['calculator', 'EMI Calc'],
          ] as [LoansSubTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            id={`loans-tab-${id}`}
            className={`seg-tab ${subTab === id ? 'active' : ''}`}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'bank' && (
        <div className="stack-md">
          <div className="chip-row">
            {bankCategories.map((cat) => (
              <button
                key={cat}
                className={`chip ${bankFilter === cat ? 'active' : ''}`}
                onClick={() => setBankFilter(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredBankLoans.length === 0 ? (
            <div className="card stack-sm" style={{ alignItems: 'center', textAlign: 'center', padding: 32 }}>
              <Landmark size={30} className="text-muted" />
              <strong>No active bank loans</strong>
              <span className="muted">Add a loan manually or save one straight from the EMI Calculator.</span>
            </div>
          ) : (
            <div className="stack-md">
              {filteredBankLoans.map((loan) => {
                const s = computeLoanBalanceSummary(loan, repaidMap.get(loan.id) ?? 0);
                const linkedContact = loan.contactId ? contactMap.get(loan.contactId) : undefined;
                return (
                  <button
                    key={loan.id}
                    className="card card-interactive stack-md"
                    style={{ textAlign: 'left', width: '100%' }}
                    onClick={() => onSelectLoan(loan)}
                  >
                    <div className="row-between">
                      <div className="row-center">
                        <div className="icon-tile icon-tile-neutral">
                          <Landmark size={20} />
                        </div>
                        <div>
                          <div className="row-wrap">
                            <span style={{ fontWeight: 700, fontSize: 15 }}>{loan.title}</span>
                            {loan.isPassThrough && <span className="pill pill-info">Pass-Through</span>}
                          </div>
                          <div className="muted">
                            {loan.lender || loan.category}
                            {loan.annualRatePct !== null ? ` • ${loan.annualRatePct}% APR` : ' • Rate not set'}
                            {linkedContact ? ` • For ${linkedContact.name}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="pill pill-neutral num">{formatINR(loan.principalPaise, { decimals: false })}</span>
                    </div>

                    <div className="progress-track">
                      <div className="progress-fill progress-fill-green" style={{ width: `${s.progressPct}%` }} />
                    </div>

                    <div className="row-between" style={{ fontSize: 12.5 }}>
                      <div>
                        <div className="muted">Amount Paid</div>
                        <div className="num" style={{ fontWeight: 700 }}>{formatINR(s.paidPaise, { decimals: false })}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="muted">Remaining</div>
                        <div className="num" style={{ fontWeight: 700 }}>{formatINR(s.remainingWithInterestPaise, { decimals: false })}</div>
                      </div>
                    </div>

                    <div className="card-subtle row-between" style={{ padding: '8px 12px' }}>
                      <span className="muted">Next EMI Due on {formatShortDate(loan.nextDueDate)}</span>
                      <span className="num" style={{ fontWeight: 700 }}>{formatINR(loan.emiAmountPaise, { decimals: false })}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {closedLoans.length > 0 && (
            <div className="stack-sm">
              <div className="label">Closed / Settled Loans ({closedLoans.length})</div>
              {closedLoans.map((l) => (
                <button key={l.id} className="card-subtle row-between" style={{ width: '100%', textAlign: 'left' }} onClick={() => onSelectLoan(l)}>
                  <span>{l.title} — {l.lender || 'Personal'}</span>
                  <span className="pill pill-receivable">{l.status}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'ff' && (
        <div className="stack-md">
          <div className="chip-row">
            {(['All', 'Taken', 'Given'] as const).map((f) => (
              <button key={f} className={`chip ${ffFilter === f ? 'active' : ''}`} onClick={() => setFfFilter(f)}>
                {f}
              </button>
            ))}
          </div>

          {/* Unified Contacts Summary (Bilateral Net Position) */}
          <div className="stack-sm">
            <div className="label">Contacts & Net Bilateral Position</div>
            <div className="grid-2">
              {contactBalances.map(({ contact, youOwe, owesYou, net }) => (
                <button
                  key={contact.id}
                  className="card card-interactive row-between"
                  style={{ textAlign: 'left', width: '100%' }}
                  onClick={() => onSelectContact(contact)}
                >
                  <div className="row-center">
                    <div className="avatar-circle avatar-circle-accent">
                      {contact.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="row-center">
                        <span style={{ fontWeight: 700 }}>{contact.name}</span>
                        {contact.isFavorite && <Star size={12} fill="#e6b85c" color="#e6b85c" />}
                      </div>
                      <div className="muted num">
                        Owe {formatINRCompact(youOwe)} • Receive {formatINRCompact(owesYou)}
                      </div>
                    </div>
                  </div>
                  <span className={`pill ${net > 0 ? 'pill-receivable' : net < 0 ? 'pill-payable' : 'pill-neutral'} num`}>
                    {net === 0 ? 'Settled' : net > 0 ? `+${formatINRCompact(net)}` : formatINRCompact(net)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {(ffFilter === 'All' || ffFilter === 'Taken') && takenLoans.length > 0 && (
            <div className="stack-sm">
              <div className="label">Taken Loans (You'll Pay)</div>
              {takenLoans.map((loan) => {
                const s = computeLoanBalanceSummary(loan, repaidMap.get(loan.id) ?? 0);
                const c = loan.contactId ? contactMap.get(loan.contactId) : undefined;
                return (
                  <div key={loan.id} className="card stack-sm">
                    <div className="row-between">
                      <button
                        style={{ background: 'none', border: 'none', textAlign: 'left', padding: 0 }}
                        onClick={() => (c ? onSelectContact(c) : onSelectLoan(loan))}
                      >
                        <div style={{ fontWeight: 700 }}>{c?.name || 'Personal Lender'}</div>
                        <div className="muted">{loan.title}</div>
                      </button>
                      <div className="row-center">
                        <span className="pill pill-payable num">
                          <ArrowUpRight size={12} /> Remaining {formatINR(s.remainingWithInterestPaise, { decimals: false })}
                        </span>
                        {c && (
                          <button className="btn-icon" onClick={() => onOpenReminder(c, loan, loan.emiAmountPaise || s.remainingWithInterestPaise)}>
                            <MessageCircle size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill progress-fill-green" style={{ width: `${s.progressPct}%` }} />
                    </div>
                    <div className="row-between muted" onClick={() => onSelectLoan(loan)} style={{ cursor: 'pointer' }}>
                      <span>Paid {formatINR(s.paidPaise, { decimals: false })} • Due {formatShortDate(loan.nextDueDate)}</span>
                      <span className="num" style={{ color: 'var(--text)', fontWeight: 600 }}>
                        {formatINR(loan.emiAmountPaise || s.remainingWithInterestPaise, { decimals: false })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(ffFilter === 'All' || ffFilter === 'Given') && givenLoans.length > 0 && (
            <div className="stack-sm">
              <div className="label">Given Loans (You'll Receive)</div>
              {givenLoans.map((loan) => {
                const s = computeLoanBalanceSummary(loan, repaidMap.get(loan.id) ?? 0);
                const c = loan.contactId ? contactMap.get(loan.contactId) : undefined;
                return (
                  <div key={loan.id} className="card stack-sm">
                    <div className="row-between">
                      <button
                        style={{ background: 'none', border: 'none', textAlign: 'left', padding: 0 }}
                        onClick={() => (c ? onSelectContact(c) : onSelectLoan(loan))}
                      >
                        <div style={{ fontWeight: 700 }}>{c?.name || 'Borrower'}</div>
                        <div className="muted">{loan.title}</div>
                      </button>
                      <div className="row-center">
                        <span className="pill pill-receivable num">
                          <ArrowDownLeft size={12} /> Remaining {formatINR(s.remainingWithInterestPaise, { decimals: false })}
                        </span>
                        {c && (
                          <button className="btn-icon" onClick={() => onOpenReminder(c, loan, loan.emiAmountPaise || s.remainingWithInterestPaise)}>
                            <MessageCircle size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill progress-fill-green" style={{ width: `${s.progressPct}%` }} />
                    </div>
                    <div className="row-between muted" onClick={() => onSelectLoan(loan)} style={{ cursor: 'pointer' }}>
                      <span>Received {formatINR(s.paidPaise, { decimals: false })} • Due {formatShortDate(loan.nextDueDate)}</span>
                      <span className="num" style={{ color: 'var(--text)', fontWeight: 600 }}>
                        {formatINR(loan.emiAmountPaise || s.remainingWithInterestPaise, { decimals: false })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'strategy' && (
        <div className="stack-lg">
          <div className="card stack-md">
            <div className="row-between" style={{ flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: 17 }}>Snowball vs. Avalanche Comparison</h2>
                <p className="muted">Model how an extra monthly payment accelerates your debt-free date</p>
              </div>
              <div className="row-center" style={{ fontSize: 12.5 }}>
                <span className="muted">Exclude pass-through loans</span>
                <button
                  className={`toggle ${excludePassThrough ? 'on' : ''}`}
                  onClick={() => setExcludePassThrough((v) => !v)}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>

            <div className="field" style={{ maxWidth: 280 }}>
              <label>Extra Monthly Surplus to Apply (₹)</label>
              <input
                className="input num"
                type="number"
                min="0"
                step="500"
                value={extraMonthlyRupees}
                onChange={(e) => setExtraMonthlyRupees(e.target.value)}
              />
            </div>

            <div className="grid-2">
              <div className="card-subtle stack-sm">
                <div className="row-between">
                  <span style={{ fontWeight: 700 }}>Snowball Method</span>
                  <span className="pill pill-info">Smallest Balance First</span>
                </div>
                <div className="metric-lg num">{strategy.snowball.monthsToPayoff} months</div>
                <div className="muted num">
                  Est. total interest: <strong>{formatINR(strategy.snowball.totalInterestPaise, { decimals: false })}</strong>
                </div>
                <div className="muted">
                  Debt-free: {strategy.snowball.debtFreeDate ? formatShortDate(strategy.snowball.debtFreeDate) : '—'}
                </div>
              </div>

              <div className="card-subtle stack-sm">
                <div className="row-between">
                  <span style={{ fontWeight: 700 }}>Avalanche Method</span>
                  <span className="pill pill-receivable">Highest APR First</span>
                </div>
                <div className="metric-lg num">{strategy.avalanche.monthsToPayoff} months</div>
                <div className="muted num">
                  Est. total interest: <strong>{formatINR(strategy.avalanche.totalInterestPaise, { decimals: false })}</strong>
                </div>
                <div className="muted num">
                  Saves <strong>{formatINR(strategy.interestSavedByAvalanchePaise, { decimals: false })}</strong> vs Snowball
                  {strategy.monthsSavedByAvalanche > 0 ? ` (${strategy.monthsSavedByAvalanche} mo faster)` : ''}
                </div>
              </div>
            </div>

            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="month" stroke="var(--text-muted)" fontSize={11} />
                  <YAxis stroke="var(--text-muted)" fontSize={11} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <Tooltip
                    contentStyle={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 10,
                    }}
                    formatter={(val: unknown) => `₹${Number(val).toLocaleString('en-IN')}`}
                  />
                  <Area type="monotone" dataKey="Snowball" stroke="#7ab8f5" fill="rgba(122,184,245,0.14)" strokeWidth={2} />
                  <Area type="monotone" dataKey="Avalanche" stroke="#a7d97e" fill="rgba(167,217,126,0.16)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="banner banner-info stack-sm">
              <strong>Assumptions & Prepayment Notice</strong>
              {strategy.avalanche.assumptions.map((a, idx) => (
                <div key={idx} className="muted">• {a}</div>
              ))}
            </div>
          </div>

          <div className="grid-2">
            {([strategy.snowball, strategy.avalanche] as const).map((sim) => (
              <div key={sim.strategy} className="card stack-sm">
                <h3 style={{ fontSize: 15 }}>
                  {sim.strategy === 'snowball' ? 'Snowball' : 'Avalanche'} Payoff Order
                </h3>
                {sim.payoffOrder.map((p, idx) => (
                  <div key={p.loanId} className="row-between" style={{ fontSize: 12.5 }}>
                    <span>
                      {idx + 1}. <strong>{p.title}</strong> ({p.lender})
                    </span>
                    <span className="pill pill-neutral num">Month {p.monthCleared}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'calculator' && (
        <div className="card stack-lg">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div className="row-center">
              <Calculator size={18} className="text-accent" />
              <h2 style={{ fontSize: 17 }}>Interactive Loan & EMI Calculator</h2>
            </div>
            <button className="btn btn-primary" onClick={handleSaveFromCalc}>
              Save to Bank Loans
            </button>
          </div>

          <div className="grid-3">
            <div className="field">
              <label>Loan Label</label>
              <input className="input" value={calcTitle} onChange={(e) => setCalcTitle(e.target.value)} />
            </div>
            <div className="field">
              <label>Principal Amount (₹)</label>
              <input className="input num" type="number" value={calcPrincipal} onChange={(e) => setCalcPrincipal(e.target.value)} />
            </div>
            <div className="field">
              <label>Annual Interest Rate (%)</label>
              <input className="input num" type="number" step="0.05" value={calcRate} onChange={(e) => setCalcRate(e.target.value)} />
            </div>
            <div className="field">
              <label>Tenure</label>
              <input className="input num" type="number" min="1" value={calcTenure} onChange={(e) => setCalcTenure(e.target.value)} />
            </div>
            <div className="field">
              <label>Tenure Unit</label>
              <select className="select" value={calcUnit} onChange={(e) => setCalcUnit(e.target.value as 'years' | 'months')}>
                <option value="years">Years</option>
                <option value="months">Months</option>
              </select>
            </div>
            <div className="field">
              <label>Processing Fee (₹)</label>
              <input className="input num" type="number" min="0" value={calcFee} onChange={(e) => setCalcFee(e.target.value)} />
            </div>
          </div>

          <div className="row-wrap">
            {(
              [
                ['reducing', 'Reducing Balance'],
                ['flat', 'Flat Rate'],
                ['none', 'Interest-Free (0%)'],
              ] as [InterestType, string][]
            ).map(([t, label]) => (
              <button key={t} className={`chip ${calcType === t ? 'active' : ''}`} onClick={() => setCalcType(t)}>
                {label}
              </button>
            ))}
          </div>

          <div className="grid-4">
            <div className="card-subtle">
              <div className="muted">Monthly EMI</div>
              <div className="metric-md num text-accent">{formatINR(emiResult.emiPaise, { decimals: false })}</div>
            </div>
            <div className="card-subtle">
              <div className="muted">Total Interest</div>
              <div className="metric-md num">{formatINR(emiResult.totalInterestPaise, { decimals: false })}</div>
            </div>
            <div className="card-subtle">
              <div className="muted">Total Repayment</div>
              <div className="metric-md num">{formatINR(emiResult.totalRepaymentPaise, { decimals: false })}</div>
            </div>
            <div className="card-subtle">
              <div className="muted">Effective APR (incl. fee)</div>
              <div className="metric-md num">{emiResult.effectiveAprPct}%</div>
            </div>
          </div>

          <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th className="num">Month</th>
                  <th className="num">Opening</th>
                  <th className="num">EMI</th>
                  <th className="num">Principal</th>
                  <th className="num">Interest</th>
                  <th className="num">Closing</th>
                </tr>
              </thead>
              <tbody>
                {emiResult.schedule.map((row) => (
                  <tr key={row.month}>
                    <td className="num">{row.month}</td>
                    <td className="num">{formatINR(row.openingBalancePaise, { decimals: false })}</td>
                    <td className="num">{formatINR(row.emiPaise, { decimals: false })}</td>
                    <td className="num">{formatINR(row.principalPaise, { decimals: false })}</td>
                    <td className="num">{formatINR(row.interestPaise, { decimals: false })}</td>
                    <td className="num">{formatINR(row.closingBalancePaise, { decimals: false })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
