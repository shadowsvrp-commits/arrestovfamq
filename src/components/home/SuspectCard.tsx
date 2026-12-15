/** Карточка задержанного: скрин или силуэт на фоне ростомера, штамп «ЗАДЕРЖАН». */
type Props = { caseNo: string; server: string; staticId: string; photoUrl: string | null };

export function SuspectCard({ caseNo, server, staticId, photoUrl }: Props) {
  return (
    <figure className="mug" aria-label={`Карточка задержанного, дело № ${caseNo}`}>
      <div className="mug__photo">
        {photoUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl} alt="Скрин задержания" />
            <div className="mug__scale" aria-hidden="true">
              <span>190</span><span>180</span><span>170</span><span>160</span>
            </div>
          </>
        ) : (
          <svg viewBox="0 0 360 270" role="img" aria-label="Силуэт задержанного на фоне ростомера">
            <rect width="360" height="270" fill="#dcd8cc" />
            {[40, 86, 132, 178, 224].map((y, i) => (
              <g key={y}>
                <path d={`M0 ${y}H360`} stroke="#a29e91" strokeWidth="2" />
                <path d={`M0 ${y + 23}H24M336 ${y + 23}H360`} stroke="#a29e91" strokeWidth="1.5" />
                <text x="8" y={y - 6} fontSize="13" fontWeight="700" fill="#4a473f" fontFamily="var(--head)">{200 - i * 10}</text>
              </g>
            ))}
            <path d="M58 270c0-72 50-108 122-108s122 36 122 108Z" fill="#20232b" />
            <rect x="157" y="130" width="46" height="44" fill="#20232b" />
            <ellipse cx="180" cy="96" rx="49" ry="58" fill="#20232b" />
          </svg>
        )}
        <span className="stamp">ЗАДЕРЖАН</span>
      </div>
      <figcaption className="mug__board">
        <span className="mug__case">ДЕЛО № {caseNo}</span>
        <span className="mug__line">СЕРВЕР: <b>{server || '—'}</b></span>
        <span className="mug__line">СТАТИК: <b>{staticId || '—'}</b></span>
      </figcaption>
    </figure>
  );
}
