import React, { useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  MessageCircle,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { Contact, Loan, PaymentMethod, Repayment } from '../types/finance';
import { computeLoanBalanceSummary } from '../engines/debt';
import { downloadIcsFile, generateIcsCalendarEvent } from '../engines/calendar';
import { formatINR, formatShortDate, rupeesToPaise, todayISO } from '../engines/money';

interface LoanDetailDrawerProps {
  loan: Loan | null;
  contacts: Contact[];
  repayments: Repayment[];
  onClose: () => void;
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
  onReverseRepayment: (id: string, reason: string) => Promise<void>;
  onCloseLoan: (id: string, note: string, status: 'closed' | 'settled') => Promise<void>;
  onReopenLoan: (id: string) => Promise<void>;
  onDeleteLoan: (id: string) => Promise<void>;
  onOpenReminder: (contact: Contact, loan: Loan, amountPaise: number) => void;
  onToast: (msg: string) => void;
}

export const LoanDetailDrawer: React.FC<LoanDetailDrawerProps> = ({
  loan,
  contacts,
  repayments,
  onClose,
  onAddRepayment,
  onReverseRepayment,
  onCloseLoan,
  onReopenLoan,
  onDeleteLoan,
  onOpenReminder,
  onToast,
}) => {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [utr, setUtr] = useState('');
  const [note, setNote] = useState('');
  const [dupWarn, setDupWarn] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!loan) return null;

  const loanRepayments = repayments
    .filter((r) => !r.deletedAt && r.loanId === loan.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const totalPaid = loanRepayments.reduce((s, r) => s + r.amountPaise, 0);
  const summary = computeLoanBalanceSummary(loan, Math.max(0, totalPaid));
  const contact = loan.contactId ? contacts.find((c) => c.id === loan.contactId) : undefined;

  const submitRepayment = async (allowDuplicate = false) => {
    const paise = rupeesToPaise(amount || String((loan.emiAmountPaise || summary.remainingWithInterestPaise) / 100));
    if (paise <= 0) return;
    const res = await onAddRepayment({
      loanId: loan.id,
      amountPaise: paise,
      date,
      method,
      utrRef: utr.trim() || undefined,
      note: note.trim() || undefined,
      advanceDueDate: true,
      allowDuplicate,
    });
    if (!res.ok && res.reason === 'duplicate_match') {
      setDupWarn(true);
      return;
    }
    setDupWarn(false);
    setAmount('');
    setUtr('');
    setNote('');
    onToast('Repayment recorded!');
  };

  const handleIcs = () => {
    const dueAmt = loan.emiAmountPaise || summary.remainingWithInterestPaise;
    const ics = generateIcsCalendarEvent({
      title: loan.title,
      description: `${loan.lender || contact?.name || 'Sanchi Loan'} — next payment due.`,
      dateISO: loan.nextDueDate || todayISO(),
      amountLabel: formatINR(dueAmt, { decimals: false }),
    });
    downloadIcsFile(`sanchi-${loan.title.toLowerCase().replace(/\s+/g, '-')}`, ics);
    onToast('.ics calendar reminder downloaded!');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel stack-md" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <div>
            <div className="row-wrap">
              <h3>{loan.title}</h3>
              {loan.isPassThrough && <span className="pill pill-info">Pass-Through</span>}
              {loan.status !== 'active' && <span className="pill pill-receivable">{loan.status.toUpperCase()}</span>}
            </div>
            <p className="muted">
              {loan.lender || contact?.name || loan.category} •{' '}
              {loan.annualRatePct ? `${loan.annualRatePct}% APR (${loan.interestType})` : 'Interest-free / Rate not set'}
            </p>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close loan detail">
            <X size={18} />
          </button>
        </div>

        <div className="card-subtle stack-sm">
          <div className="grid-3">
            <div>
              <div className="label">Paid / Settled</div>
              <div className="metric-md num text-receivable">{formatINR(summary.paidPaise, { decimals: false })}</div>
            </div>
            <div>
              <div className="label">Remaining</div>
              <div className="metric-md num">{formatINR(summary.remainingWithInterestPaise, { decimals: false })}</div>
            </div>
            <div>
              <div className="label">Next Due</div>
              <div className="metric-md num">{loan.status === 'active' ? formatShortDate(loan.nextDueDate) : 'Closed'}</div>
            </div>
          </div>
          <div className="progress-track">
            <div className="progress-fill progress-fill-green" style={{ width: `${summary.progressPct}%` }} />
          </div>
          <div className="row-between muted">
            <span>{summary.progressPct}% completed</span>
            <span>Principal: {formatINR(loan.principalPaise, { decimals: false })}</span>
          </div>
        </div>

        {loan.prepaymentFeeNote && (
          <div className="banner banner-info">
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{loan.prepaymentFeeNote}</span>
          </div>
        )}

        <div className="row-wrap">
          {contact && loan.status === 'active' && (
            <button
              className="btn btn-secondary"
              onClick={() => onOpenReminder(contact, loan, loan.emiAmountPaise || summary.remainingWithInterestPaise)}
            >
              <MessageCircle size={15} /> Remind ({contact.name})
            </button>
          )}
          {loan.status === 'active' && (
            <button className="btn btn-secondary" onClick={handleIcs}>
              <CalendarPlus size={15} /> .ics Alert
            </button>
          )}
          {loan.status === 'active' ? (
            <button className="btn btn-secondary" onClick={() => setConfirmClose((v) => !v)}>
              <CheckCircle2 size={15} /> Close Loan
            </button>
          ) : (
            <button className="btn btn-secondary" onClick={() => onReopenLoan(loan.id)}>
              <RotateCcw size={15} /> Reopen
            </button>
          )}
          <button className="btn btn-danger" onClick={() => setConfirmDelete((v) => !v)}>
            <Trash2 size={15} /> Archive
          </button>
        </div>

        {confirmClose && (
          <div className="banner banner-warning stack-sm">
            <strong>Confirm loan closure?</strong>
            <span className="muted">Remaining records stay intact in your audit history.</span>
            <div className="row-wrap">
              <button
                className="btn btn-primary"
                onClick={async () => {
                  await onCloseLoan(loan.id, 'Marked closed by user', 'closed');
                  setConfirmClose(false);
                  onToast('Loan closed & logged!');
                }}
              >
                Confirm Close
              </button>
              <button className="btn btn-ghost" onClick={() => setConfirmClose(false)}>Cancel</button>
            </div>
          </div>
        )}

        {confirmDelete && (
          <div className="banner banner-danger stack-sm">
            <strong>Archive "{loan.title}"?</strong>
            <span className="muted">Archived loans are hidden from active totals but preserved in your audit log.</span>
            <div className="row-wrap">
              <button
                className="btn btn-danger"
                onClick={async () => {
                  await onDeleteLoan(loan.id);
                  onToast('Loan archived');
                  onClose();
                }}
              >
                Yes, Archive
              </button>
              <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
            </div>
          </div>
        )}

        {loan.status === 'active' && (
          <div className="card-subtle stack-sm">
            <div style={{ fontWeight: 600 }}>Record Partial / EMI Repayment</div>
            <div className="grid-3">
              <div className="field">
                <label>Amount (₹)</label>
                <input
                  className="input num"
                  type="number"
                  min="1"
                  placeholder={String(Math.round((loan.emiAmountPaise || summary.remainingWithInterestPaise) / 100))}
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); setDupWarn(false); }}
                />
              </div>
              <div className="field">
                <label>Date</label>
                <input className="input" type="date" value={date} onChange={(e) => { setDate(e.target.value); setDupWarn(false); }} />
              </div>
              <div className="field">
                <label>Method</label>
                <select className="select" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                  <option value="UPI">UPI</option>
                  <option value="Auto-Debit">Auto-Debit</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
            </div>
            <div className="grid-2">
              <input className="input" placeholder="UTR / Receipt # (optional)" value={utr} onChange={(e) => setUtr(e.target.value)} />
              <input className="input" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {dupWarn && (
              <div className="banner banner-warning row-between">
                <span>Duplicate match on this date & amount.</span>
                <button className="btn btn-secondary" onClick={() => submitRepayment(true)}>Save Anyway</button>
              </div>
            )}
            <button className="btn btn-primary" onClick={() => submitRepayment(false)}>
              Add Repayment
            </button>
          </div>
        )}

        <div className="stack-sm">
          <div className="row-between">
            <span style={{ fontWeight: 600 }}>Immutable Repayment History ({loanRepayments.length})</span>
            <span className="muted">Edits use explicit reversals</span>
          </div>
          {loanRepayments.length === 0 ? (
            <p className="muted">No repayments logged yet.</p>
          ) : (
            <div className="stack-sm">
              {loanRepayments.map((rep) => (
                <div key={rep.id} className="card-subtle row-between">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      {rep.isReversal ? 'Reversal Entry' : rep.setOffPairId ? 'Mutual Set-Off' : rep.method}
                      {rep.utrRef && <span className="muted"> • {rep.utrRef}</span>}
                    </div>
                    <div className="muted">
                      {formatShortDate(rep.date)}
                      {rep.note ? ` • ${rep.note}` : ''}
                    </div>
                  </div>
                  <div className="row-center">
                    <span className={`num ${rep.amountPaise < 0 ? 'text-danger' : 'text-receivable'}`} style={{ fontWeight: 700 }}>
                      {formatINR(rep.amountPaise, { decimals: false, showPlus: true })}
                    </span>
                    {!rep.isReversal && (
                      <button
                        className="btn-icon"
                        title="Reverse this entry (audit-safe)"
                        onClick={async () => {
                          await onReverseRepayment(rep.id, 'User reversed entry from loan detail');
                          onToast('Added reversal adjustment entry');
                        }}
                      >
                        <Undo2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
