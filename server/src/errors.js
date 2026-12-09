class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
const bad = (msg, details) => new AppError(400, msg, details);
const notFound = (msg = 'Rekod tidak dijumpai') => new AppError(404, msg);
const conflict = (msg, details) => new AppError(409, msg, details);
const forbidden = (msg = 'Anda tidak mempunyai kebenaran untuk tindakan ini') => new AppError(403, msg);

module.exports = { AppError, bad, notFound, conflict, forbidden };
