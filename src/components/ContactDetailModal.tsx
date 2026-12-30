import React, { useState } from 'react';
import { ArrowLeftRight, FileDown, MessageCircle, Star, X } from 'lucide-react';
import type { Contact, Loan, Repayment } from '../types/finance';
import { getActiveRepaidByLoan } from '../engines/debt';
import { exportContactStatementPdf } from '../engines/reports';
import { formatINR, formatShortDate, rupeesToPaise } from '../engines/money';

interface ContactDetailModalProps {
  contact: Contact | null;
  loans: Loan[];
  repayments: Repayment[];
  onClose: () => void;
  onToggleFavorite: (contact: Contact) => Promise<void>;
  onRecordSetOff: (takenLoanId: string, givenLoanId: string, amountPaise: number, note: string) => Promise<void>;
  onSelectLoan: (loan: Loan) => void;
  onOpenReminder: (contact: Contact, loan: Loan, amountPaise: number) => void;
  onToast: (msg: string) => void;
}

export const ContactDetailModal: React.FC<ContactDetailModalProps> = ({
  contact,
  loans,
  repayments,
  onClose,
  onToggleFavorite,
  onRecordSetOff,
  onSelectLoan,
  onOpenReminder,
  onToast,
}) => {
  const [setOffOpen, setSetOffOpen] = useState(false);
  const [setOffAmt, setSetOffAmt] = useState('');
  const [setOffNote, setSetOffNote] = useState('Mutual balance set-off');

  if (!contact) return null;

  const repaidMap = getActiveRepaidByLoan(repayments);
  const cLoans = loans.filter((l) => !l.deletedAt && l.contactId === contact.id);
  const takenLoans = cLoans.filter((l) => l.kind === 'personal_taken');
  const givenLoans = cLoans.filter((l) => l.kind === 'personal_given');
  const passThroughLoans = cLoans.filter((l) => l.kind === 'bank' && l.isPassThrough);

  const totalBorrowed = takenLoans.reduce((s, l) => s + Math.max(l.totalScheduledPaise || 0, l.principalPaise), 0);
  const totalRepaid = takenLoans.reduce((s, l) => s + (repaidMap.get(l.id) ?? 0), 0);
  const youOwe = Math.max(0, totalBorrowed - totalRepaid);

  const totalLent = givenLoans.reduce((s, l) => s + Math.max(l.totalScheduledPaise || 0, l.principalPaise), 0);
  const totalReceived = givenLoans.reduce((s, l) => s + (repaidMap.get(l.id) ?? 0), 0);
  const owesYou = Math.max(0, totalLent - totalReceived);

  // Positive = contact owes you net; Negative = you owe contact net
  const netBalance = owesYou - youOwe;

  const canSetOff = takenLoans.some((l) => l.status === 'active') && givenLoans.some((l) => l.status === 'active');

  const activeTakenId = takenLoans.find((l) => l.status === 'active')?.id ?? '';
  const activeGivenId = givenLoans.find((l) => l.status === 'active')?.id ?? '';

  const initials = contact.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel stack-md" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <div className="row-center">
            <div className="avatar-circle avatar-circle-accent">{initials}</div>
            <div>
              <div className="row-center">
                <h3>{contact.name}</h3>
                <button
                  className="btn-icon"
                  style={{ width: 28, height: 28 }}
                  onClick={() => onToggleFavorite(contact)}
                  title={contact.isFavorite ? 'Remove favorite' : 'Mark favorite'}
                >
                  <Star size={15} fill={contact.isFavorite ? '#e6b85c' : 'none'} color={contact.isFavorite ? '#e6b85c' : 'currentColor'} />
                </button>
              </div>
              <p className="muted">
                {contact.relationship || 'Contact'}
                {contact.phone ? ` • ${contact.phone}` : ''}
                {contact.upiId ? ` • ${contact.upiId}` : ''}
              </p>
            </div>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close contact detail">
            <X size={18} />
          </button>
        </div>

        {/* Person-wise Summary + Net Position */}
        <div className="card-subtle stack-sm">
          <div className="row-between">
            <span className="label">Net Bilateral Position</span>
            <span className={`metric-md num ${netBalance >= 0 ? 'text-receivable' : 'text-payable'}`}>
              {netBalance === 0
                ? 'Settled (₹0)'
                : netBalance > 0
                  ? `Owes you ${formatINR(netBalance, { decimals: false })}`
                  : `You owe ${formatINR(Math.abs(netBalance), { decimals: false })}`}
            </span>
          </div>
          <div className="grid-4">
            <div>
              <div className="muted">Total Borrowed</div>
              <div className="num" style={{ fontWeight: 600 }}>{formatINR(totalBorrowed, { decimals: false })}</div>
            </div>
            <div>
              <div className="muted">Total Repaid</div>
              <div className="num" style={{ fontWeight: 600 }}>{formatINR(totalRepaid, { decimals: false })}</div>
            </div>
            <div>
              <div className="muted">Total Lent</div>
              <div className="num" style={{ fontWeight: 600 }}>{formatINR(totalLent, { decimals: false })}</div>
            </div>
            <div>
              <div className="muted">Total Received</div>
              <div className="num" style={{ fontWeight: 600 }}>{formatINR(totalReceived, { decimals: false })}</div>
            </div>
          </div>
        </div>

        <div className="row-wrap">
          <button
            className="btn btn-secondary"
            onClick={() => {
              exportContactStatementPdf(contact, loans, repayments);
              onToast(`Exported PDF statement for ${contact.name}`);
            }}
          >
            <FileDown size={15} /> Export PDF Statement
          </button>
          {canSetOff && (
            <button className="btn btn-secondary" onClick={() => setSetOffOpen((v) => !v)}>
              <ArrowLeftRight size={15} /> Mutual Set-Off
            </button>
          )}
        </div>

        {setOffOpen && (
          <div className="card-subtle stack-sm">
            <div style={{ fontWeight: 600 }}>Record Bilateral Mutual Set-Off</div>
            <p className="muted">
              Creates paired adjustment entries across both Taken & Given loans (preserves full audit trail, never deletes history).
            </p>
            <div className="grid-2">
              <input
                className="input num"
                type="number"
                placeholder={`Suggested max: ₹${Math.round(Math.min(youOwe, owesYou) / 100)}`}
                value={setOffAmt}
                onChange={(e) => setSetOffAmt(e.target.value)}
              />
              <input className="input" value={setOffNote} onChange={(e) => setSetOffNote(e.target.value)} />
            </div>
            <button
              className="btn btn-primary"
              onClick={async () => {
                const amt = rupeesToPaise(setOffAmt);
                if (amt <= 0 || !activeTakenId || !activeGivenId) return;
                await onRecordSetOff(activeTakenId, activeGivenId, amt, setOffNote);
                setSetOffOpen(false);
                setSetOffAmt('');
                onToast('Mutual set-off recorded across both loans!');
              }}
            >
              Confirm Paired Set-Off
            </button>
          </div>
        )}

        <div className="stack-sm">
          <div className="label">All Linked Loans ({cLoans.length})</div>
          {cLoans.map((l) => {
            const paid = repaidMap.get(l.id) ?? 0;
            const total = Math.max(l.totalScheduledPaise || 0, l.principalPaise);
            const rem = Math.max(0, total - paid);
            const isGiven = l.kind === 'personal_given';
            return (
              <div key={l.id} className="card-subtle row-between">
                <button
                  onClick={() => {
                    onClose();
                    onSelectLoan(l);
                  }}
                  style={{ background: 'none', border: 'none', textAlign: 'left', flex: 1, padding: 0 }}
                >
                  <div className="row-wrap">
                    <span style={{ fontWeight: 600 }}>{l.title}</span>
                    <span className={`pill ${isGiven ? 'pill-receivable' : 'pill-payable'}`}>
                      {l.kind === 'bank' ? 'Pass-Through Bank' : isGiven ? 'Given' : 'Taken'}
                    </span>
                  </div>
                  <div className="muted">
                    Remaining {formatINR(rem, { decimals: false })} • Due {formatShortDate(l.nextDueDate)}
                  </div>
                </button>
                {l.status === 'active' && l.kind !== 'bank' && (
                  <button
                    className="btn-icon"
                    title="Send zero-cost reminder"
                    onClick={() => onOpenReminder(contact, l, l.emiAmountPaise || rem)}
                  >
                    <MessageCircle size={16} />
                  </button>
                )}
              </div>
            );
          })}
          {passThroughLoans.length > 0 && (
            <p className="muted">
              Note: Pass-through bank loans are legally under your name even when reimbursed by {contact.name}.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
