import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chatSchema } from "../lib/validations/chatSchema";

describe("Chat API mode & history validation (lib/validations/chatSchema)", () => {
  it("default ke mode customer saat mode tidak dikirim", () => {
    const parsed = chatSchema.safeParse({ message: "Halo, apa saja produk Autentik?" });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.mode, "customer");
    }
  });

  it("menerima mode admin beserta history percakapan yang valid dan menolak mode asing", () => {
    const validAdmin = chatSchema.safeParse({
      message: "Ringkasan penjualan bulan ini",
      mode: "admin",
      history: [
        { role: "user", text: "Cek stok" },
        { role: "model", text: "Semua stok aman." },
      ],
    });
    assert.equal(validAdmin.success, true);

    const invalidMode = chatSchema.safeParse({
      message: "Halo",
      mode: "superadmin",
    });
    assert.equal(invalidMode.success, false);
  });
});
