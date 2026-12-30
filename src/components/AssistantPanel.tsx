import React, { useState } from 'react';
import { Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { AssistantContext, AssistantReply } from '../engines/assistant';
import { ASSISTANT_SUGGESTIONS, askSanchiAssistant } from '../engines/assistant';

interface AssistantPanelProps {
  open: boolean;
  onClose: () => void;
  context: AssistantContext;
}

export const AssistantPanel: React.FC<AssistantPanelProps> = ({ open, onClose, context }) => {
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<AssistantReply[]>([]);

  if (!open) return null;

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;
    const reply = askSanchiAssistant(trimmed, context);
    setHistory((prev) => [reply, ...prev]);
    setInput('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel stack-md" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <div>
            <div className="row-center">
              <Sparkles size={18} className="text-accent" />
              <h3>Sanchi Assistant</h3>
              <span className="pill pill-receivable">₹0 Local</span>
            </div>
            <p className="muted">Answers grounded strictly in your actual Sanchi records — zero fabricated numbers.</p>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close assistant">
            <X size={18} />
          </button>
        </div>

        <form
          className="row-center"
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
        >
          <input
            id="assistant-query-input"
            className="input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about debt, next EMI, savings, who owes you..."
          />
          <button id="assistant-send-btn" type="submit" className="btn btn-primary" disabled={!input.trim()}>
            <Send size={16} /> Ask
          </button>
        </form>

        <div className="stack-sm">
          <div className="label">Suggested Questions</div>
          <div className="row-wrap">
            {ASSISTANT_SUGGESTIONS.map((q) => (
              <button key={q} className="chip" onClick={() => ask(q)} style={{ fontSize: 11.5 }}>
                {q}
              </button>
            ))}
          </div>
        </div>

        {history.length > 0 && (
          <div className="stack-md">
            {history.map((item) => (
              <div key={item.id} className="card-subtle stack-sm">
                <div className="row-between">
                  <span style={{ fontWeight: 600, fontSize: 13 }}>{item.question}</span>
                  {item.headlineMetric && (
                    <span className="pill pill-info num">{item.headlineMetric}</span>
                  )}
                </div>
                <p style={{ fontSize: 13, lineHeight: 1.5 }}>{item.answer}</p>
                {item.sources.length > 0 && (
                  <div className="stack-sm" style={{ marginTop: 4 }}>
                    {item.sources.map((src, idx) => (
                      <div key={idx} className="row-between" style={{ fontSize: 12, paddingTop: 4, borderTop: '1px solid var(--border)' }}>
                        <div>
                          <span style={{ fontWeight: 500 }}>{src.label}</span>
                          {src.meta && <div className="muted">{src.meta}</div>}
                        </div>
                        <span className="num" style={{ fontWeight: 600 }}>{src.value}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="row-center muted" style={{ fontSize: 11, marginTop: 4 }}>
                  <ShieldCheck size={13} className="text-receivable" />
                  <span>{item.disclaimer}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
