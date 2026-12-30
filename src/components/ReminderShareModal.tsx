import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CalendarPlus, Copy, ExternalLink, MessageCircle, QrCode, X } from 'lucide-react';
import type { Contact, Loan, Paise, ReminderLanguage } from '../types/finance';
import { buildContactReminderUrl } from '../engines/reminders';
import { downloadIcsFile, generateIcsCalendarEvent } from '../engines/calendar';
import { formatINR } from '../engines/money';

interface ReminderShareModalProps {
  open: boolean;
  onClose: () => void;
  contact: Contact;
  loan: Loan;
  amountPaise: Paise;
  defaultLanguage: ReminderLanguage;
  myUpiId?: string;
  myName?: string;
  onToast: (msg: string) => void;
}

export const ReminderShareModal: React.FC<ReminderShareModalProps> = ({
  open,
  onClose,
  contact,
  loan,
  amountPaise,
  defaultLanguage,
  myUpiId,
  myName,
  onToast,
}) => {
  const [lang, setLang] = useState<ReminderLanguage>(defaultLanguage);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const { url, message, upiUrl } = buildContactReminderUrl(contact, loan, amountPaise, lang, myUpiId, myName);

  useEffect(() => {
    setLang(defaultLanguage);
  }, [defaultLanguage, open]);

  useEffect(() => {
    if (!open || !upiUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiUrl, { width: 180, margin: 1 })
      .then((src) => setQrDataUrl(src))
      .catch(() => setQrDataUrl(''));
  }, [open, upiUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      onToast('Reminder text copied!');
    } catch {
      onToast('Select and copy the message text manually.');
    }
  };

  const handleIcs = () => {
    const ics = generateIcsCalendarEvent({
      title: `${loan.title} — ${contact.name}`,
      description: message,
      dateISO: loan.nextDueDate,
      amountLabel: formatINR(amountPaise, { decimals: false }),
    });
    downloadIcsFile(`sanchi-reminder-${loan.title.toLowerCase().replace(/\s+/g, '-')}`, ics);
    onToast('Calendar reminder (.ics) downloaded!');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel stack-md" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <div>
            <h3>Zero-Cost Reminder</h3>
            <p className="muted">Manual WhatsApp share (no API cost) • UPI QR • Calendar (.ics)</p>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close reminder">
            <X size={18} />
          </button>
        </div>

        <div className="chip-row">
          <button className={`chip ${lang === 'en' ? 'active' : ''}`} onClick={() => setLang('en')}>
            English
          </button>
          <button className={`chip ${lang === 'hinglish' ? 'active' : ''}`} onClick={() => setLang('hinglish')}>
            Hinglish
          </button>
        </div>

        <div className="field">
          <label>Draft Message (you review & tap Send inside WhatsApp)</label>
          <textarea className="textarea" value={message} readOnly style={{ minHeight: 110 }} />
        </div>

        {qrDataUrl && (
          <div className="card-subtle row-center" style={{ gap: 14 }}>
            <img
              src={qrDataUrl}
              alt="UPI payment QR code"
              style={{ width: 96, height: 96, borderRadius: 8, background: '#fff', padding: 4 }}
            />
            <div className="stack-sm">
              <div className="row-center">
                <QrCode size={15} className="text-receivable" />
                <span style={{ fontWeight: 600 }}>UPI Deep Link Ready</span>
              </div>
              <p className="muted">Amount pre-filled: {formatINR(amountPaise, { decimals: false })}</p>
              {upiUrl && (
                <a href={upiUrl} className="btn btn-secondary" style={{ alignSelf: 'flex-start', padding: '6px 10px' }}>
                  <ExternalLink size={14} /> Open UPI App
                </a>
              )}
            </div>
          </div>
        )}

        <div className="grid-2">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            <MessageCircle size={16} /> Share via WhatsApp
          </a>
          <button className="btn btn-secondary" onClick={handleCopy}>
            <Copy size={16} /> Copy Message
          </button>
        </div>

        <button className="btn btn-secondary" onClick={handleIcs}>
          <CalendarPlus size={16} /> Download .ics Calendar Alert
        </button>

        <p className="muted">
          No automated messages are ever sent. Sanchi never stores WhatsApp API credentials or incurs messaging fees.
        </p>
      </div>
    </div>
  );
};
