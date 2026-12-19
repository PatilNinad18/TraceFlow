export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export class NotImplementedError extends HttpError {
  constructor(module: string) {
    super(501, module + " is awaiting Code0 implementation");
  }
}
