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

export function GearIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      className="size-4"
    >
      <path d="M18.79 9.92 L21.45 10.33 L21.45 13.67 L18.79 14.08 L18.27 15.33 L19.86 17.51 L17.51 19.86 L15.33 18.27 L14.08 18.79 L13.67 21.45 L10.33 21.45 L9.92 18.79 L8.67 18.27 L6.49 19.86 L4.14 17.51 L5.73 15.33 L5.21 14.08 L2.55 13.67 L2.55 10.33 L5.21 9.92 L5.73 8.67 L4.14 6.49 L6.49 4.14 L8.67 5.73 L9.92 5.21 L10.33 2.55 L13.67 2.55 L14.08 5.21 L15.33 5.73 L17.51 4.14 L19.86 6.49 L18.27 8.67 Z" />
      <circle cx="12" cy="12" r="3" />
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

export function TrashIcon() {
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
      <path d="M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v5M14 11v5" />
    </svg>
  );
}

export function ChevronDownIcon({ className = "size-4" }: { readonly className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function CheckIcon({ className = "size-4" }: { readonly className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
