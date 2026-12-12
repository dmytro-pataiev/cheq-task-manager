import { useRef, useState, type FormEvent } from 'react';
import styles from '../App.module.css';

interface Props {
  onAdd: (title: string) => Promise<void>;
  busy: boolean;
  saving: boolean;
}

export function TaskForm({ onAdd, busy, saving }: Props) {
  const [title, setTitle] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setSubmitError('');
    const value = title.trim();
    if (!value) {
      setFieldError('Enter a task title.');
      input.current?.focus();
      return;
    }
    try {
      await onAdd(value);
      setTitle('');
      input.current?.focus();
    } catch (error) {
      setSubmitError(error instanceof Error && error.name === 'Error'
        ? error.message
        : 'Could not add the task. Please try again.');
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate aria-busy={saving}>
      <label className={styles.label} htmlFor="task-title">Task title</label>
      <div className={styles.formRow}>
        <input
          ref={input}
          id="task-title"
          value={title}
          onChange={event => {
            setTitle(event.target.value);
            setFieldError('');
            setSubmitError('');
          }}
          placeholder="e.g. Review release notes"
          required
          readOnly={saving}
          aria-invalid={Boolean(fieldError)}
          aria-describedby={fieldError ? 'task-title-error' : undefined}
        />
        <button className={styles.primary} type="submit" disabled={busy}>
          <span aria-hidden="true">+</span> {saving ? 'Adding…' : 'Add task'}
        </button>
      </div>
      {fieldError && <p id="task-title-error" className={styles.fieldError} role="alert">{fieldError}</p>}
      {submitError && <p className={styles.fieldError} role="alert">{submitError}</p>}
    </form>
  );
}
