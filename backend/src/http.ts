import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Lets async route handlers throw: the error reaches Express' error handler. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

/** Error body the storefront shows to the buyer (it reads `message`). */
export function errorBody(message: string): { message: string; error: string } {
  return { message, error: message };
}
