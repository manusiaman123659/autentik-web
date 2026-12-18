export type CertificateCategoryKey = "trademark" | "tkdn" | "iso9001" | "postel";

export interface CertificateDocument {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  pdfUrl: string;
}

export interface BrandCertificateInfo {
  pdfUrl: string;
  registrationNo: string;
}

export const BRAND_CERTIFICATES: Record<string, BrandCertificateInfo> = {
  talpha: {
    pdfUrl: "/documents/certificates/sertifikat-merek-talpha.pdf",
    registrationNo: "IDM000881047",
  },
  ullun: {
    pdfUrl: "/documents/certificates/sertifikat-merek-ullun.pdf",
    registrationNo: "IDM001105322",
  },
  cylab: {
    pdfUrl: "/documents/certificates/sertifikat-merek-cylab.pdf",
    registrationNo: "IDM001131782",
  },
  epal: {
    pdfUrl: "/documents/certificates/sertifikat-merek-epal.pdf",
    registrationNo: "IDM000885601",
  },
  autentik: {
    pdfUrl: "/documents/certificates/sertifikat-merek-autentik.pdf",
    registrationNo: "IDM001204903",
  },
};

export const CERTIFICATE_DOCUMENTS: Record<CertificateCategoryKey, CertificateDocument[]> = {
  trademark: [
    {
      id: "merek-talpha",
      title: "Merek Terdaftar — TALPHA",
      subtitle: "DJKI · No. IDM000881047",
      badge: "Kelas 9",
      pdfUrl: "/documents/certificates/sertifikat-merek-talpha.pdf",
    },
    {
      id: "merek-ullun",
      title: "Merek Terdaftar — ULLUN",
      subtitle: "DJKI · No. IDM001105322",
      badge: "Kelas 9",
      pdfUrl: "/documents/certificates/sertifikat-merek-ullun.pdf",
    },
    {
      id: "merek-cylab",
      title: "Merek Terdaftar — CYLAB",
      subtitle: "DJKI · No. IDM001131782",
      badge: "Kelas 11",
      pdfUrl: "/documents/certificates/sertifikat-merek-cylab.pdf",
    },
    {
      id: "merek-epal",
      title: "Merek Terdaftar — EPAL",
      subtitle: "DJKI · No. IDM000885601",
      badge: "Kelas 11",
      pdfUrl: "/documents/certificates/sertifikat-merek-epal.pdf",
    },
    {
      id: "merek-autentik",
      title: "Merek Terdaftar — AUTENTIK",
      subtitle: "DJKI · No. IDM001204903",
      badge: "Kelas 9",
      pdfUrl: "/documents/certificates/sertifikat-merek-autentik.pdf",
    },
  ],
  tkdn: [
    {
      id: "tkdn-thm01",
      title: "Data Logger TALPHA THM-01",
      subtitle: "No. 114/SJ-IND.8/TKDN/IK/07/2026",
      badge: "TKDN 40,00%",
      pdfUrl: "/documents/certificates/tkdn-talpha-thm01.pdf",
    },
    {
      id: "tkdn-tc01",
      title: "Data Logger TALPHA TC-01",
      subtitle: "No. 109/SJ-IND.8/TKDN/IK/07/2026",
      badge: "TKDN 41,08%",
      pdfUrl: "/documents/certificates/tkdn-talpha-tc01.pdf",
    },
    {
      id: "tkdn-tc02",
      title: "Data Logger TALPHA TC-02",
      subtitle: "No. 134/SJ-IND.8/TKDN/IK/08/2026",
      badge: "TKDN 39,00%",
      pdfUrl: "/documents/certificates/tkdn-talpha-tc02.pdf",
    },
    {
      id: "tkdn-tc03",
      title: "Data Logger TALPHA TC-03",
      subtitle: "No. 135/SJ-IND.8/TKDN/IK/08/2026",
      badge: "TKDN 34,00%",
      pdfUrl: "/documents/certificates/tkdn-talpha-tc03.pdf",
    },
    {
      id: "tkdn-epal-3m3",
      title: "STP Fasilitas Kesehatan EPAL 3 m³ (MP3M3)",
      subtitle: "No. 234/SJ-IND.8/TKDN/IK/11/2026",
      badge: "TKDN 40,76%",
      pdfUrl: "/documents/certificates/tkdn-epal-mp3m3.pdf",
    },
    {
      id: "tkdn-epal-5m3",
      title: "IPAL / STP Fasilitas Kesehatan EPAL 5 m³ (MP5M3)",
      subtitle: "No. 213/SJ-IND.8/TKDN/IK/10/2026",
      badge: "TKDN 40,91%",
      pdfUrl: "/documents/certificates/tkdn-epal-mp5m3.pdf",
    },
    {
      id: "tkdn-wps-ss1500",
      title: "Water Treatment Plant CYLAB WPS SS1500",
      subtitle: "No. 174/SJ-IND.8/TKDN/IK/09/2026",
      badge: "TKDN 41,22%",
      pdfUrl: "/documents/certificates/tkdn-cylab-wps-ss1500.pdf",
    },
    {
      id: "tkdn-wps-ss1520",
      title: "Water Treatment Plant CYLAB WPS SS1520",
      subtitle: "No. 240/SJ-IND.8/TKDN/IK/11/2026",
      badge: "TKDN 37,48%",
      pdfUrl: "/documents/certificates/tkdn-cylab-wps-ss1520.pdf",
    },
  ],
  postel: [
    {
      id: "postel-tc01",
      title: "Sertifikat Postel TALPHA TC-01",
      subtitle: "SDPPI / Komdigi · No. 106670/SDPPI/2024",
      badge: "WLAN 2.4 GHz",
      pdfUrl: "/documents/certificates/postel-talpha-tc01.pdf",
    },
    {
      id: "postel-tc02",
      title: "Sertifikat Postel TALPHA TC-02",
      subtitle: "DJID / Komdigi · No. 114280/DJID/2025",
      badge: "WLAN 2.4 GHz",
      pdfUrl: "/documents/certificates/postel-talpha-tc02.pdf",
    },
    {
      id: "postel-tc03",
      title: "Sertifikat Postel TALPHA TC-03",
      subtitle: "SDPPI / Komdigi · No. 106669/SDPPI/2024",
      badge: "WLAN 2.4 GHz",
      pdfUrl: "/documents/certificates/postel-talpha-tc03.pdf",
    },
    {
      id: "ip65-tc02",
      title: "Sertifikat Uji Proteksi IP65 TALPHA TC-02",
      subtitle: "Pengujian ketahanan debu & air (IP65)",
      badge: "IP65",
      pdfUrl: "/documents/certificates/sertifikat-ip65-talpha-tc02.pdf",
    },
  ],
  iso9001: [
    {
      id: "iso-9001-2015",
      title: "Sertifikat SNI ISO 9001:2015 — Sistem Manajemen Mutu",
      subtitle: "B4T-sc / KAN · No. 797/Q - 24/455",
      badge: "2024–2027",
      pdfUrl: "/documents/certificates/sertifikat-iso-9001-2015.pdf",
    },
  ],
};
