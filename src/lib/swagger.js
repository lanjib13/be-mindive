// ============================================================================
// Mindive — Swagger UI OpenAPI Loader
// Memuat openapi.yml dari root proyek, menetapkan localhost sebagai server
// default agar "Try it out" langsung bekerja, dan menambahkan /dev/login.
// ============================================================================

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const openApiPath = path.resolve(__dirname, "..", "..", "..", "openapi.yml");

export function loadOpenApiSpec(port = Number(process.env.PORT || 4000)) {
  const raw = fs.readFileSync(openApiPath, "utf8");
  const spec = YAML.parse(raw);

  // Tempatkan server lokal di urutan pertama agar "Try it out" langsung menuju localhost
  spec.servers = [
    {
      url: `http://localhost:${port}/api`,
      description: "Local Development (Role B — Active)",
    },
    ...(spec.servers ?? []).filter(
      (s) => !String(s.url).includes("localhost")
    ),
  ];

  // Tambahkan tag & endpoint /dev/login di urutan paling atas agar mudah ambil Bearer JWT
  spec.tags = [
    {
      name: "Dev Auth (Quick Login)",
      description:
        "Helper lokal untuk mengambil Bearer access_token dari Supabase Auth. Jalankan /dev/login -> salin access_token -> klik tombol Authorize di kanan atas.",
    },
    ...(spec.tags ?? []),
  ];

  spec.paths = {
    "/dev/login": {
      post: {
        tags: ["Dev Auth (Quick Login)"],
        summary: "Login cepat untuk ambil Bearer JWT (Testing Lokal)",
        description:
          "Gunakan akun demo `admin@gmail.com` / `admin1234`, lalu salin nilai `access_token` ke tombol **Authorize** di kanan atas Swagger UI.",
        security: [],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
              example: {
                email: "admin@gmail.com",
                password: "admin1234",
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Berhasil login — salin access_token ke tombol Authorize",
          },
          "401": {
            description: "Email atau password salah",
          },
        },
      },
    },
    ...(spec.paths ?? {}),
  };

  // Perbarui contoh email di /auth/register & /auth/login agar langsung valid di Supabase Auth
  const registerEx =
    spec.paths?.["/auth/register"]?.post?.requestBody?.content?.[
      "application/json"
    ]?.example;
  if (registerEx && typeof registerEx === "object") {
    registerEx.email = "rani.demo@gmail.com";
  }
  const loginEx =
    spec.paths?.["/auth/login"]?.post?.requestBody?.content?.[
      "application/json"
    ]?.example;
  if (loginEx && typeof loginEx === "object") {
    loginEx.email = "admin@gmail.com";
    loginEx.password = "admin1234";
  }

  return spec;
}
