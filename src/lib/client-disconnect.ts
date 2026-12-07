/**
 * True for the errors Node raises when a visitor's connection closes while a
 * request is still being answered: a closed tab, a cancelled fetch, a phone
 * losing signal. Node reports these as `Error: aborted` with code ECONNRESET
 * (or EPIPE when writing to a closed socket). They say nothing about the
 * server's health, so they must never crash the process or fill the error log.
 */
const DISCONNECT_CODES = new Set(["ECONNRESET", "EPIPE", "ECONNABORTED", "ERR_STREAM_PREMATURE_CLOSE"]);

export function isClientDisconnect(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const { code, message } = err as { code?: unknown; message?: unknown };
  if (typeof code === "string" && DISCONNECT_CODES.has(code)) return true;
  return message === "aborted";
}
