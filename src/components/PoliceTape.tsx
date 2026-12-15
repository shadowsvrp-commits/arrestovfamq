import { Sparkle } from 'lucide-react';
import { Fragment } from 'react';

/** Полицейская лента с бегущим текстом. Чисто декоративная. */
export function PoliceTape({ text, className }: { text: string; className?: string }) {
  const items = Array.from({ length: 8 });
  const half = (key: string) => (
    <Fragment key={key}>
      {items.map((_, i) => (
        <span className="tape__item" key={i}>
          {text}
          <Sparkle size={14} fill="currentColor" strokeWidth={0} />
        </span>
      ))}
    </Fragment>
  );
  return (
    <div className={`tape ${className ?? ''}`} aria-hidden="true">
      <div className="tape__track">
        {half('a')}
        {half('b')}
      </div>
    </div>
  );
}
