/** Errors the service layer throws. The route layer maps them to HTTP responses. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly extra: Record<string, unknown> = {}
  ) {
    super(message);
    
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string) {
    super(404, "NOT_FOUND", `${resource} not found`);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, extra: Record<string, unknown> = {}) {
    super(409, "CONFLICT", message, extra);
  }
}

/** Thrown by repositories when the database rejects an overlapping appointment. */
export class ExclusionViolationError extends Error {
  constructor() {
    super("Exclusion constraint violated");
    this.name = "ExclusionViolationError";
  }
}

/** Thrown by repositories when the database rejects a duplicate. */
export class UniqueViolationError extends Error {
  constructor() {
    super("Unique constraint violated");
    this.name = "UniqueViolationError";
  }
}


export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(401, "UNAUTHORIZED", message);
  }
}