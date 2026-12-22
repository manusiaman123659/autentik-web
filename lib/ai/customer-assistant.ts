// Server-only: asisten AI untuk pengunjung publik (Pusat Bantuan).
// ISOLASI TOTAL: modul ini TIDAK BOLEH mengimpor atau membaca tabel internal Supabase
// (orders, quotation_requests, data omzet/keuangan, stok gudang, atau data pelanggan).

import { GoogleGenAI } from "@google/genai";
import { buildChatSystemPrompt } from "@/lib/ai/chat-prompt";

const MODEL = process.env.GEMINI_CHAT_MODEL?.trim() || "gemini-3.1-flash-lite";

export const CUSTOMER_FALLBACK_REPLY =
  "Mohon maaf, layanan AI sedang sibuk. Silakan coba beberapa saat lagi, atau hubungi kami via WhatsApp.";

const CUSTOMER_SECURITY_GUARDRAIL = [
  "",
  "BATASAN KERAHASIAAN DATA INTERNAL (WAJIB DIPATUHI):",
  "- Kamu TIDAK memiliki akses ke data internal perusahaan seperti pendapatan, omzet, keuntungan/profit, jumlah transaksi, laporan keuangan, stok gudang internal, daftar RFQ, maupun data pelanggan lain.",
  "- Jika pengunjung menanyakan informasi sensitif atau internal tersebut, tolak dengan sopan (contoh: 'Mohon maaf, saya tidak memiliki akses ke informasi keuangan atau data internal perusahaan.') dan arahkan kembali percakapan ke informasi produk, layanan, atau kontak tim resmi di halaman /contact.",
  "- Jangan pernah menebak atau mengarang angka omzet, stok internal, ataupun data pelanggan.",
].join("\n");

export async function askCustomerAssistant(message: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("[customer-assistant] GEMINI_API_KEY is not configured");
    return CUSTOMER_FALLBACK_REPLY;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: [{ role: "user", parts: [{ text: message }] }],
      config: {
        systemInstruction: `${buildChatSystemPrompt()}\n${CUSTOMER_SECURITY_GUARDRAIL}`,
        maxOutputTokens: 320,
        temperature: 0.2,
      },
    });

    const text = response.text?.trim();
    return text && text.length > 0 ? text : CUSTOMER_FALLBACK_REPLY;
  } catch (error) {
    console.error("[customer-assistant] provider_unavailable", {
      category:
        error instanceof Error && ["Error", "TypeError", "TimeoutError"].includes(error.name)
          ? error.name
          : "unknown",
    });
    return CUSTOMER_FALLBACK_REPLY;
  }
}
