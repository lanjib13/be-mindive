import { describe, expect, it } from "vitest";
import { AppError } from "../src/lib/errors.js";

describe("A — error contract", () => {
  it("mengembalikan kode role dan respons error terstruktur", () => {
    const error = new AppError(403, "FORBIDDEN_ROLE", "Akses ini hanya tersedia untuk admin.", {});
    expect(error.status).toBe(403);
    expect(error.code).toBe("FORBIDDEN_ROLE");
  });
});
