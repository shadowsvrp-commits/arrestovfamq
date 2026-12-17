import { redirect } from 'next/navigation';

// Вкладку «Программы» убрали: главная SHADER — это ваши серверы.
export default function AppsPage() {
  redirect('/shader');
}
