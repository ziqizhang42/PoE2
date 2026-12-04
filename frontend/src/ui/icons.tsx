/** Small line icons drawn in the current text color. */

export function SettingsIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      className="size-4"
    >
      <path d="M4 7h8m4 0h4M4 17h4m4 0h8M4 12h2m4 0h10" />
      <circle cx="14" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
      <circle cx="8" cy="12" r="2" />
    </svg>
  );
}

export function RestartIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}
