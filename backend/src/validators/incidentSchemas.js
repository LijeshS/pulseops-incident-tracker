import { z } from 'zod';
import { SEVERITIES, STATUSES } from '../domain/constants.js';
import { idParams, objectId, pagination, person, service } from './common.js';

const title = z.string().trim().min(3).max(200);
const severity = z.enum(SEVERITIES);

export const list = {
  query: z.strictObject({
    ...pagination,
    status: z.enum(STATUSES).optional(),
    severity: severity.optional(),
    service: service.optional(),
  }),
};

export const metrics = {
  query: z
    .strictObject({
      service: service.optional(),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
    })
    .refine((q) => !q.from || !q.to || q.from <= q.to, {
      message: '"from" must not be after "to"',
      path: ['from'],
    }),
};

export const byId = { params: idParams };

export const create = {
  body: z.strictObject({
    title,
    service,
    commander: person,
    author: person,
    severity: severity.optional(),
    runbookId: objectId.optional(),
  }),
};

export const update = {
  params: idParams,
  body: z
    .strictObject({
      author: person,
      title: title.optional(),
      service: service.optional(),
      severity: severity.optional(),
      commander: person.optional(),
      rootCause: z.string().trim().min(1).max(10000).optional(),
      runbookId: objectId.optional(),
    })
    .refine((body) => Object.keys(body).length > 1, {
      message: 'Provide at least one field to update',
    }),
};

// Blank note/rootCause pass through as "" so the state machine can answer with its specific error code.
export const status = {
  params: idParams,
  body: z.strictObject({
    status: z.enum(STATUSES),
    author: person,
    note: z.string().trim().max(4900).optional(),
    rootCause: z.string().trim().max(10000).optional(),
  }),
};

export const checklist = {
  params: z.object({ id: objectId, stepOrder: z.coerce.number().int().min(1) }),
  body: z.strictObject({ completed: z.boolean(), author: person }),
};

export const note = {
  params: idParams,
  body: z.strictObject({ note: z.string().trim().min(1).max(5000), author: person }),
};
