import { AppWindow, BookOpen, Download, Gamepad2, Globe, MessagesSquare, Music, Shield, Wrench } from 'lucide-react';
import { BatMark } from './Bat';

export const APP_ICONS = ['app', 'arrestov', 'bat', 'download', 'globe', 'game', 'chat', 'music', 'book', 'shield', 'tool'] as const;

const LUCIDE = { app: AppWindow, download: Download, globe: Globe, game: Gamepad2, chat: MessagesSquare, music: Music, book: BookOpen, shield: Shield, tool: Wrench };

/** Значок программы в каталоге SHADER. */
export function AppIcon({ icon, size = 26 }: { icon: string; size?: number }) {
  if (icon === 'arrestov') return <img src="/brand/logo-96.webp" width={size + 14} height={size + 14} alt="" className="sh-app__logo" />;
  if (icon === 'bat') return <BatMark size={size + 16} />;
  const Icon = LUCIDE[icon as keyof typeof LUCIDE] ?? AppWindow;
  return <Icon size={size} aria-hidden="true" />;
}
