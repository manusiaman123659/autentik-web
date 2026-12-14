import { Resend } from "resend";

export type AdminNotificationChannel = "general" | "orders";

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface SendEmailResult {
  sent: boolean;
  reason?: string;
}

const DEFAULT_FROM_EMAIL =
  "PT Autentik Karya Analitika <no-reply@autentik.co.id>";
const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let cachedResend: { key: string; client: Resend } | null = null;

function getResendClient(apiKey: string): Resend {
  if (cachedResend && cachedResend.key === apiKey) {
    return cachedResend.client;
  }
  const client = new Resend(apiKey);
  cachedResend = { key: apiKey, client };
  return client;
}

export function getEmailFrom(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.RESEND_FROM_EMAIL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_FROM_EMAIL;
}

export function parseRecipientList(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => SIMPLE_EMAIL_PATTERN.test(item));
}

export function getAdminRecipients(
  channel: AdminNotificationChannel = "general",
  env: Record<string, string | undefined> = process.env,
): string[] {
  if (channel === "orders") {
    const ordersRecipients = parseRecipientList(env.ADMIN_ORDERS_EMAIL);
    if (ordersRecipients.length > 0) return ordersRecipients;
  }
  return parseRecipientList(env.ADMIN_NOTIFICATION_EMAIL);
}

export function isEmailConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const apiKey = env.RESEND_API_KEY?.trim();
  return Boolean(apiKey && apiKey.length > 0);
}

/**
 * Mengirim email transaksional via Resend secara fail-safe.
 * Tidak pernah melempar exception agar kegagalan email tidak pernah
 * menggagalkan penyimpanan DB atau proses checkout.
 */
export async function sendEmailSafe(
  payload: SendEmailInput,
  env: Record<string, string | undefined> = process.env,
): Promise<SendEmailResult> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, reason: "resend_not_configured" };
  }

  const recipients = (Array.isArray(payload.to) ? payload.to : [payload.to])
    .map((addr) => addr.trim())
    .filter((addr) => SIMPLE_EMAIL_PATTERN.test(addr));

  if (recipients.length === 0) {
    return { sent: false, reason: "no_valid_recipients" };
  }

  const replyTo =
    payload.replyTo && SIMPLE_EMAIL_PATTERN.test(payload.replyTo.trim())
      ? payload.replyTo.trim()
      : undefined;

  try {
    const resend = getResendClient(apiKey);
    const { error } = await resend.emails.send({
      from: getEmailFrom(env),
      to: recipients,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
      ...(replyTo ? { replyTo } : {}),
    });

    if (error) {
      console.error("[email] resend.send_failed", {
        name: error.name || "resend_error",
      });
      return { sent: false, reason: error.name || "resend_error" };
    }

    return { sent: true };
  } catch (err) {
    console.error("[email] resend.unexpected_error", {
      name: err instanceof Error ? err.name : "unknown",
    });
    return { sent: false, reason: "unexpected_error" };
  }
}
