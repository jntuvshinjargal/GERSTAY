import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: [".env.local", ".env"] });

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL! },
  // PostGIS owns these; keep drizzle-kit from trying to manage them.
  extensionsFilters: ["postgis"],
  strict: true,
  verbose: true,
});
