// ============================================================================
// Mindive — Role B Route & Validation Helpers
// Owner: B · Kompatibel dengan format error openapi.yml & errorHandler Role A
// ============================================================================

export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message
   * @param {Record<string, unknown>} [details]
   */
  constructor(status, code, message, details = undefined) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Ambil userId secara eksklusif dari req.auth (JWT).
 * DILARANG membaca user_id dari body/query/params (BACKEND-SPLIT.md §4.1).
 * @param {import('express').Request} req
 * @returns {string}
 */
export function requireUserId(req) {
  const userId = req.auth?.userId;
  if (!userId || typeof userId !== "string") {
    throw new HttpError(
      401,
      "UNAUTHORIZED",
      "Autentikasi diperlukan untuk mengakses sumber daya ini."
    );
  }
  return userId;
}

/**
 * Validasi payload dengan Zod schema; lempar 400 VALIDATION_ERROR bila gagal.
 * @template T
 * @param {import('zod').ZodType<T>} schema
 * @param {unknown} input
 * @returns {T}
 */
export function parseOrThrow(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fieldErrors = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".") || "_root";
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Data yang dikirim belum lengkap atau tidak valid.",
      fieldErrors
    );
  }
  return result.data;
}

/**
 * Pembungkus async route Express agar error diteruskan ke errorHandler.
 * @param {(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => Promise<void>} fn
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      if (err instanceof HttpError) {
        return res.status(err.status).json({
          error: {
            code: err.code,
            message: err.message,
            ...(err.details ? { details: err.details } : {}),
          },
        });
      }
      return next(err);
    });
  };
}

export function isValidUuid(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(id ?? "")
  );
}

export function assertUuid(id, field = "id") {
  if (!isValidUuid(id)) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      `Format ${field} tidak valid.`,
      { [field]: "Harus berupa UUID yang valid." }
    );
  }
  return id;
}

/**
 * Hitung rentang tanggal query dengan default 30 hari terakhir & maks 365 hari (FR-3).
 * @param {string | undefined} fromStr
 * @param {string | undefined} toStr
 */
export function resolveDateRange(fromStr, toStr, defaultDays = 30) {
  const today = new Date();
  const toIso = toStr ?? today.toISOString().slice(0, 10);

  let fromIso = fromStr;
  if (!fromIso) {
    const d = new Date(`${toIso}T00:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - (defaultDays - 1));
    fromIso = d.toISOString().slice(0, 10);
  }

  const fromDate = new Date(`${fromIso}T00:00:00.000Z`);
  const toDate = new Date(`${toIso}T00:00:00.000Z`);

  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new HttpError(
      400,
      "INVALID_DATE",
      "Format tanggal harus YYYY-MM-DD."
    );
  }
  if (fromDate > toDate) {
    throw new HttpError(
      400,
      "INVALID_DATE",
      "Tanggal mulai (from) tidak boleh lebih besar dari tanggal akhir (to)."
    );
  }

  const diffDays =
    Math.floor((toDate.getTime() - fromDate.getTime()) / (24 * 60 * 60 * 1000)) +
    1;
  if (diffDays > 365) {
    throw new HttpError(
      400,
      "INVALID_DATE",
      "Rentang pencarian maksimum adalah 365 hari."
    );
  }

  return { fromIso, toIso, fromDate, toDate };
}
