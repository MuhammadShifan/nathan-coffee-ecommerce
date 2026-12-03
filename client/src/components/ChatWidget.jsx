import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { X, Send } from 'lucide-react';
import api from '../services/api';

const BUTTON_SIZE = 60;
const EDGE_MARGIN = 12;
const DEFAULT_OFFSET = 24;
const DRAG_THRESHOLD_PX = 5;

const STARTER_CHIPS = [
  'Best selling coffee?',
  'Delivery charges?',
  '100% Pure vs Chicory blend?',
];

const WELCOME_MESSAGE = {
  role: 'model',
  text: 'Vanakkam! ☕ Welcome to **Nathan Coffee, Thanjavur**. Ask me anything in **English**, **தமிழ்**, or **Tanglish** about our filter coffee powders, pack sizes, delivery charges, or orders!',
};

const clampPosition = (x, y) => {
  if (typeof window === 'undefined') return { x: 0, y: 0 };
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - BUTTON_SIZE - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - BUTTON_SIZE - EDGE_MARGIN);
  return {
    x: Math.min(Math.max(EDGE_MARGIN, x), maxX),
    y: Math.min(Math.max(EDGE_MARGIN, y), maxY),
  };
};

const renderInlineFormatting = (text, keyPrefix) => {
  const parts = [];
  const tokenRegex = /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*)/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    if (match[2] && match[3]) {
      const label = match[2];
      const href = match[3].trim();
      if (href.startsWith('/')) {
        parts.push(
          <Link
            key={`${keyPrefix}-link-${idx++}`}
            to={href}
            className="font-bold text-brand-pink-600 underline hover:text-brand-pink-700"
          >
            {label}
          </Link>
        );
      } else {
        parts.push(
          <a
            key={`${keyPrefix}-ext-${idx++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-brand-pink-600 underline hover:text-brand-pink-700"
          >
            {label}
          </a>
        );
      }
    } else if (match[4]) {
      parts.push(
        <strong key={`${keyPrefix}-bold-${idx++}`} className="font-bold">
          {match[4]}
        </strong>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
};

const FormattedMessage = ({ text }) => {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1 break-words leading-relaxed">
      {lines.map((line, i) => (
        <p key={i} className={line.trim() === '' ? 'h-1' : ''}>
          {renderInlineFormatting(line, `line-${i}`)}
        </p>
      ))}
    </div>
  );
};

const ChatWidget = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const [position, setPosition] = useState(() => {
    if (typeof window === 'undefined') return { x: 24, y: 24 };
    return clampPosition(
      window.innerWidth - BUTTON_SIZE - DEFAULT_OFFSET,
      window.innerHeight - BUTTON_SIZE - DEFAULT_OFFSET
    );
  });

  const dragStateRef = useRef({
    active: false,
    moved: false,
    startClientX: 0,
    startClientY: 0,
    startX: 0,
    startY: 0,
  });

  const messagesEndRef = useRef(null);

  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => clampPosition(prev.x, prev.y));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isTyping, isOpen]);

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      moved: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: position.x,
      startY: position.y,
    };
  };

  const handlePointerMove = (e) => {
    const state = dragStateRef.current;
    if (!state.active) return;

    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;

    if (!state.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      state.moved = true;
    }

    if (state.moved) {
      setPosition(clampPosition(state.startX + dx, state.startY + dy));
    }
  };

  const handlePointerUp = (e) => {
    const state = dragStateRef.current;
    if (!state.active) return;
    state.active = false;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (err) { }

    if (!state.moved) {
      setIsOpen((prev) => !prev);
    }
  };

  const handlePointerCancel = () => {
    dragStateRef.current.active = false;
  };

  const sendMessage = async (textToSend) => {
    const trimmed = String(textToSend || '').trim();
    if (!trimmed || isTyping) return;

    const userMsg = { role: 'user', text: trimmed };
    const historyForApi = messages.slice(1).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    try {
      const payload = {
        message: trimmed,
        history: historyForApi,
      };
      const res = import.meta.env.DEV
        ? await api.post('/api/chat', payload)
        : await axios.post('/api/chat', payload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 30000,
          });

      if (res.data?.success && res.data?.reply) {
        setMessages((prev) => [...prev, { role: 'model', text: res.data.reply }]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'model',
            text:
              res.data?.message ||
              'Sorry, I could not get a response right now. Please call or WhatsApp +91 63838 05976 for quick help!',
          },
        ]);
      }
    } catch (err) {
      const serverMsg = err.response?.data?.message;
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text:
            serverMsg ||
            'Unable to connect right now. Please try again in a moment or call/WhatsApp **+91 63838 05976**.',
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 w-[85vw] max-w-[330px] sm:w-[350px] sm:max-w-[350px] h-[68vh] min-h-[460px] max-h-[580px] sm:h-[540px] bg-white rounded-3xl border border-brand-coffee-200 shadow-2xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="Nathan Coffee AI Assistant"
        >
          <div className="bg-gradient-to-r from-brand-pink-600 to-brand-pink-700 text-white px-4 py-3.5 flex items-center justify-between gap-3 flex-shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-white p-0.5 flex-shrink-0 shadow-sm overflow-hidden">
                <img
                  src="/aiIcon.png"
                  alt="Nathan Coffee AI Mascot"
                  className="w-full h-full object-cover rounded-full"
                  draggable={false}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-extrabold truncate">Nathan Coffee Assistant</h3>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0" />
                </div>
                <p className="text-[10px] text-brand-pink-100 truncate">
                  English • தமிழ் • Tanglish
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-full hover:bg-white/15 text-white transition-colors"
              aria-label="Close chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-brand-coffee-50/40 custom-scrollbar">
            {messages.map((msg, idx) => {
              const isBot = msg.role === 'model';
              return (
                <div
                  key={idx}
                  className={`flex items-end gap-2 ${isBot ? 'justify-start' : 'justify-end'}`}
                >
                  {isBot && (
                    <img
                      src="/aiIcon.png"
                      alt="Bot"
                      className="w-7 h-7 rounded-full object-cover border border-brand-pink-200 bg-white flex-shrink-0"
                      draggable={false}
                    />
                  )}
                  <div
                    className={`max-w-[80%] px-3.5 py-2.5 rounded-2xl text-xs shadow-xs ${isBot
                        ? 'bg-white text-brand-coffee-900 border border-brand-coffee-200 rounded-bl-sm'
                        : 'bg-brand-pink-600 text-white rounded-br-sm'
                      }`}
                  >
                    {isBot ? <FormattedMessage text={msg.text} /> : <p className="break-words">{msg.text}</p>}
                  </div>
                </div>
              );
            })}

            {messages.length === 1 && !isTyping && (
              <div className="flex flex-wrap gap-1.5 pt-1 pl-9">
                {STARTER_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => sendMessage(chip)}
                    className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-white border border-brand-pink-200 text-brand-pink-700 hover:bg-brand-pink-50 hover:border-brand-pink-400 transition-colors shadow-2xs cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {isTyping && (
              <div className="flex items-end gap-2 justify-start">
                <img
                  src="/aiIcon.png"
                  alt="Bot typing"
                  className="w-7 h-7 rounded-full object-cover border border-brand-pink-200 bg-white flex-shrink-0"
                  draggable={false}
                />
                <div className="bg-white text-brand-coffee-600 border border-brand-coffee-200 px-3.5 py-2.5 rounded-2xl rounded-bl-sm text-xs font-semibold flex items-center gap-1.5">
                  <span className="animate-pulse">Typing...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleFormSubmit}
            className="p-3 bg-white border-t border-brand-coffee-200 flex items-center gap-2 flex-shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask in English, தமிழ், or Tanglish..."
              disabled={isTyping}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-brand-coffee-50 border border-brand-coffee-200 text-xs text-brand-coffee-950 focus:outline-none focus:ring-2 focus:ring-brand-pink-500 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!input.trim() || isTyping}
              className="p-2.5 rounded-xl bg-brand-pink-600 hover:bg-brand-pink-700 disabled:opacity-50 text-white shadow-sm transition-colors flex-shrink-0 cursor-pointer"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {!isOpen && (
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          aria-label="Open Nathan Coffee AI Assistant"
          style={{
            left: `${position.x}px`,
            top: `${position.y}px`,
            width: `${BUTTON_SIZE}px`,
            height: `${BUTTON_SIZE}px`,
            touchAction: 'none',
          }}
          className="fixed z-50 rounded-full bg-white border-2 border-brand-pink-500 shadow-xl hover:shadow-2xl hover:scale-105 active:scale-95 transition-transform duration-150 flex items-center justify-center p-1 select-none cursor-grab active:cursor-grabbing overflow-hidden"
        >
          <img
            src="/aiIcon.png"
            alt="Nathan Coffee AI Chat"
            draggable={false}
            className="w-full h-full object-cover rounded-full pointer-events-none select-none"
          />
        </button>
      )}
    </>
  );
};

export default ChatWidget;

