"use client";

import { useId, useRef, useState } from "react";
import { Award, Building2, Handshake, Network, Users } from "lucide-react";
import type {
  TeamMemberRow,
  GroupCompanyRow,
  PartnerRow,
  DistributionEntityRow,
  CompanyCertificateRow,
} from "@/lib/admin-data";
import TeamTab from "@/components/admin/TeamTab";
import GroupTab from "@/components/admin/GroupTab";
import PartnerTab from "@/components/admin/PartnerTab";
import DistributionTab from "@/components/admin/DistributionTab";
import CertificateTab from "@/components/admin/CertificateTab";

type TabKey = "team" | "groups" | "partners" | "distribution" | "certificates";

const TABS: { key: TabKey; label: string; icon: typeof Users }[] = [
  { key: "team", label: "Tim Internal", icon: Users },
  { key: "groups", label: "Grup Perusahaan", icon: Building2 },
  { key: "partners", label: "Partner", icon: Handshake },
  { key: "distribution", label: "Jaringan Distribusi", icon: Network },
  { key: "certificates", label: "Sertifikat", icon: Award },
];

export default function RelasiTabs({
  team,
  groups,
  partners,
  distribution,
  certificates,
}: {
  team: TeamMemberRow[];
  groups: GroupCompanyRow[];
  partners: PartnerRow[];
  distribution: DistributionEntityRow[];
  certificates: CompanyCertificateRow[];
}) {
  const [active, setActive] = useState<TabKey>("team");
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const counts: Record<TabKey, number> = {
    team: team.length,
    groups: groups.length,
    partners: partners.length,
    distribution: distribution.length,
    certificates: certificates.length,
  };

  return (
    <div>
      <div role="tablist" aria-label="Kelompok relasi perusahaan" className="flex gap-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {TABS.map((t, index) => {
          const isActive = active === t.key;
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              ref={node => { tabs.current[index] = node; }}
              role="tab" id={`${id}-tab-${t.key}`} aria-selected={isActive} aria-controls={`${id}-panel-${t.key}`} tabIndex={isActive ? 0 : -1}
              onClick={() => setActive(t.key)}
              onKeyDown={event => {
                const next = event.key === "ArrowRight" ? (index + 1) % TABS.length : event.key === "ArrowLeft" ? (index + TABS.length - 1) % TABS.length : event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : null;
                if (next !== null) { event.preventDefault(); setActive(TABS[next].key); tabs.current[next]?.focus(); }
              }}
              className={`inline-flex min-h-11 items-center gap-2 rounded-sm px-4 py-3 text-sm font-semibold border-b-2 -mb-px whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0EA5A0] ${
                isActive
                   ? "border-[#0EA5A0] text-[#0B1F3A] dark:text-teal-300"
                  : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <Icon size={16} aria-hidden="true" />
              {t.label}
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold ${
                  isActive
                    ? "bg-[#0EA5A0]/15 text-[#0C8C87] dark:text-teal-300"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                }`}
              >
                {counts[t.key]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="pt-5">
        <div id={`${id}-panel-team`} role="tabpanel" aria-labelledby={`${id}-tab-team`} hidden={active !== "team"}><TeamTab team={team} /></div>
        <div id={`${id}-panel-groups`} role="tabpanel" aria-labelledby={`${id}-tab-groups`} hidden={active !== "groups"}><GroupTab groups={groups} /></div>
        <div id={`${id}-panel-partners`} role="tabpanel" aria-labelledby={`${id}-tab-partners`} hidden={active !== "partners"}><PartnerTab partners={partners} /></div>
        <div id={`${id}-panel-distribution`} role="tabpanel" aria-labelledby={`${id}-tab-distribution`} hidden={active !== "distribution"}><DistributionTab entities={distribution} /></div>
        <div id={`${id}-panel-certificates`} role="tabpanel" aria-labelledby={`${id}-tab-certificates`} hidden={active !== "certificates"}><CertificateTab certificates={certificates} /></div>
      </div>
    </div>
  );
}
