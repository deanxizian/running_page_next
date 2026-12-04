import { useLayoutEffect, useRef, useState } from 'react';
import type { HomeMapLayout } from '@/entities/activity/lib/route';

const MOBILE_MAP_QUERY =
  '(max-width: 760px), (pointer: coarse) and (max-height: 520px)';
const DESKTOP_LAYOUT = { scale: 1.04 };
const MOBILE_LAYOUT = { scale: 0.92 };
// Map content widths in CSS pixels. The extra inset fades out between them.
const FULL_INSET_WIDTH = 288;
const NO_EXTRA_INSET_WIDTH = 320;

export function useHomeMapLayout() {
  const panelRef = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<HomeMapLayout>();

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const media = window.matchMedia(MOBILE_MAP_QUERY);
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = panel;
      if (!width || !height) return;
      if (!media.matches || width >= NO_EXTRA_INSET_WIDTH) {
        setLayout(media.matches ? MOBILE_LAYOUT : DESKTOP_LAYOUT);
        return;
      }
      const weight = Math.min(
        1,
        (NO_EXTRA_INSET_WIDTH - width) /
          (NO_EXTRA_INSET_WIDTH - FULL_INSET_WIDTH)
      );
      setLayout((previous) =>
        previous?.narrowViewport?.width === width &&
        previous.narrowViewport.height === height
          ? previous
          : { ...MOBILE_LAYOUT, narrowViewport: { width, height, weight } }
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    media.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', measure);
    };
  }, []);

  return { panelRef, layout };
}
