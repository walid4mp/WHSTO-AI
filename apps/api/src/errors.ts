/** An error the client may see. `code` maps to a translated message in @whsto/core. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  constructor(status: number, code: string, details: Record<string, unknown> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const notFound = () => new AppError(404, 'not_found');
