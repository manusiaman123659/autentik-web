"use client";

interface HoneypotFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
}

export default function HoneypotField({
  id,
  value,
  onChange,
}: HoneypotFieldProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute h-0 w-0 overflow-hidden opacity-0"
    >
      <label htmlFor={id}>Website</label>
      <input
        id={id}
        name="website_url"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
