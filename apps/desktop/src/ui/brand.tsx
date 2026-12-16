// Плоский знак (для мелких мест) и 3D-знак (картинка, отрендеренная заранее — без WebGL в приложении).
const PATH =
  'M0 92L36 14L60 88L96 98L182 80L318 36L496 4L438 104L432 172L362 116L326 204L262 132L216 220L162 152L104 186L56 200L0 296L-56 200L-104 186L-162 152L-216 220L-262 132L-326 204L-362 116L-432 172L-438 104L-496 4L-318 36L-182 80L-96 98L-60 88L-36 14Z';

export function BatMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={`batmark ${className}`} viewBox="-500 0 1000 300" width={size} height={(size * 300) / 1000} aria-hidden="true">
      <defs>
        <linearGradient id="bm-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".45" stopColor="#c9ccd3" />
          <stop offset=".62" stopColor="#7f848d" />
          <stop offset="1" stopColor="#dfe1e6" />
        </linearGradient>
      </defs>
      <path d={PATH} fill="url(#bm-g)" />
    </svg>
  );
}

export function Bat3D({ width = 320, className = '' }: { width?: number; className?: string }) {
  const src = width > 600 ? '/bat-3d-1200.webp' : width > 320 ? '/bat-3d-600.webp' : '/bat-3d-320.webp';
  return <img className={`bat3d ${className}`} src={src} width={width} alt="" draggable={false} decoding="async" />;
}

export function Wordmark({ className = '' }: { className?: string }) {
  return <span className={`wordmark ${className}`}>SHADER</span>;
}
