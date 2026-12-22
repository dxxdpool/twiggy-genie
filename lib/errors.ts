/** A problem the caller should hear about. Any other error is a bug or an outage and stays private. */
export class AppError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}
