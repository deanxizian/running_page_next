import styles from '../style.module.css';

type MapErrorOverlayProps = {
  message: string;
  onRetry: () => void;
};

const MapErrorOverlay = ({ message, onRetry }: MapErrorOverlayProps) => (
  <div className={styles.mapErrorNotification}>
    <span>{message}</span>
    <button type="button" onClick={onRetry}>
      重试地图
    </button>
  </div>
);

export { MapErrorOverlay };
