export class DemoHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }

  static badRequest(message: string): DemoHttpError {
    return new DemoHttpError(400, message);
  }

  static validation(fields: Record<string, string>): DemoHttpError {
    return new DemoHttpError(400, "Campos inválidos", fields);
  }

  static forbidden(message: string): DemoHttpError {
    return new DemoHttpError(403, message);
  }

  static notFound(message: string): DemoHttpError {
    return new DemoHttpError(404, message);
  }
}
