import React, { useMemo, useState } from 'react';
import { Landmark, Search, User, Wallet, X } from 'lucide-react';
import type { AppTab, Contact, Expense, Loan } from '../types/finance';
import { formatINR } from '../engines/money';

interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
  loans: Loan[];
  contacts: Contact[];
  expenses: Expense[];
  onSelectLoan: (loan: Loan) => void;
  onSelectContact: (contact: Contact) => void;
  onNavigateTab: (tab: AppTab) => void;
}

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({
  open,
  onClose,
  loans,
  contacts,
  expenses,
  onSelectLoan,
  onSelectContact,
  onNavigateTab,
}) => {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedLoans = loans
      .filter((l) => !q || `${l.title} ${l.lender ?? ''} ${l.category}`.toLowerCase().includes(q))
      .slice(0, 6);
    const matchedContacts = contacts
      .filter((c) => !q || `${c.name} ${c.phone ?? ''} ${c.relationship ?? ''}`.toLowerCase().includes(q))
      .slice(0, 5);
    const matchedExpenses = expenses
      .filter((e) => !q || `${e.title} ${e.category} ${e.method}`.toLowerCase().includes(q))
      .slice(0, 5);
    return { matchedLoans, matchedContacts, matchedExpenses };
  }, [query, loans, contacts, expenses]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
        <div className="row-center" style={{ marginBottom: 12 }}>
          <Search size={18} className="text-accent" />
          <input
            id="global-search-input"
            className="input"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search loans, contacts, expenses, lenders..."
          />
          <button className="btn-icon" onClick={onClose} aria-label="Close search">
            <X size={18} />
          </button>
        </div>

        <div className="stack-md">
          {results.matchedLoans.length > 0 && (
            <div className="stack-sm">
              <div className="label">Loans</div>
              {results.matchedLoans.map((l) => (
                <button
                  key={l.id}
                  className="card-subtle row-between card-interactive"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => {
                    onSelectLoan(l);
                    onClose();
                  }}
                >
                  <div className="row-center">
                    <Landmark size={16} className="text-accent" />
                    <div>
                      <div style={{ fontWeight: 600 }}>{l.title}</div>
                      <div className="muted">{l.lender || l.category}</div>
                    </div>
                  </div>
                  <span className="num" style={{ fontWeight: 600 }}>
                    {formatINR(l.principalPaise, { decimals: false })}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.matchedContacts.length > 0 && (
            <div className="stack-sm">
              <div className="label">Contacts</div>
              {results.matchedContacts.map((c) => (
                <button
                  key={c.id}
                  className="card-subtle row-between card-interactive"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => {
                    onSelectContact(c);
                    onClose();
                  }}
                >
                  <div className="row-center">
                    <User size={16} className="text-receivable" />
                    <div>
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      <div className="muted">{c.relationship || c.phone || 'Contact'}</div>
                    </div>
                  </div>
                  <span className="pill pill-neutral">Open profile</span>
                </button>
              ))}
            </div>
          )}

          {results.matchedExpenses.length > 0 && (
            <div className="stack-sm">
              <div className="label">Expenses</div>
              {results.matchedExpenses.map((e) => (
                <button
                  key={e.id}
                  className="card-subtle row-between card-interactive"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => {
                    onNavigateTab('expenses');
                    onClose();
                  }}
                >
                  <div className="row-center">
                    <Wallet size={16} className="text-warning" />
                    <div>
                      <div style={{ fontWeight: 600 }}>{e.title}</div>
                      <div className="muted">{e.category} • {e.date}</div>
                    </div>
                  </div>
                  <span className="num">{formatINR(e.amountPaise, { decimals: false })}</span>
                </button>
              ))}
            </div>
          )}

          {results.matchedLoans.length === 0 &&
            results.matchedContacts.length === 0 &&
            results.matchedExpenses.length === 0 && (
              <p className="muted" style={{ textAlign: 'center', padding: 18 }}>
                No matching records found.
              </p>
            )}
        </div>
      </div>
    </div>
  );
};
