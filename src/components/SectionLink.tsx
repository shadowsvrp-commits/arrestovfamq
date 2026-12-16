import Link from 'next/link';

type Props = {
  href: string;
  /** true — обычная ссылка со сменой страницы (в лаунчере: он сам откроет нужный раздел своей вкладкой). */
  hard?: boolean;
  className?: string;
  title?: string;
  'aria-label'?: string;
  children: React.ReactNode;
};

/**
 * Переход между разделами Arrestov и SHADER.
 * В браузере — обычный быстрый переход Next.js. В лаунчере 1.2+ разделы живут в разных вкладках:
 * переход со сменой страницы лаунчер перехватывает и показывает нужную вкладку, а голосовой канал в SHADER не обрывается.
 */
export function SectionLink({ href, hard, children, ...rest }: Props) {
  if (hard) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} {...rest}>
      {children}
    </Link>
  );
}
