import ServicesClient from "./ServicesClient";
import JsonLd from "@/components/seo/JsonLd";
import { servicesPageSchema } from "@/lib/seo/jsonLd";
import { getPublicServicesCms } from "@/lib/services-data";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { isPublicLocale } from "@/i18n/locales";
import { loadMessages } from "@/i18n/messages";

export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  const current = await getLocale();
  const locale = isPublicLocale(current) ? current : "id";
  const [{ common, navigation, services }, cms] = await Promise.all([
    loadMessages(locale),
    getPublicServicesCms(),
  ]);

  return (
    <NextIntlClientProvider
      locale={locale}
      timeZone="Asia/Jakarta"
      messages={{ common, navigation, services: { ui: services.ui } }}
    >
      <JsonLd data={servicesPageSchema(services.ui, locale)} />
      <ServicesClient cms={cms} locale={locale} />
    </NextIntlClientProvider>
  );
}
