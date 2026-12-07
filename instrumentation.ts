export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startOrderExpirySchedulerIfEnabled } = await import(
      "@/lib/payments/orderExpiryRunner"
    );
    startOrderExpirySchedulerIfEnabled();
  }
}
