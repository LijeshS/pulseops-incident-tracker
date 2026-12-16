import { ValidationError } from '../errors/AppError.js';

/**
 * Validates req.params / req.query / req.body against Zod schemas.
 * Parsed values land on req.validated (req.query is read-only in Express 5).
 */
export const validateRequest = (schemas) => (req, res, next) => {
  req.validated = {};
  const details = [];

  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (result.success) {
      req.validated[part] = result.data;
    } else {
      for (const issue of result.error.issues) {
        details.push({ in: part, field: issue.path.join('.'), message: issue.message });
      }
    }
  }

  next(details.length ? new ValidationError('Request validation failed.', details) : undefined);
};
