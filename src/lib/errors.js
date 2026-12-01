export class AppError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errors = Object.freeze({
  unauthenticated: () =>
    new AppError(401, "UNAUTHENTICATED", "Sesi Anda tidak valid atau sudah berakhir.", {}),
  forbidden: () =>
    new AppError(403, "FORBIDDEN_ROLE", "Akses ini hanya tersedia untuk admin.", {}),
  validation: (details = {}) =>
    new AppError(400, "VALIDATION_ERROR", "Data yang dikirim belum lengkap atau tidak valid.", details),
  notFound: (message = "Data tidak ditemukan.") =>
    new AppError(404, "NOT_FOUND", message, {}),
  conflict: (code, message, details = {}) =>
    new AppError(409, code, message, details),
  unavailable: () =>
    new AppError(503, "SERVICE_UNAVAILABLE", "Layanan sementara tidak tersedia.", {}),
});
