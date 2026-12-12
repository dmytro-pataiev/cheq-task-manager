import styles from './App.module.css';
import { ApiStatus } from './components/ApiStatus';
import { TaskForm } from './components/TaskForm';
import { TaskList } from './components/TaskList';
import { useApiHealth } from './hooks/useApiHealth';
import { useTasks } from './hooks/useTasks';

export function App() {
  const health = useApiHealth();
  const { tasks, loading, saving, listError, refresh, add } = useTasks();
  const busy = loading || saving;

  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brand}>
            <span className={styles.brandIcon} aria-hidden="true">✓</span>
            Task Manager
          </div>
          <ApiStatus health={health} />
        </div>
      </header>
      <main className={styles.main}>
        <h1>Your tasks</h1>
        <section className={styles.card} aria-label="Create a task">
          <TaskForm onAdd={add} saving={saving} busy={busy} />
        </section>
        <section className={styles.card} aria-labelledby="task-list-heading">
          <div className={styles.listHeader}>
            <h2 id="task-list-heading">All tasks {!loading && !listError && <span>{tasks.length}</span>}</h2>
            <button type="button" className={styles.secondary} onClick={refresh} disabled={busy}>
              <span aria-hidden="true">↻</span> Refresh
            </button>
          </div>
          <TaskList tasks={tasks} loading={loading} error={listError} />
        </section>
      </main>
    </>
  );
}
