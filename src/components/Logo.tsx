/** Логотип семьи — ава: серебряная «A» с короной, кольцом и четырёхконечной звездой. */
export function LogoMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/logo-96.webp"
      srcSet="/brand/logo-96.webp 96w, /brand/logo-192.webp 192w, /brand/logo-384.webp 384w"
      sizes={`${size}px`}
      width={size}
      height={size}
      alt=""
      decoding="async"
      className={className ? `logo ${className}` : 'logo'}
    />
  );
}

/** Логотип + надпись, как на баннере: ARRESTOV и ниже, через черту, FAMQ. */
export function Brand() {
  return (
    <>
      <LogoMark size={44} className="brand__logo" />
      <span className="brand__text">
        <span className="brand__word">ARRESTOV</span>
        <span className="brand__tag">FAMQ</span>
      </span>
    </>
  );
}
