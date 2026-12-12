import type { Health } from '../hooks/useApiHealth';
import styles from '../App.module.css';

const labels = { checking: 'Checking API', online: 'API operational', offline: 'API offline' };

export function ApiStatus({ health }: { health: Health }) {
  return <span className={styles.health} data-status={health} role="status">{labels[health]}</span>;
}
