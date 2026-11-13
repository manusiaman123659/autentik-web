import { z } from "zod";
import { getSafeRecruitmentUrl } from "@/lib/recruitment-url";

export const recruitmentSchema = z.object({
  url: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || getSafeRecruitmentUrl(v) !== null,
      "URL wajib HTTPS pada career.mikacares.co.id atau recruitment.tekna.id tanpa kredensial — kosongkan untuk menonaktifkan tautan cadangan"
    ),
});

export type RecruitmentFormValues = z.infer<typeof recruitmentSchema>;
