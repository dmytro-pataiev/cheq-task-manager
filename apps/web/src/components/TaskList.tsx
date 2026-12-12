import type { Task } from '../api';
import styles from '../App.module.css';

const formatDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

interface Props {
  tasks: Task[];
  loading: boolean;
  error: boolean;
}

export function TaskList({ tasks, loading, error }: Props) {
  return (
    <div aria-busy={loading}>
      {error && (
        <div className={styles.alert} role="alert">
          <strong>Could not load tasks</strong>
          <span>Check your connection and use Refresh to try again.</span>
        </div>
      )}
      {loading && <div className={styles.state} role="status">Loading tasks…</div>}
      {!loading && !error && tasks.length === 0 && (
        <div className={styles.state}>
          <span className={styles.emptyIcon} aria-hidden="true">≡</span>
          <strong>No tasks yet</strong>
          <span>Add a task above to get started.</span>
        </div>
      )}
      {tasks.length > 0 && (
        <ul className={styles.tasks}>
          {tasks.map(task => (
            <li key={task.id}>
              <span className={styles.taskMark} aria-hidden="true" />
              <div className={styles.taskInfo}>
                <strong>{task.title}</strong>
                <time dateTime={task.createdAt}>{formatDate.format(new Date(task.createdAt))}</time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
