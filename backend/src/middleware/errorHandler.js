import { AppError, NotFoundError, ValidationError } from '../errors/AppError.js';

function normalise(err) {
  if (err instanceof AppError) return err;
  if (err.type === 'entity.parse.failed') return new ValidationError('Malformed JSON body.');
  if (err.type === 'entity.too.large') return new ValidationError('Request body is too large.');
  if (err.type === 'charset.unsupported' || err.type === 'encoding.unsupported') {
    return new ValidationError('Unsupported request body charset or encoding.');
  }
  if (err instanceof URIError && err.status === 400) {
    return new ValidationError('Malformed percent-encoding in the request URL.');
  }
  if (err.name === 'ValidationError' && err.errors) {
    return new ValidationError(
      'Request validation failed.',
      Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })),
    );
  }
  if (err.name === 'CastError') {
    return new ValidationError('Request validation failed.', [{ field: err.path }]);
  }
  if (err.status === 400 && err.expose) return new ValidationError(err.message);
  return null;
}

export function notFound(req, res, next) {
  next(new NotFoundError('ROUTE_NOT_FOUND', `No route for ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let known = normalise(err);
  if (!known) {
    console.error('[error]', err);
    known = new AppError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.');
  }
  res.status(known.status).json({
    success: false,
    error: { code: known.code, message: known.message, details: known.details },
  });
}
