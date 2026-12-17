import { Link } from "react-router";

import { HOME_PATH } from "../app/routes.ts";

export function Wordmark() {
  return (
    <Link
      to={HOME_PATH}
      className="inline-flex items-center font-display text-[1.45rem] leading-none font-semibold tracking-tight whitespace-nowrap no-underline"
    >
      <svg aria-hidden="true" className="mr-2 size-7" viewBox="0 0 30 30">
        <path d="M6 24 24 6" stroke="var(--pen-1)" strokeWidth="5" />
        <g fill="var(--pen-1)">
          <circle cx="6" cy="24" r="5" />
          <circle cx="15" cy="15" r="5" />
          <circle cx="24" cy="6" r="5" />
        </g>
        <circle cx="6" cy="6" r="5" fill="var(--pen-2)" />
        <circle cx="24" cy="24" r="5" fill="var(--pen-2)" />
      </svg>
      PoE
      <b className="num ml-px -translate-y-1 text-[0.72em] font-semibold text-wordmark">2</b>
    </Link>
  );
}
