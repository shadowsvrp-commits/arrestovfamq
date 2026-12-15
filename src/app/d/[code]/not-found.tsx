import { SearchX } from 'lucide-react';
import Link from 'next/link';

export default function DocNotFound() {
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Реестр документов</h1>
      </div>
      <section className="verify verify--bad">
        <SearchX size={28} aria-hidden="true" />
        <div>
          <p className="verify__title">Такого документа нет в реестре</p>
          <p className="verify__text">
            Проверьте номер. Если ссылка взята с документа, а номера в реестре нет — документ мог быть подделан или удалён.
          </p>
        </div>
      </section>
      <p>
        <Link href="/" className="ulink">На главную</Link>
      </p>
    </div>
  );
}
