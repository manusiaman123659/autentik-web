import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { isPublicLocale } from "@/i18n/locales";
import { loadMessages } from "@/i18n/messages";
import { publicMetadata } from "@/i18n/metadata";
import { resolvePublicB2BProducts } from "@/lib/public-b2b-products";
import { listPublishedPortfolios } from "@/lib/portfolio-data";
import { groups as staticGroups } from "@/lib/data/groups";
import { partners as staticPartners } from "@/lib/data/partners";
import Hero from "@/components/home/Hero";
import AboutUs from "@/components/home/AboutUs";
import Brands from "@/components/home/Brands";
import CoreSolutions from "@/components/home/CoreSolutions";
import DistributionNetworkTeaser from "@/components/home/DistributionNetworkTeaser";
import CtaBanner from "@/components/home/CtaBanner";
import StoreTeaser from "@/components/home/StoreTeaser";
import HomeCareers from "@/components/home/HomeCareers";
import {
  getHomepageFeaturedProducts,
  getPublicCareerListings,
  listPublicCertificates,
  listPublicDistributionEntities,
  listPublicGroups,
  listPublicPartners,
  getWhatsAppContact,
  listPublicBrands,
  resolveHeroSlides,
} from "@/lib/public-data";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const current = await getLocale();
  const locale = isPublicLocale(current) ? current : "id";
  const t = await getTranslations({ locale, namespace: "home.metadata" });
  return publicMetadata("/", locale, { title: t("title"), description: t("description") });
}

export default async function HomePage() {
  const current = await getLocale();
  const locale = isPublicLocale(current) ? current : "id";
  const { common, navigation, home, requests } = await loadMessages(locale);
  const [
    brandItems,
    publicGroups,
    publicPartners,
    publicCertificates,
    careerListings,
    featuredProducts,
    distributionEntities,
    distributorContact,
    salesContact,
    portfolioRes,
  ] = await Promise.all([
    listPublicBrands(),
    listPublicGroups(),
    listPublicPartners(),
    listPublicCertificates(),
    getPublicCareerListings({ page: 1, per_page: 3 }),
    getHomepageFeaturedProducts(),
    listPublicDistributionEntities(),
    getWhatsAppContact("mika_distributor_inquiry"),
    getWhatsAppContact("mika_product_sales"),
    listPublishedPortfolios(),
  ]);
  const homeGroups = publicGroups.length > 0 ? publicGroups : staticGroups;
  const homePartners = publicPartners.length > 0 ? publicPartners : staticPartners;
  const trademarkEntries = portfolioRes.entries.filter(
    (entry) => entry.entry_kind === "trademark",
  );
  const resolved = await resolvePublicB2BProducts(featuredProducts, locale);
  const contentById = new Map(resolved.map(product => [product.canonical.id, product]));
  const heroSlides = resolveHeroSlides(featuredProducts).map(slide => ({
    ...slide,
    ...(!slide.isCompanyFallback && contentById.has(slide.key) ? { productName: contentById.get(slide.key)!.content.name, subtitle: contentById.get(slide.key)!.content.description } : {}),
    ctaLabel: home.hero.viewProduct,
    ...(slide.isCompanyFallback ? { badge: home.hero.companyBadge, subtitle: home.hero.companySubtitle } : {}),
    ...(!slide.isCompanyFallback && !featuredProducts.find(product => product.id === slide.key)?.brand
      ? { badge: home.hero.productBadge } : {}),
  }));
  const hasGroupDistribution = distributionEntities.some(
    (entity) => entity.distributionType === "group_distribution",
  );

  return (
    <NextIntlClientProvider locale={locale} timeZone="Asia/Jakarta" messages={{ common, navigation, home: {
      hero: home.hero, aboutUs: home.aboutUs, brands: home.brands,
      solutions: home.solutions, cta: home.cta,
    }, requests: { rfq: requests.rfq } }}>
    <main className="flex-grow">
      <Hero slides={heroSlides} />
      <AboutUs />
      <Brands
        items={brandItems}
        groups={homeGroups}
        partners={homePartners}
        certificates={publicCertificates}
        trademarks={trademarkEntries}
      />
      <CoreSolutions />
      {hasGroupDistribution && (
        <DistributionNetworkTeaser entities={distributionEntities} number={distributorContact?.number ?? null} />
      )}
      <CtaBanner salesNumber={salesContact?.number ?? null} />
      <StoreTeaser />
      <HomeCareers items={careerListings.response.data} available={careerListings.response.success} />
    </main>
    </NextIntlClientProvider>
  );
}
