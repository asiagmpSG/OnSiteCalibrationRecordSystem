/** Settings read from environment variables (apps/api/.env on the laptop, Render's settings when hosted). */
export const config = {
  port: Number(process.env.PORT ?? 4000),
  // Postgres address: the Neon branch of the calibration lab database.
  databaseUrl: process.env.DATABASE_URL,
  maxUploadBytes: 20 * 1024 * 1024,
};
