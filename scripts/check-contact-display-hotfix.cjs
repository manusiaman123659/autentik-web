/* eslint-disable @typescript-eslint/no-require-imports -- Pure presentation checks; no database or network access. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const cache = new Map();
function load(file) {
  const filename = path.resolve(root, file);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiled = new Module(filename);
  compiled.filename = filename;
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  cache.set(filename, compiled);
  const native = compiled.require.bind(compiled);
  compiled.require = name => {
    if (name.startsWith("@/")) {
      const base = path.join(root, name.slice(2));
      return path.extname(name) ? native(base) : load(path.relative(root, base) + ".ts");
    }
    if (name.startsWith(".") && !path.extname(name)) return load(path.relative(root, path.resolve(path.dirname(filename), name)) + ".ts");
    return native(name);
  };
  compiled._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, filename);
  return compiled.exports;
}

let checks = 0;
const equal = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
const ok = (value, label) => { assert.equal(value, true, label); checks++; };
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const {
  companyContactDisplayLabel, companyContactRanks, orderedCompanyContacts, visibleCompanyContacts,
} = load("lib/company-contact.ts");

const dedenId = "3f1d2c4b-5a6e-4f70-8b91-2c3d4e5f6a7b";
const input = {
  ppicAka: { label: "PPIC AKA", division: "Komponen", number: "6287725077001", active: true, sort_order: 0 },
  mikaSales: { active: false },
  additionalContacts: [{ id: dedenId, label: "Deden Dermawan Septina", division: "Marketing", number: "6281234567890", active: true, sort_order: 1 }],
};
const before = JSON.stringify(input);
const cards = orderedCompanyContacts(input);
const aka = cards.find(item => item.id === "ppicAka");
const mika = cards.find(item => item.id === "mikaSales");
const deden = cards.find(item => item.id === dedenId);

equal(JSON.stringify(input), before, "Ordering/display helpers do not mutate the persistence payload");
equal(aka.label, "PPIC AKA", "Existing database label is preserved");
equal(companyContactDisplayLabel(aka), "Admin AKA", "CMS heading is Admin AKA despite the PPIC AKA database label");
equal(aka.label, "PPIC AKA", "Display helper does not overwrite the label");
equal(companyContactDisplayLabel(deden), "Deden Dermawan Septina", "Marketing contact keeps its database name");

const visibleDefault = visibleCompanyContacts(cards, false);
equal(visibleDefault.some(item => item.id === "mikaSales"), false, "Inactive MIKA is hidden by default");
equal(visibleDefault.some(item => item.id === "ppicAka"), true, "Active Admin AKA is visible");
equal(visibleDefault.some(item => item.id === dedenId), true, "Marketing contact is visible");

const visibleToggled = visibleCompanyContacts(cards, true);
equal(visibleToggled.some(item => item.id === "mikaSales"), true, "Toggle reveals inactive MIKA");

const ranks = companyContactRanks(visibleDefault, 0, 1);
equal(ranks.has("mikaSales"), false, "Reorder ranks exclude hidden MIKA");
equal(ranks.get("ppicAka"), 1, "Reorder updates visible AKA rank");
equal(ranks.get(dedenId), 0, "Reorder updates visible Marketing rank");
equal(mika.sort_order, 0, "Hidden MIKA sort_order remains untouched");

const form = read("components/admin/ContactCompanyForm.tsx");
ok(form.includes("useState(false)"), "CMS inactive-system toggle defaults off");
ok(form.includes("visibleCompanyContacts(contactCards, showInactiveSystem)"), "CMS uses shared visibility filter");
ok(form.includes("Tampilkan kontak sistem nonaktif"), "CMS toggle is present");
ok(form.includes("companyContactRanks(visibleContactCards, index, direction)"), "CMS reorders visible contacts only");
ok(form.includes('ranks.has("mikaSales") ?'), "CMS preserves hidden MIKA sort_order on save");
ok(form.includes("companyContactDisplayLabel(item)"), "CMS heading uses the display helper");
ok(form.includes("value={item.label}"), "CMS keeps the database label in the editable field");
ok(!form.includes("value={companyContactDisplayLabel(item)}"), "CMS never persists the display label");

const client = read("app/(public)/[locale]/(site)/contact/ContactClient.tsx");
const page = read("app/(public)/[locale]/(site)/contact/page.tsx");
ok(client.includes("ppicAkaNumber && ("), "Admin AKA button is guarded by a resolved number");
ok(client.includes("additionalContacts.map("), "Marketing contacts stay rendered");
ok(!client.includes("mikaSalesNumber"), "Contact page never renders Admin MIKA");
ok(!client.includes('t("support.sales")'), "Contact page does not link the MIKA sales label");
ok(!page.includes("mikaSalesNumber"), "Contact page does not forward the MIKA number");
ok(page.includes("ppicAkaNumber="), "Contact page still forwards the AKA number");
ok(page.includes("additionalContacts="), "Contact page still forwards Marketing contacts");

const fulfillment = read("components/requests/ProductFulfillmentCta.tsx");
ok(fulfillment.includes("if (!isCustom && !waNumber) return null;"), "MIKA CTA hides when no number is configured");
ok(!fulfillment.includes('"/contact"'), "MIKA CTA no longer falls back to /contact");

for (const locale of ["id", "en", "zh-CN"]) {
  const text = read(`messages/${locale}/contact.json`);
  ok(text.includes("Admin AKA"), `${locale}: public Admin AKA label present`);
  ok(!text.includes("PPIC AKA"), `${locale}: public PPIC AKA label absent`);
  ok(!text.includes("PPIC MIKA"), `${locale}: public PPIC MIKA label absent`);
}

for (const file of [
  "components/chatbot/FaqWidget.tsx",
  "components/checkout/CheckoutClient.tsx",
  "components/orders/OrderConfirmationClient.tsx",
  "components/store/StickyMobileBar.tsx",
  "components/store/StoreProductDetail.tsx",
  "lib/ai/chat-prompt.ts",
  "lib/communication.ts",
  "lib/company-contact.ts",
  "lib/data/faq.ts",
]) {
  const text = read(file);
  ok(!text.includes("PPIC AKA"), `${file}: no public PPIC AKA copy`);
  ok(!text.includes("PPIC MIKA"), `${file}: no public PPIC MIKA copy`);
}

console.log(`PASS: ${checks} contact display hotfix checks.`);
