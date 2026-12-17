export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="hb-brand">
      <svg
        viewBox="0 0 36 36"
        width="32"
        height="32"
        aria-hidden="true"
        fill="none"
      >
        <rect width="36" height="36" rx="10" fill="#6968ef" />
        <path
          d="M7 15.2 16.4 7.6a2.6 2.6 0 0 1 3.2 0l9.4 7.6V26a2 2 0 0 1-2 2h-6V17.5h-6V28H9a2 2 0 0 1-2-2Z"
          fill="white"
        />
        <path d="m15 17.5 6 4V28h-6Z" fill="#b6b3ff" />
      </svg>
      {!compact && "Homebase"}
    </span>
  );
}
