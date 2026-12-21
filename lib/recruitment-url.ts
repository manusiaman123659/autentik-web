// Shared pure policy for API apply URLs, CMS input, and stored-setting reads.
// Destinations are fixed trusted origins, not visitor/CMS/environment input.
const RECRUITMENT_ORIGINS = new Set([
  "https://recruitment.tekna.id",
  "https://career.mikacares.co.id",
]);

export function getSafeRecruitmentUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const candidate = value.trim();
  // Reject malformed input that URL would silently repair into a trusted origin.
  if (!/^https:\/\/[^/\\]/i.test(candidate) || /[\\\u0000-\u0020\u007f]/.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password || !RECRUITMENT_ORIGINS.has(url.origin)) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}
