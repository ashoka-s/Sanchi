import React, { useState } from 'react';
import { X } from 'lucide-react';
import type {
  CategoryRule,
  Contact,
  ExpenseKind,
  InterestType,
  Loan,
  LoanCategory,
  LoanKind,
  PaymentMethod,
  RepaymentFrequency,
} from '../types/finance';
import { calculateEMI } from '../engines/emi';
import { autoCategorizeExpense, DEFAULT_EXPENSE_CATEGORIES } from '../engines/expenses';
import { addMonthsISO, formatINR, rupeesToPaise, todayISO } from '../engines/money';

type AddMode = 'expense' | 'loan' | 'repayment' | 'contact';

interface QuickAddModalProps {
  open: boolean;
  initialMode?: AddMode;
  onClose: () => void;
  contacts: Contact[];
  loans: Loan[];
  categoryRules: CategoryRule[];
  customCategories: string[];
  onAddContact: (c: Omit<Contact, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Contact>;
  onAddLoan: (l: Omit<Loan, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Loan>;
  onAddRepayment: (input: {
    loanId: string;
    amountPaise: number;
    date: string;
    method: PaymentMethod;
    utrRef?: string;
    note?: string;
    advanceDueDate?: boolean;
    allowDuplicate?: boolean;
  }) => Promise<{ ok: true } | { ok: false; reason: 'duplicate_match' | 'invalid' }>;
  onAddExpense: (e: {
    title: string;
    description?: string;
    amountPaise: number;
    kind: ExpenseKind;
    category: string;
    autoCategorized?: boolean;
    frequency?: RepaymentFrequency;
    date: string;
    nextDueDate?: string;
    method: PaymentMethod;
    isPaid: boolean;
    notes?: string;
  }) => Promise<unknown>;
  onToast: (msg: string) => void;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  open,
  initialMode = 'expense',
  onClose,
  contacts,
  loans,
  categoryRules,
  customCategories,
  onAddContact,
  onAddLoan,
  onAddRepayment,
  onAddExpense,
  onToast,
}) => {
  const [mode, setMode] = useState<AddMode>(initialMode);

  // Expense state
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expKind, setExpKind] = useState<ExpenseKind>('variable');
  const [expCategory, setExpCategory] = useState('');
  const [expDate, setExpDate] = useState(todayISO());
  const [expFreq, setExpFreq] = useState<RepaymentFrequency>('monthly');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('UPI');
  const [expNotes, setExpNotes] = useState('');

  // Loan state
  const [loanKind, setLoanKind] = useState<LoanKind>('bank');
  const [loanTitle, setLoanTitle] = useState('');
  const [loanCategory, setLoanCategory] = useState<LoanCategory>('Personal Loan');
  const [loanLender, setLoanLender] = useState('');
  const [loanContactId, setLoanContactId] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [loanRate, setLoanRate] = useState('12');
  const [loanInterestType, setLoanInterestType] = useState<InterestType>('reducing');
  const [loanTenure, setLoanTenure] = useState('24');
  const [loanFreq, setLoanFreq] = useState<RepaymentFrequency>('monthly');
  const [loanStartDate, setLoanStartDate] = useState(todayISO());
  const [loanPassThrough, setLoanPassThrough] = useState(false);

  // Repayment state
  const activeLoans = loans.filter((l) => l.status === 'active');
  const [repLoanId, setRepLoanId] = useState(activeLoans[0]?.id ?? '');
  const [repAmount, setRepAmount] = useState('');
  const [repDate, setRepDate] = useState(todayISO());
  const [repMethod, setRepMethod] = useState<PaymentMethod>('UPI');
  const [repUtr, setRepUtr] = useState('');
  const [repNote, setRepNote] = useState('');
  const [repAdvance, setRepAdvance] = useState(true);
  const [dupWarning, setDupWarning] = useState(false);

  // Contact state
  const [cntName, setCntName] = useState('');
  const [cntPhone, setCntPhone] = useState('');
  const [cntUpi, setCntUpi] = useState('');
  const [cntRel, setCntRel] = useState('Friend');
  const [cntNotes, setCntNotes] = useState('');

  if (!open) return null;

  const allCategories = Array.from(new Set([...DEFAULT_EXPENSE_CATEGORIES, ...customCategories]));
  const autoPreview = autoCategorizeExpense(expTitle, expNotes, categoryRules);

  const principalPaise = rupeesToPaise(loanPrincipal);
  const rateNum = Number(loanRate) || 0;
  const tenureNum = Math.max(1, Number(loanTenure) || 1);
  const calc =
    principalPaise > 0 && loanFreq !== 'lump_sum'
      ? calculateEMI({
          principalPaise,
          annualRatePct: loanKind === 'bank' || loanInterestType !== 'none' ? rateNum : 0,
          tenureMonths: tenureNum,
          interestType: loanInterestType,
        })
      : null;

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountPaise = rupeesToPaise(expAmount);
    if (!expTitle.trim() || amountPaise <= 0) return;
    const chosenCat = expCategory || autoPreview.category;
    await onAddExpense({
      title: expTitle.trim(),
      amountPaise,
      kind: expKind,
      category: chosenCat,
      autoCategorized: !expCategory && autoPreview.autoCategorized,
      frequency: expKind === 'recurring' ? expFreq : undefined,
      date: expDate,
      nextDueDate: expKind === 'recurring' ? addMonthsISO(expDate, expFreq === 'quarterly' ? 3 : 1) : undefined,
      method: expMethod,
      isPaid: true,
      notes: expNotes.trim() || undefined,
    });
    onToast(`Logged expense "${expTitle.trim()}" (${chosenCat})`);
    setExpTitle('');
    setExpAmount('');
    setExpCategory('');
    setExpNotes('');
    onClose();
  };

  const handleSaveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loanTitle.trim() || principalPaise <= 0) return;
    const effectiveRate = loanInterestType === 'none' ? 0 : rateNum;
    const emiPaise = loanFreq === 'lump_sum' ? principalPaise : (calc?.emiPaise ?? Math.round(principalPaise / tenureNum));
    const totalScheduled =
      loanFreq === 'lump_sum' ? principalPaise : (calc?.totalRepaymentPaise ?? principalPaise);
    await onAddLoan({
      kind: loanKind,
      title: loanTitle.trim(),
      category: loanKind === 'bank' ? loanCategory : 'Friends & Family',
      lender: loanKind === 'bank' ? loanLender.trim() || 'Bank' : undefined,
      contactId: loanContactId || undefined,
      principalPaise,
      annualRatePct: loanInterestType === 'none' ? 0 : effectiveRate,
      interestType: loanInterestType,
      tenureMonths: tenureNum,
      processingFeePaise: 0,
      emiAmountPaise: emiPaise,
      totalScheduledPaise: totalScheduled,
      frequency: loanFreq,
      startDate: loanStartDate,
      nextDueDate: addMonthsISO(loanStartDate, loanFreq === 'lump_sum' ? tenureNum : 1),
      dueDayOfMonth: Number(loanStartDate.slice(8, 10)) || 1,
      status: 'active',
      isPassThrough: loanKind === 'bank' && loanPassThrough,
      reminderDaysBefore: 2,
      deletedAt: null,
    });
    onToast(`Added loan "${loanTitle.trim()}"`);
    setLoanTitle('');
    setLoanPrincipal('');
    setLoanLender('');
    setLoanPassThrough(false);
    onClose();
  };

  const handleSaveRepayment = async (e: React.FormEvent, allowDuplicate = false) => {
    e.preventDefault();
    const targetId = repLoanId || activeLoans[0]?.id;
    const amt = rupeesToPaise(repAmount);
    if (!targetId || amt <= 0) return;
    const res = await onAddRepayment({
      loanId: targetId,
      amountPaise: amt,
      date: repDate,
      method: repMethod,
      utrRef: repUtr.trim() || undefined,
      note: repNote.trim() || undefined,
      advanceDueDate: repAdvance,
      allowDuplicate,
    });
    if (!res.ok && res.reason === 'duplicate_match') {
      setDupWarning(true);
      return;
    }
    setDupWarning(false);
    onToast('Repayment recorded & added to audit log');
    setRepAmount('');
    setRepUtr('');
    setRepNote('');
    onClose();
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cntName.trim()) return;
    await onAddContact({
      name: cntName.trim(),
      phone: cntPhone.trim() || undefined,
      upiId: cntUpi.trim() || undefined,
      relationship: cntRel.trim() || undefined,
      isFavorite: false,
      notes: cntNotes.trim() || undefined,
      deletedAt: null,
    });
    onToast(`Added contact "${cntName.trim()}"`);
    setCntName('');
    setCntPhone('');
    setCntUpi('');
    setCntNotes('');
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel stack-md" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Quick Add</h3>
          <button className="btn-icon" onClick={onClose} aria-label="Close quick add">
            <X size={18} />
          </button>
        </div>

        <div className="chip-row">
          {(
            [
              ['expense', 'Expense'],
              ['repayment', 'Repayment'],
              ['loan', 'Loan'],
              ['contact', 'Contact'],
            ] as [AddMode, string][]
          ).map(([id, label]) => (
            <button key={id} className={`chip ${mode === id ? 'active' : ''}`} onClick={() => setMode(id)}>
              {label}
            </button>
          ))}
        </div>

        {mode === 'expense' && (
          <form onSubmit={handleSaveExpense} className="stack-md">
            <div className="grid-2">
              <div className="field">
                <label>Title</label>
                <input
                  className="input"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="e.g. Swiggy Dinner or House Rent"
                />
              </div>
              <div className="field">
                <label>Amount (₹)</label>
                <input
                  className="input num"
                  required
                  type="number"
                  step="0.01"
                  min="1"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="1000"
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Type</label>
                <select className="select" value={expKind} onChange={(e) => setExpKind(e.target.value as ExpenseKind)}>
                  <option value="variable">Variable (daily spend)</option>
                  <option value="recurring">Recurring commitment</option>
                </select>
              </div>
              <div className="field">
                <label>
                  Category {expTitle && !expCategory && autoPreview.autoCategorized ? `(Auto: ${autoPreview.category})` : ''}
                </label>
                <select className="select" value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                  <option value="">Auto ({autoPreview.category})</option>
                  {allCategories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid-3">
              <div className="field">
                <label>Date</label>
                <input className="input" type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} />
              </div>
              <div className="field">
                <label>Method</label>
                <select className="select" value={expMethod} onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Auto-Debit">Auto-Debit</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
              {expKind === 'recurring' && (
                <div className="field">
                  <label>Frequency</label>
                  <select className="select" value={expFreq} onChange={(e) => setExpFreq(e.target.value as RepaymentFrequency)}>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annual</option>
                  </select>
                </div>
              )}
            </div>

            <div className="field">
              <label>Notes (optional)</label>
              <input className="input" value={expNotes} onChange={(e) => setExpNotes(e.target.value)} placeholder="Optional memo" />
            </div>

            <button type="submit" className="btn btn-primary">Save Expense</button>
          </form>
        )}

        {mode === 'repayment' && (
          <form onSubmit={(e) => handleSaveRepayment(e, false)} className="stack-md">
            <div className="field">
              <label>Select Loan</label>
              <select className="select" value={repLoanId || activeLoans[0]?.id || ''} onChange={(e) => { setRepLoanId(e.target.value); setDupWarning(false); }}>
                {activeLoans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title} ({l.kind === 'personal_given' ? 'Receivable' : l.lender || 'Payable'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Amount (₹)</label>
                <input
                  className="input num"
                  required
                  type="number"
                  step="0.01"
                  min="1"
                  value={repAmount}
                  onChange={(e) => { setRepAmount(e.target.value); setDupWarning(false); }}
                  placeholder="10000"
                />
              </div>
              <div className="field">
                <label>Date</label>
                <input className="input" type="date" value={repDate} onChange={(e) => { setRepDate(e.target.value); setDupWarning(false); }} />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Method</label>
                <select className="select" value={repMethod} onChange={(e) => setRepMethod(e.target.value as PaymentMethod)}>
                  <option value="UPI">UPI</option>
                  <option value="Auto-Debit">Auto-Debit</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                </select>
              </div>
              <div className="field">
                <label>UTR / Receipt Ref (optional)</label>
                <input className="input" value={repUtr} onChange={(e) => setRepUtr(e.target.value)} placeholder="UPI/NEFT reference" />
              </div>
            </div>

            <label className="row-center" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <input type="checkbox" checked={repAdvance} onChange={(e) => setRepAdvance(e.target.checked)} />
              Advance next due date automatically
            </label>

            {dupWarning && (
              <div className="banner banner-warning stack-sm">
                <strong>Possible duplicate repayment detected</strong>
                <span>An identical amount and date already exist for this loan.</span>
                <button type="button" className="btn btn-secondary" onClick={(e) => handleSaveRepayment(e, true)}>
                  Save Anyway
                </button>
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={activeLoans.length === 0}>
              Record Repayment
            </button>
          </form>
        )}

        {mode === 'loan' && (
          <form onSubmit={handleSaveLoan} className="stack-md">
            <div className="chip-row">
              {(
                [
                  ['bank', 'Bank Loan'],
                  ['personal_taken', 'Borrowed (F&F)'],
                  ['personal_given', 'Lent (F&F)'],
                ] as [LoanKind, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={`chip ${loanKind === k ? 'active' : ''}`}
                  onClick={() => {
                    setLoanKind(k);
                    if (k !== 'bank') setLoanInterestType('none');
                    else setLoanInterestType('reducing');
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Loan Title</label>
                <input className="input" required value={loanTitle} onChange={(e) => setLoanTitle(e.target.value)} placeholder="e.g. Home Renovation Loan" />
              </div>
              {loanKind === 'bank' ? (
                <div className="field">
                  <label>Lender / Bank</label>
                  <input className="input" value={loanLender} onChange={(e) => setLoanLender(e.target.value)} placeholder="e.g. HDFC Bank" />
                </div>
              ) : (
                <div className="field">
                  <label>Contact</label>
                  <select className="select" value={loanContactId} onChange={(e) => setLoanContactId(e.target.value)}>
                    <option value="">Select contact (optional)</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid-3">
              <div className="field">
                <label>Principal (₹)</label>
                <input className="input num" required type="number" min="1" value={loanPrincipal} onChange={(e) => setLoanPrincipal(e.target.value)} placeholder="200000" />
              </div>
              <div className="field">
                <label>Interest Type</label>
                <select className="select" value={loanInterestType} onChange={(e) => setLoanInterestType(e.target.value as InterestType)}>
                  <option value="none">Interest-Free</option>
                  <option value="reducing">Reducing APR</option>
                  <option value="flat">Flat Rate</option>
                </select>
              </div>
              <div className="field">
                <label>Annual Rate (%)</label>
                <input
                  className="input num"
                  type="number"
                  step="0.05"
                  min="0"
                  disabled={loanInterestType === 'none'}
                  value={loanInterestType === 'none' ? '0' : loanRate}
                  onChange={(e) => setLoanRate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid-3">
              <div className="field">
                <label>Frequency</label>
                <select className="select" value={loanFreq} onChange={(e) => setLoanFreq(e.target.value as RepaymentFrequency)}>
                  <option value="monthly">Monthly EMI</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="lump_sum">Lump Sum</option>
                </select>
              </div>
              <div className="field">
                <label>Tenure (months)</label>
                <input className="input num" type="number" min="1" value={loanTenure} onChange={(e) => setLoanTenure(e.target.value)} />
              </div>
              <div className="field">
                <label>Start Date</label>
                <input className="input" type="date" value={loanStartDate} onChange={(e) => setLoanStartDate(e.target.value)} />
              </div>
            </div>

            {loanKind === 'bank' && (
              <div className="grid-2">
                <div className="field">
                  <label>Category</label>
                  <select className="select" value={loanCategory} onChange={(e) => setLoanCategory(e.target.value as LoanCategory)}>
                    <option value="Personal Loan">Personal Loan</option>
                    <option value="Home Loan">Home Loan</option>
                    <option value="Auto Loan">Auto Loan</option>
                    <option value="Education Loan">Education Loan</option>
                    <option value="Credit Card EMI">Credit Card EMI</option>
                    <option value="Gold Loan">Gold Loan</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <label className="row-center" style={{ fontSize: 12.5, paddingTop: 22 }}>
                  <input type="checkbox" checked={loanPassThrough} onChange={(e) => setLoanPassThrough(e.target.checked)} />
                  Pass-through loan (taken on behalf of someone else)
                </label>
              </div>
            )}

            {calc && (
              <div className="card-subtle row-between">
                <span className="muted">Estimated EMI / Total</span>
                <span className="num" style={{ fontWeight: 700 }}>
                  {formatINR(calc.emiPaise, { decimals: false })}/mo • Total {formatINR(calc.totalRepaymentPaise, { decimals: false })}
                </span>
              </div>
            )}

            <button type="submit" className="btn btn-primary">Save Loan</button>
          </form>
        )}

        {mode === 'contact' && (
          <form onSubmit={handleSaveContact} className="stack-md">
            <div className="grid-2">
              <div className="field">
                <label>Full Name</label>
                <input className="input" required value={cntName} onChange={(e) => setCntName(e.target.value)} placeholder="e.g. Ananya Verma" />
              </div>
              <div className="field">
                <label>Relationship</label>
                <input className="input" value={cntRel} onChange={(e) => setCntRel(e.target.value)} placeholder="Friend / Family / Colleague" />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Phone (optional, used only for wa.me links)</label>
                <input className="input" value={cntPhone} onChange={(e) => setCntPhone(e.target.value)} placeholder="+91 90000 00000" />
              </div>
              <div className="field">
                <label>UPI ID (optional)</label>
                <input className="input" value={cntUpi} onChange={(e) => setCntUpi(e.target.value)} placeholder="name@okaxis" />
              </div>
            </div>
            <div className="field">
              <label>Notes</label>
              <input className="input" value={cntNotes} onChange={(e) => setCntNotes(e.target.value)} placeholder="Optional note" />
            </div>
            <button type="submit" className="btn btn-primary">Add Contact</button>
          </form>
        )}
      </div>
    </div>
  );
};
