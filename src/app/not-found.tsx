import Link from 'next/link';

/** Адрес, которого нет ни в Arrestov, ни в SHADER. */
export default function NotFound() {
  return (
    <main className="lost">
      <div className="panel empty">
        <h1 className="h-page">404</h1>
        <p>Такой страницы нет.</p>
        <div className="lost__links">
          <Link href="/" className="btn btn--accent">Arrestov</Link>
          <Link href="/shader" className="btn">SHADER</Link>
        </div>
      </div>
    </main>
  );
}
