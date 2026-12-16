import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="panel empty" style={{ marginTop: 24 }}>
      <h1 className="h-page">404</h1>
      <p>Такой страницы нет.</p>
      <Link href="/" className="btn btn--accent">На главную</Link>
    </div>
  );
}
