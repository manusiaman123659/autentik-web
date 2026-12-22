"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  Bot,
  Loader2,
  Plus,
  Send,
  Sparkles,
  X,
} from "lucide-react";

interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
}

const QUICK_PROMPTS = [
  "Ringkasan penjualan & omzet bulan ini",
  "Cek produk & komponen stok menipis",
  "Berapa RFQ dan pesanan yang masih pending?",
  "Rata-rata transaksi per pelanggan bulan ini",
  "Produk atau komponen paling laris bulan ini",
] as const;

/**
 * Safely renders simple markdown (bold **text**, bullet lists, and paragraphs)
 * as pure React nodes without dangerouslySetInnerHTML.
 */
function renderInlineBold(line: string, keyPrefix: string): ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{part}</span>;
  });
}

function FormattedMessage({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-2.5 text-[13.5px] leading-relaxed">
      {blocks.map((block, bIdx) => {
        const lines = block
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        const isBulletList =
          lines.length > 0 && lines.every((l) => /^([-•*]|\d+\.)\s+/.test(l));

        if (isBulletList) {
          return (
            <ul key={`blk-${bIdx}`} className="space-y-1.5 pl-4 list-disc marker:text-teal-500">
              {lines.map((line, lIdx) => {
                const cleaned = line.replace(/^([-•*]|\d+\.)\s+/, "");
                return (
                  <li key={`li-${bIdx}-${lIdx}`}>
                    {renderInlineBold(cleaned, `li-${bIdx}-${lIdx}`)}
                  </li>
                );
              })}
            </ul>
          );
        }

        return (
          <p key={`blk-${bIdx}`} className="whitespace-pre-line">
            {lines.map((line, lIdx) => (
              <span key={`p-${bIdx}-${lIdx}`}>
                {renderInlineBold(line, `p-${bIdx}-${lIdx}`)}
                {lIdx < lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export default function AdminAiDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const msgSeqRef = useRef(0);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Focus input on open
  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => inputRef.current?.focus(), 120);
      return () => clearTimeout(timer);
    }
  }, [open]);

  // Auto-scroll to latest message
  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    setError("");
    msgSeqRef.current += 1;
    const userMsg: ChatMessage = {
      id: `u-${msgSeqRef.current}`,
      role: "user",
      text: trimmed,
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);

    try {
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          mode: "admin",
          history: historyPayload,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        reply?: string;
        message?: string;
      };

      if (!res.ok || !data.success || !data.reply) {
        setError(
          data.message ||
            "Gagal memproses pertanyaan. Silakan coba beberapa saat lagi.",
        );
        return;
      }

      msgSeqRef.current += 1;
      const modelId = `m-${msgSeqRef.current}`;
      setMessages((prev) => [
        ...prev,
        {
          id: modelId,
          role: "model",
          text: data.reply!,
        },
      ]);
    } catch {
      setError("Koneksi terputus. Periksa jaringan lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  const resetChat = () => {
    if (loading) return;
    setMessages([]);
    setError("");
    setInput("");
    inputRef.current?.focus();
  };

  if (!open) return null;

  return (
    <>
      {/* Subtle Mobile Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 top-16 z-30 bg-slate-950/35 backdrop-blur-[1px] lg:hidden"
      />

      {/* Right Slide-Over Panel */}
      <aside
        role="dialog"
        aria-label="AI Agent Asisten Analitik Admin"
        className="fixed top-16 right-0 bottom-0 z-40 flex w-full max-w-[420px] flex-col border-l border-slate-200/90 bg-white shadow-2xl dark:border-white/[0.10] dark:bg-slate-900"
      >
        {/* Header Panel */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/12 text-teal-600 dark:bg-teal-500/20 dark:text-teal-400">
              <Bot size={19} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                AI Agent
              </h2>
              <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Asisten Analitik Admin
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={resetChat}
              disabled={loading || messages.length === 0}
              title="Percakapan Baru"
              aria-label="Percakapan Baru"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors cursor-pointer hover:border-teal-500/40 hover:bg-teal-50/70 hover:text-teal-700 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:border-teal-400/40 dark:hover:bg-teal-500/10 dark:hover:text-teal-300"
            >
              <Plus size={16} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Tutup panel AI Agent"
              aria-label="Tutup panel AI Agent"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-all duration-150 cursor-pointer hover:border-red-200 hover:bg-red-50 hover:text-red-600 active:scale-95 active:border-red-600 active:bg-red-600 active:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:border-red-500/30 dark:hover:bg-red-500/15 dark:hover:text-red-400 dark:active:border-red-500 dark:active:bg-red-600 dark:active:text-white"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Chat Messages / Empty State */}
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-4 py-4"
        >
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-2 py-6 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600 dark:bg-teal-500/20 dark:text-teal-400">
                <Sparkles size={22} aria-hidden="true" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Halo! Ada yang bisa saya bantu?
              </h3>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Tanyakan tentang penjualan, stok produk, RFQ, atau ringkasan operasional.
              </p>

              <div className="mt-5 flex w-full flex-col gap-2">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={loading}
                    onClick={() => void sendMessage(prompt)}
                    className="w-full rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors cursor-pointer hover:border-teal-500/50 hover:bg-teal-50/60 hover:text-teal-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:border-teal-400/40 dark:hover:bg-teal-500/10 dark:hover:text-teal-300"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                      msg.role === "user"
                        ? "rounded-br-md bg-teal-600 text-white text-[13.5px] leading-relaxed shadow-xs"
                        : "rounded-bl-md border border-slate-200/80 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <p className="whitespace-pre-line">{msg.text}</p>
                    ) : (
                      <FormattedMessage text={msg.text} />
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                    <Loader2 size={14} className="animate-spin text-teal-600 dark:text-teal-400" />
                    <span>Menganalisis data aktual...</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Minimalist Input Bar */}
        <div className="shrink-0 border-t border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-end gap-2 rounded-xl border border-slate-300/90 bg-slate-50/70 p-1.5 transition-colors focus-within:border-teal-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800/60 dark:focus-within:border-teal-400 dark:focus-within:bg-slate-900">
            <textarea
              ref={inputRef}
              rows={1}
              maxLength={500}
              disabled={loading}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              placeholder="Ketik pertanyaan operasional atau stok..."
              aria-label="Ketik pertanyaan untuk AI Agent Admin"
              className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-60 dark:text-white dark:placeholder:text-slate-500"
            />
            <button
              type="button"
              disabled={loading || !input.trim()}
              onClick={() => void sendMessage(input)}
              aria-label="Kirim pertanyaan"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white transition-colors cursor-pointer hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <Send size={15} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
