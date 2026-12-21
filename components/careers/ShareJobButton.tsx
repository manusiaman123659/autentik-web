"use client";

import { Share2 } from "lucide-react";

interface ShareJobButtonProps {
  title: string;
}

export default function ShareJobButton({ title }: ShareJobButtonProps) {
  const handleShare = () => {
    if (navigator.share) {
      navigator.share({ title, url: window.location.href });
    } else {
      navigator.clipboard.writeText(window.location.href);
      alert("Link berhasil disalin!");
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      className="btn-secondary px-4 py-2.5 rounded-xl text-sm"
    >
      <Share2 size={14} />
      Bagikan
    </button>
  );
}
