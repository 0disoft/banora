export {
  createStudyProject,
  exportStudyProject,
  exportStudySnapshot,
  openStudyProject,
  serializeStudyProject,
  STUDY_PROJECT_LIMITS,
} from './study-project.js';
export type {
  StudyMaterials,
  StudyProject,
  StudyProjectOptions,
  StudyProjectPosition,
} from './study-project.js';
export { prepareStudyProjectAsync } from './study-open.js';
export type { PreparedStudyProject } from './study-open.js';

export {
  type StudyDocument,
  migrateStudyDocument,
  exportLegacyStudyDocument,
  openStudyDocument,
  serializeStudyDocument,
} from './study-document.js';
