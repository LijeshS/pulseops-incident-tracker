import { z } from 'zod';
import { SEVERITIES } from '../domain/constants.js';
import { idParams, pagination, service } from './common.js';

const step = z.strictObject({
  stepOrder: z.number().int().min(1),
  instruction: z.string().trim().min(1).max(1000),
  commandHint: z.string().max(2000).default(''),
});

const fields = {
  title: z.string().trim().min(3).max(160),
  service,
  severityDefault: z.enum(SEVERITIES),
  steps: z
    .array(step)
    .min(1)
    .refine((steps) => new Set(steps.map((s) => s.stepOrder)).size === steps.length, {
      message: 'stepOrder must be unique within a runbook',
    }),
};

export const list = { query: z.strictObject({ ...pagination, service: service.optional() }) };
export const byId = { params: idParams };
export const create = { body: z.strictObject(fields) };
export const update = {
  params: idParams,
  body: z
    .strictObject(fields)
    .partial()
    .refine((body) => Object.keys(body).length > 0, { message: 'Provide at least one field to update' }),
};
