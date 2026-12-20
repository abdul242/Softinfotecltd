import { NotAuthenticatedError } from "./getSetServerSession";

export function getHttpErrorStatus(error: unknown, fallback = 400): number {
  return error instanceof NotAuthenticatedError ? 401 : fallback;
}

