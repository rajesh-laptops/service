import { AppError } from "@lsc/server";

/**
 * Finish a scheduled job with a clear, logged error before the platform's hard limit (120 s),
 * instead of being killed silently. The job's writes are idempotent, so the backup schedule
 * (Firebase) or the next run completes anything left unfinished.
 */
export function withDeadline<T>(job: Promise<T>, ms: number, name: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    job.finally(() => clearTimeout(timer)),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new AppError("INTERNAL", `${name} did not finish within ${Math.round(ms / 1000)} s`, { expose: true })), ms);
    }),
  ]);
}
