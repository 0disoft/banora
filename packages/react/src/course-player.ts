import { createElement, useCallback } from 'react';
import { mountCoursePlayer } from '@0disoft/banora/course-player';
import type { CoursePlayerOptions } from '@0disoft/banora/course-player';

export function CoursePlayer({ options }: { options: CoursePlayerOptions }) {
  const host = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      const player = mountCoursePlayer(node, options);
      return () => player.dispose();
    },
    [options],
  );
  return createElement('div', { ref: host });
}
