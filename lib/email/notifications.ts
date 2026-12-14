import { getAdminRecipients, sendEmailSafe } from "./client";
import {
  buildContactAdminEmail,
  buildContactAutoReplyEmail,
  buildDocLeadAdminEmail,
  buildNewOrderAdminEmail,
  buildOrderCancelledCustomerEmail,
  buildOrderCreatedCustomerEmail,
  buildOrderPaidAdminEmail,
  buildOrderPaidCustomerEmail,
  buildOrderShippedCustomerEmail,
  buildRfqAdminEmail,
  buildRfqCustomerEmail,
  type ContactEmailInput,
  type DocLeadEmailInput,
  type OrderEmailInput,
  type RfqEmailInput,
} from "./templates";

export async function notifyContactSubmitted(
  data: ContactEmailInput,
): Promise<void> {
  const adminRecipients = getAdminRecipients("general");
  const tasks: Promise<unknown>[] = [];

  if (adminRecipients.length > 0) {
    const adminEmail = buildContactAdminEmail(data);
    tasks.push(
      sendEmailSafe({
        to: adminRecipients,
        replyTo: data.email,
        ...adminEmail,
      }),
    );
  }

  const autoReply = buildContactAutoReplyEmail(data);
  tasks.push(
    sendEmailSafe({
      to: data.email,
      ...autoReply,
    }),
  );

  await Promise.allSettled(tasks);
}

export async function notifyRfqSubmitted(data: RfqEmailInput): Promise<void> {
  const adminRecipients = getAdminRecipients("general");
  const tasks: Promise<unknown>[] = [];

  if (adminRecipients.length > 0) {
    const adminEmail = buildRfqAdminEmail(data);
    tasks.push(
      sendEmailSafe({
        to: adminRecipients,
        replyTo: data.email,
        ...adminEmail,
      }),
    );
  }

  const customerEmail = buildRfqCustomerEmail(data);
  tasks.push(
    sendEmailSafe({
      to: data.email,
      ...customerEmail,
    }),
  );

  await Promise.allSettled(tasks);
}

export async function notifyDocLeadSubmitted(
  data: DocLeadEmailInput,
): Promise<void> {
  const adminRecipients = getAdminRecipients("general");
  if (adminRecipients.length === 0) return;

  const adminEmail = buildDocLeadAdminEmail(data);
  await sendEmailSafe({
    to: adminRecipients,
    replyTo: data.workEmail,
    ...adminEmail,
  });
}

export async function notifyOrderCreated(data: OrderEmailInput): Promise<void> {
  const adminRecipients = getAdminRecipients("orders");
  const tasks: Promise<unknown>[] = [];

  if (adminRecipients.length > 0) {
    const adminEmail = buildNewOrderAdminEmail(data);
    tasks.push(
      sendEmailSafe({
        to: adminRecipients,
        ...(data.customerEmail ? { replyTo: data.customerEmail } : {}),
        ...adminEmail,
      }),
    );
  }

  if (data.customerEmail) {
    const customerEmail = buildOrderCreatedCustomerEmail(data);
    tasks.push(
      sendEmailSafe({
        to: data.customerEmail,
        ...customerEmail,
      }),
    );
  }

  await Promise.allSettled(tasks);
}

export async function notifyOrderPaid(data: OrderEmailInput): Promise<void> {
  const adminRecipients = getAdminRecipients("orders");
  const tasks: Promise<unknown>[] = [];

  if (adminRecipients.length > 0) {
    const adminEmail = buildOrderPaidAdminEmail(data);
    tasks.push(
      sendEmailSafe({
        to: adminRecipients,
        ...(data.customerEmail ? { replyTo: data.customerEmail } : {}),
        ...adminEmail,
      }),
    );
  }

  if (data.customerEmail) {
    const customerEmail = buildOrderPaidCustomerEmail(data);
    tasks.push(
      sendEmailSafe({
        to: data.customerEmail,
        ...customerEmail,
      }),
    );
  }

  await Promise.allSettled(tasks);
}

export async function notifyOrderShipped(data: OrderEmailInput): Promise<void> {
  if (!data.customerEmail) return;
  const email = buildOrderShippedCustomerEmail(data);
  await sendEmailSafe({
    to: data.customerEmail,
    ...email,
  });
}

export async function notifyOrderCancelled(
  data: OrderEmailInput,
): Promise<void> {
  if (!data.customerEmail) return;
  const email = buildOrderCancelledCustomerEmail(data);
  await sendEmailSafe({
    to: data.customerEmail,
    ...email,
  });
}
