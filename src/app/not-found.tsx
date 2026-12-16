import Link from 'next/link';

/** Адрес, которого нет. */
export default function NotFound() {
  return (
    <main className="lost">
      <div className="panel empty">
        <h1 className="h-page">404</h1>
        <p>Такой страницы нет.</p>
        <div className="lost__links">
          <Link href="/" className="btn btn--accent">SHADER</Link>
        </div>
      </div>
    </main>
  );
}
