import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Award,
  BarChart2,
  Clock,
  Cpu,
  Droplets,
  Headset,
  Layers,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type { ServiceIconName } from "@/lib/data/services-cms";

export const SERVICE_ICON_MAP: Record<ServiceIconName, LucideIcon> = {
  ShieldCheck,
  Cpu,
  Wrench,
  Clock,
  Award,
  Activity,
  Settings,
  Layers,
  Headset,
  LayoutDashboard,
  Droplets,
  BarChart2,
};

export const SERVICE_ICON_LABELS: Record<ServiceIconName, string> = {
  ShieldCheck: "Sertifikasi / Mutu",
  Cpu: "IoT & Sensor",
  Wrench: "Teknisi & Instalasi",
  Clock: "Purnajual & Respons",
  Award: "Penghargaan",
  Activity: "Pemantauan",
  Settings: "Kalibrasi & Sistem",
  Layers: "Integrasi",
  Headset: "Konsultasi",
  LayoutDashboard: "Tata Letak & Lab",
  Droplets: "Pengolahan Air",
  BarChart2: "Analitik & Laporan",
};
