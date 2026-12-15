import { startTransition, type FormEvent } from 'react';

/**
 * Отправка формы в useActionState без автоматической очистки полей.
 * React 19 сбрасывает форму с `action={...}` после каждого ответа — при ошибке человек терял введённое.
 */
export function keepValues(dispatch: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const form = new FormData(e.currentTarget, submitter);
    startTransition(() => dispatch(form));
  };
}
