/** Логотип: серая «A» с косым срезом и четырёхконечная звезда. */
export function LogoMark({ size = 40, tile = true }: { size?: number; tile?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <mask id="arr-logo-cut" maskUnits="userSpaceOnUse">
          <rect width="64" height="64" fill="#fff" />
          <path d="M-2 47 66 25" stroke="#000" strokeWidth="3.4" />
        </mask>
      </defs>
      {tile && <rect width="64" height="64" rx="15" fill="#171a22" />}
      <path
        mask="url(#arr-logo-cut)"
        fill="#b9bdc5"
        fillRule="evenodd"
        d="M25 9h12l19 47H44l-3.6-9.5H21.6L18 56H6Zm6 12.5-6.7 17.3h13.4Z"
      />
      <path
        fill="#f5c518"
        d="M52 4c.8 5.6 2.4 7.2 8 8-5.6.8-7.2 2.4-8 8-.8-5.6-2.4-7.2-8-8 5.6-.8 7.2-2.4 8-8Z"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <>
      <LogoMark size={38} />
      <span className="brand__text">
        <span className="brand__word">ARRESTOV</span>
        <span className="brand__tag">FAMQ</span>
      </span>
    </>
  );
}
