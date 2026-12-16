export class AppError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message, details = [], code = 'VALIDATION_ERROR') {
    super(400, code, message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(code, message, details = []) {
    super(404, code, message, details);
  }
}

export class ConflictError extends AppError {
  constructor(code, message, details = []) {
    super(409, code, message, details);
  }
}
