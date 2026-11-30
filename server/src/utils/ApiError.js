// An error that carries an HTTP status code. Throw it anywhere, e.g.
//   throw new ApiError(404, 'Ride not found');
// and the central error handler turns it into a JSON response.
export class ApiError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details; // optional extra info, e.g. which fields failed validation
  }
}
