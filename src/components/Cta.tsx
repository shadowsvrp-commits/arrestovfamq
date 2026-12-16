import Link from 'next/link';

type Props = {
  href: string;
  icon: React.ReactNode;
  title: string;
  sub?: string;
  tone?: 'accent' | 'discord' | 'dark' | 'shader';
  external?: boolean;
  className?: string;
};

/** Кнопка-плашка: квадрат с иконкой + подпись в две строки. */
export function Cta({ href, icon, title, sub, tone = 'accent', external, className }: Props) {
  const inner = (
    <>
      <span className="cta__tile" aria-hidden="true">{icon}</span>
      <span className="cta__text">
        {title}
        {sub && <small>{sub}</small>}
      </span>
    </>
  );
  const cls = `cta cta--${tone}${className ? ` ${className}` : ''}`;
  return external ? (
    <a className={cls} href={href} target="_blank" rel="noopener noreferrer">{inner}</a>
  ) : (
    <Link className={cls} href={href}>{inner}</Link>
  );
}
