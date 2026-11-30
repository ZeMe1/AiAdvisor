import { z } from 'zod';

export const analyticsQuerySchema = z.object({
  period: z.enum(['7d', '14d', '30d', '90d', 'semester']).optional().default('14d'),
  program: z.string().trim().max(200, 'Program filter cannot exceed 200 characters').optional().default('all'),
  group: z.string().trim().max(100, 'Group filter cannot exceed 100 characters').optional().default('all'),
});

export const previewReportQuerySchema = z.object({
  semester: z.string().trim().max(60, 'Semester filter cannot exceed 60 characters').optional().default('current'),
});

export const exportReportQuerySchema = z.object({
  format: z.enum(['csv', 'pdf']).optional().default('csv'),
  semester: z.string().trim().max(60, 'Semester filter cannot exceed 60 characters').optional().default('current'),
});

export const groupIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Group ID must be a positive integer'),
});

export const auditLogsQuerySchema = z.object({
  action: z.string().trim().max(100).optional().default('all'),
  status: z.enum(['all', 'SUCCESS', 'DENIED', 'FAILURE']).optional().default('all'),
  actor: z.string().trim().max(255).optional().default(''),
  from: z.string().trim().max(40).optional().default(''),
  to: z.string().trim().max(40).optional().default(''),
  limit: z.coerce.number().int().min(1).max(500).optional().default(100),
});
