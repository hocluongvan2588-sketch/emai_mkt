type LogoProps = {
  className?: string;
};

// Logo Vexim Mail: phong bì có nắp gập thành chữ V, nền xanh bo góc.
export default function Logo({ className = 'h-9 w-9' }: LogoProps) {
  return (
    <svg viewBox="0 0 32 32" className={`rounded-[25%] ${className}`} role="img" aria-label="Vexim Mail">
      <rect width="32" height="32" rx="8" fill="#2563eb" />
      <rect
        x="6.5"
        y="9"
        width="19"
        height="14"
        rx="2.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
      />
      <path
        d="M7.5 10.5 16 19l8.5-8.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
