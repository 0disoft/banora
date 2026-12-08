import { RecordController } from '@0disoft/banora';
import type { BoardSnapshot, ViewerView } from '@0disoft/banora';
import type { CourseBundle, PreparedCourseLesson } from '@0disoft/banora/course';
import { exportCourseLesson, exportCoursePreview } from '@0disoft/banora/course-lesson';
import { Board as ReactBoard, useRecordState } from '@0disoft/banora-react';
import { Board as VueBoard, useRecordState as useVueRecord } from '@0disoft/banora-vue';
import { Board as SvelteBoard, createRecordStore } from '@0disoft/banora-svelte';

export const controller = new RecordController();
export const consumers = [
  ReactBoard,
  VueBoard,
  SvelteBoard,
  useRecordState,
  useVueRecord,
  createRecordStore,
];
export const preview = (lesson: PreparedCourseLesson) => exportCoursePreview(lesson);
export const lesson = (portable: CourseBundle) => exportCourseLesson(JSON.stringify(portable));
export type Host = { state: BoardSnapshot; viewer?: ViewerView };
