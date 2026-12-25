export class HttpError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'REQUEST_ERROR') {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function badRequest(message: string, code = 'BAD_REQUEST'): HttpError {
  return new HttpError(400, message, code);
}

export function notFound(message = 'Resource not found'): HttpError {
  return new HttpError(404, message, 'NOT_FOUND');
}

export function conflict(message: string, code = 'CONFLICT'): HttpError {
  return new HttpError(409, message, code);
}
