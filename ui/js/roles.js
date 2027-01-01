// Uygulamanın üç kullanılış biçimi: öğrenci, öğretmen, normal.
import { app } from './app.js';

/** Ekrandaki sırasıyla. */
export const ROLES = ['student', 'teacher', 'normal'];
export const ROLE_ICONS = { student: 'student', teacher: 'teacher', normal: 'steps' };

export const isStudent = () => app.profile?.role === 'student';
export const isTeacher = () => app.profile?.role === 'teacher';

/** Öğretmene sorulan sınıf düzeyleri ve alışılmış yaşları. */
export const CLASS_LEVELS = {
  preschool: [4, 6], primary: [6, 10], middle: [10, 14], high: [14, 18], university: [18, 24], adult: [], mixed: [],
};
