import { z } from 'zod';

export const coursesQuerySchema = z.object({
  search: z.string().trim().max(200, 'Search query cannot exceed 200 characters').optional().default(''),
});

export const courseCodeParamSchema = z.object({
  code: z.string().trim().min(2, 'Course code must be at least 2 characters').max(50, 'Course code cannot exceed 50 characters'),
});

export const createCourseSchema = z.object({
  code: z.string().trim().min(2, 'Course code must be at least 2 characters').max(50, 'Course code cannot exceed 50 characters'),
  name: z.string().trim().min(2, 'Course title must be at least 2 characters').max(255, 'Course title cannot exceed 255 characters'),
  ects: z.coerce.number().min(0, 'ECTS credits cannot be negative').max(30, 'ECTS credits cannot exceed 30').default(5),
  description: z.string().trim().max(2000, 'Description cannot exceed 2000 characters').optional().default(''),
});

export const updateCourseSchema = z.object({
  name: z.string().trim().min(2, 'Course title must be at least 2 characters').max(255, 'Course title cannot exceed 255 characters'),
  ects: z.coerce.number().min(0, 'ECTS credits cannot be negative').max(30, 'ECTS credits cannot exceed 30'),
  description: z.string().trim().max(2000, 'Description cannot exceed 2000 characters').optional().default(''),
});

export const prerequisitesQuerySchema = z.object({
  search: z.string().trim().max(100, 'Search query cannot exceed 100 characters').optional().default(''),
});

export const addPrerequisiteSchema = z.object({
  courseCode: z.string().trim().min(2, 'Target course code is required').max(32, 'Target course code cannot exceed 32 characters'),
  prereqCode: z.string().trim().min(2, 'Required course code is required').max(32, 'Required course code cannot exceed 32 characters'),
  minGrade: z.enum(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D']).default('D'),
  type: z.enum(['prerequisite', 'corequisite']).default('prerequisite'),
});

export const deletePrerequisiteQuerySchema = z.object({
  courseCode: z.string().trim().min(2, 'courseCode query parameter is required').max(32),
  prereqCode: z.string().trim().min(2, 'prereqCode query parameter is required').max(32),
});

export const parseTranscriptFileSchema = z.object({
  filename: z.string().trim().min(1, 'Filename is required').max(255, 'Filename cannot exceed 255 characters'),
  fileBase64: z.string().min(1, 'File content is required'),
});

export const confirmTranscriptCourseItemSchema = z.object({
  code: z.string().trim().min(1, 'Course code is required').max(50),
  grade: z.string().trim().min(1, 'Grade is required').max(8),
  semester: z.coerce.number().int().min(1, 'Semester must be between 1 and 12').max(12, 'Semester must be between 1 and 12').default(1),
  ects: z.coerce.number().min(0).max(30).optional(),
  name: z.string().trim().max(255).optional(),
});

export const confirmTranscriptSchema = z.object({
  filename: z.string().trim().max(255).optional().default('Manual Entry'),
  fileType: z.enum(['pdf', 'xlsx', 'csv', 'manual']).optional().default('manual'),
  courses: z
    .array(confirmTranscriptCourseItemSchema)
    .min(1, 'At least one course is required to confirm')
    .max(200, 'Cannot import more than 200 courses at once'),
});

export const manualTranscriptEntrySchema = z.object({
  code: z.string().trim().min(2, 'Course code is required').max(50),
  grade: z.string().trim().min(1, 'Grade is required').max(8),
  semester: z.coerce.number().int().min(1, 'Semester must be between 1 and 12').max(12, 'Semester must be between 1 and 12').default(1),
});

export const transcriptIdParamSchema = z.object({
  id: z.coerce.number().int().positive('ID must be a positive integer'),
});
