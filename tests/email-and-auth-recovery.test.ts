import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getAdminRecipients,
  getEmailFrom,
  isEmailConfigured,
  parseRecipientList,
  sendEmailSafe,
} from "../lib/email/client";
import {
  buildContactAdminEmail,
  buildContactAutoReplyEmail,
  buildOrderShippedCustomerEmail,
  buildRfqAdminEmail,
  escapeHtml,
} from "../lib/email/templates";
import {
  getRecoveryTargetPaths,
  isProfileAllowedForRecovery,
  resolveRecoveryScope,
} from "../lib/auth-recovery";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
} from "../lib/validations/authSchema";
import { getPublicRoute } from "../i18n/locales";

describe("Resend Email Client & Config (lib/email/client)", () => {
  it("menggunakan default RESEND_FROM_EMAIL bila env kosong dan menghormati override env", () => {
    assert.equal(
      getEmailFrom({}),
      "PT Autentik Karya Analitika <no-reply@autentik.co.id>",
    );
    assert.equal(
      getEmailFrom({ RESEND_FROM_EMAIL: "Test <test@example.com>" }),
      "Test <test@example.com>",
    );
  });

  it("mem-parse penerima admin dan fallback ADMIN_ORDERS_EMAIL -> ADMIN_NOTIFICATION_EMAIL", () => {
    assert.deepEqual(
      parseRecipientList(" a@autentik.co.id , invalid-email, b@gmail.com "),
      ["a@autentik.co.id", "b@gmail.com"],
    );

    const envOnlyMain = {
      ADMIN_NOTIFICATION_EMAIL: "autentik.info@gmail.com",
    };
    assert.deepEqual(getAdminRecipients("general", envOnlyMain), [
      "autentik.info@gmail.com",
    ]);
    assert.deepEqual(getAdminRecipients("orders", envOnlyMain), [
      "autentik.info@gmail.com",
    ]);

    const envSplit = {
      ADMIN_NOTIFICATION_EMAIL: "autentik.info@gmail.com",
      ADMIN_ORDERS_EMAIL: "store@autentik.co.id",
    };
    assert.deepEqual(getAdminRecipients("general", envSplit), [
      "autentik.info@gmail.com",
    ]);
    assert.deepEqual(getAdminRecipients("orders", envSplit), [
      "store@autentik.co.id",
    ]);
  });

  it("fail-safe no-op tanpa melempar exception saat RESEND_API_KEY tidak dikonfigurasi", async () => {
    assert.equal(isEmailConfigured({}), false);
    const result = await sendEmailSafe(
      {
        to: "client@example.com",
        subject: "Test",
        html: "<p>Hi</p>",
        text: "Hi",
      },
      {},
    );
    assert.deepEqual(result, { sent: false, reason: "resend_not_configured" });
  });
});

describe("Email Templates & XSS Escaping (lib/email/templates)", () => {
  it("melakukan escape karakter HTML berbahaya pada input pengguna", () => {
    assert.equal(
      escapeHtml('<script>alert("xss")</script>'),
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;",
    );

    const contactEmail = buildContactAdminEmail({
      fullName: "<b>Budi</b>",
      email: "budi@pt.co.id",
      category: "custom_request",
      message: "Halo <img src=x onerror=alert(1)>",
    });
    assert.ok(contactEmail.subject.includes("[Custom Request]"));
    assert.equal(contactEmail.html.includes("<script>"), false);
    assert.equal(contactEmail.html.includes("<img src=x"), false);
    assert.ok(contactEmail.html.includes("&lt;b&gt;Budi&lt;/b&gt;"));

    const autoReply = buildContactAutoReplyEmail({
      fullName: "Budi",
      email: "budi@pt.co.id",
      category: "general",
      message: "Tanya produk",
    });
    assert.ok(autoReply.subject.includes("Telah Kami Terima"));
  });

  it("menyusun email RFQ dan email resi pengiriman dengan data akurat", () => {
    const rfqEmail = buildRfqAdminEmail({
      rfqCode: "RFQ-20261214-1234",
      productName: "Talpha IoT",
      companyName: "PT Industri Maju",
      picName: "Andi",
      email: "andi@maju.co.id",
      phoneNumber: "08123456789",
      estimatedQuantity: 5,
    });
    assert.ok(rfqEmail.subject.includes("RFQ-20261214-1234"));
    assert.ok(rfqEmail.html.includes("5 unit"));

    const shippedEmail = buildOrderShippedCustomerEmail({
      orderCode: "ORD-2026-001",
      customerName: "Siti",
      customerEmail: "siti@example.com",
      total: 1500000,
      trackingCourier: "JNE REG",
      trackingNumber: "JNE123456789",
    });
    assert.ok(shippedEmail.subject.includes("JNE123456789"));
    assert.ok(shippedEmail.html.includes("JNE REG"));
  });
});

describe("Password Recovery Role Isolation & Routing (lib/auth-recovery & i18n/locales)", () => {
  it("memisahkan izin recovery Customer vs Admin secara ketat dan menolak akun nonaktif", () => {
    const activeCustomer = { role: "customer", is_active: true };
    const activeAdmin = { role: "super_admin", is_active: true };
    const activeEditor = { role: "editor", is_active: true };
    const inactiveAdmin = { role: "admin", is_active: false };

    assert.equal(isProfileAllowedForRecovery(activeCustomer, "customer"), true);
    assert.equal(isProfileAllowedForRecovery(activeCustomer, "admin"), false);

    assert.equal(isProfileAllowedForRecovery(activeAdmin, "admin"), true);
    assert.equal(isProfileAllowedForRecovery(activeAdmin, "customer"), false);
    assert.equal(isProfileAllowedForRecovery(activeEditor, "admin"), true);

    assert.equal(isProfileAllowedForRecovery(inactiveAdmin, "admin"), false);
    assert.equal(isProfileAllowedForRecovery(null, "customer"), false);
  });

  it("mengarahkan template email tunggal /auth/confirm ke portal sesuai role aktif", () => {
    assert.equal(
      resolveRecoveryScope({ role: "customer", is_active: true }, null),
      "customer",
    );
    assert.equal(
      resolveRecoveryScope({ role: "admin", is_active: true }, null),
      "admin",
    );
    assert.equal(
      resolveRecoveryScope({ role: "customer", is_active: true }, "admin"),
      null,
    );
    assert.equal(
      resolveRecoveryScope({ role: "admin", is_active: true }, "customer"),
      null,
    );

    assert.equal(getRecoveryTargetPaths("customer").resetPath, "/auth/reset-password");
    assert.equal(getRecoveryTargetPaths("admin").resetPath, "/admin/reset-password");
  });

  it("mengenali rute /auth/forgot-password & /auth/reset-password di semua locale dan memvalidasi schema", () => {
    assert.deepEqual(getPublicRoute("/auth/forgot-password"), {
      locale: "id",
      pathname: "/auth/forgot-password",
      prefixed: false,
    });
    assert.deepEqual(getPublicRoute("/en/auth/reset-password"), {
      locale: "en",
      pathname: "/auth/reset-password",
      prefixed: true,
    });
    assert.deepEqual(getPublicRoute("/zh-cn/auth/forgot-password"), {
      locale: "zh-CN",
      pathname: "/auth/forgot-password",
      prefixed: true,
    });

    assert.equal(forgotPasswordSchema.safeParse({ email: "user@autentik.co.id" }).success, true);
    assert.equal(forgotPasswordSchema.safeParse({ email: "bukan-email" }).success, false);

    assert.equal(
      resetPasswordSchema.safeParse({ password: "Password123", confirmPassword: "Password123" }).success,
      true,
    );
    assert.equal(
      resetPasswordSchema.safeParse({ password: "short", confirmPassword: "short" }).success,
      false,
    );
    assert.equal(
      resetPasswordSchema.safeParse({ password: "Password123", confirmPassword: "Password456" }).success,
      false,
    );
  });
});
