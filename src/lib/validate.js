export function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = Object.fromEntries(
      result.error.issues.map((issue) => [issue.path.join(".") || "_", issue.message]),
    );
    const err = new Error("Data yang dikirim belum lengkap atau tidak valid.");
    err.status = 400;
    err.code = "VALIDATION_ERROR";
    err.details = details;
    throw err;
  }
  return result.data;
}
