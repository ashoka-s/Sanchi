import type { Contact, Loan, Paise, ReminderLanguage } from '../types/finance';
import { formatINR, formatShortDate } from './money';

export function buildUpiPaymentUrl(params: {
  upiId: string;
  payeeName: string;
  amountPaise: Paise;
  note: string;
}): string {
  const amount = (Math.max(0, params.amountPaise) / 100).toFixed(2);
  const qs = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim() || 'Sanchi Contact',
    am: amount,
    cu: 'INR',
    tn: params.note.slice(0, 60),
  });
  return `upi://pay?${qs.toString()}`;
}

export function buildReminderMessage(params: {
  contactName: string;
  loanTitle: string;
  amountPaise: Paise;
  dueDateISO: string;
  direction: 'receive' | 'pay';
  language: ReminderLanguage;
  upiId?: string;
  senderName?: string;
}): string {
  const amt = formatINR(params.amountPaise, { decimals: false });
  const due = formatShortDate(params.dueDateISO);
  const from = params.senderName ? ` — ${params.senderName}` : '';

  if (params.language === 'hinglish') {
    if (params.direction === 'receive') {
      const upiLine = params.upiId ? `\nUPI ID: ${params.upiId}` : '';
      return `Hi ${params.contactName}, gentle reminder: "${params.loanTitle}" ka ${amt} repayment ${due} tak due hai.${upiLine}\nJab convenient ho please confirm kar dena. Thanks!${from}`;
    }
    return `Hi ${params.contactName}, quick update: main "${params.loanTitle}" ke liye ${amt} ${due} tak transfer kar dunga/dungi.${from}`;
  }

  if (params.direction === 'receive') {
    const upiLine = params.upiId ? `\nUPI ID: ${params.upiId}` : '';
    return `Hi ${params.contactName}, gentle reminder regarding "${params.loanTitle}": ${amt} is due on ${due}.${upiLine}\nPlease let me know once settled. Thank you!${from}`;
  }
  return `Hi ${params.contactName}, quick note: my repayment of ${amt} for "${params.loanTitle}" is scheduled for ${due}.${from}`;
}

/** Zero-cost manual WhatsApp deep-link (opens WhatsApp with draft text; user taps Send). */
export function buildWhatsAppShareUrl(phone: string | undefined, message: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  const text = encodeURIComponent(message);
  if (digits.length >= 10) {
    const normalized = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${normalized}?text=${text}`;
  }
  return `https://wa.me/?text=${text}`;
}

export function buildContactReminderUrl(
  contact: Contact,
  loan: Loan,
  amountPaise: Paise,
  language: ReminderLanguage,
  myUpiId?: string,
  myName?: string
): { url: string; message: string; upiUrl?: string } {
  const direction: 'receive' | 'pay' = loan.kind === 'personal_given' ? 'receive' : 'pay';
  const relevantUpi = direction === 'receive' ? myUpiId : contact.upiId;
  const message = buildReminderMessage({
    contactName: contact.name,
    loanTitle: loan.title,
    amountPaise,
    dueDateISO: loan.nextDueDate,
    direction,
    language,
    upiId: relevantUpi,
    senderName: myName,
  });
  const url = buildWhatsAppShareUrl(contact.phone, message);
  const upiUrl = relevantUpi
    ? buildUpiPaymentUrl({
        upiId: relevantUpi,
        payeeName: direction === 'receive' ? myName || 'Sanchi User' : contact.name,
        amountPaise,
        note: loan.title,
      })
    : undefined;
  return { url, message, upiUrl };
}

export async function requestBrowserNotificationPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  const res = await Notification.requestPermission();
  return res === 'granted' ? 'granted' : 'denied';
}

export function showLocalNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, icon: '/icon.svg' });
  } catch {
    // Fallback silent on restricted mobile contexts
  }
}
