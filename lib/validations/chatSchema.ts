import { z } from "zod";

export const chatHistoryItemSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().trim().min(1).max(1500),
});

export const chatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Pesan tidak boleh kosong")
    .max(500, "Pesan maksimal 500 karakter"),
  mode: z.enum(["customer", "admin"]).optional().default("customer"),
  history: z.array(chatHistoryItemSchema).max(8).optional(),
});

export type ChatFormData = z.infer<typeof chatSchema>;
export type ChatHistoryItem = z.infer<typeof chatHistoryItemSchema>;
