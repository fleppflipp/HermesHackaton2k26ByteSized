import type { ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { AppError } from "../errors/AppError.js";

function clientError(error: unknown): AppError | undefined {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof ZodError || error instanceof mongoose.Error.ValidationError) {
    return new AppError(400, "Request validation failed", "VALIDATION_ERROR");
  }

  if (error instanceof Error && "type" in error) {
    switch (error.type) {
      case "entity.parse.failed":
        return new AppError(400, "Invalid JSON body", "INVALID_JSON");
      case "entity.too.large":
        return new AppError(413, "Request body is too large", "PAYLOAD_TOO_LARGE");
      case "charset.unsupported":
      case "encoding.unsupported":
        return new AppError(415, "Unsupported request encoding", "UNSUPPORTED_ENCODING");
      case "request.aborted":
      case "request.size.invalid":
        return new AppError(400, "Invalid request body", "INVALID_BODY");
    }
  }
}

export const errorMiddleware: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const expectedError = clientError(error);
  if (expectedError) {
    res.status(expectedError.status).json({ error: expectedError.message, code: expectedError.code });
    return;
  }

  req.log.error({ err: error }, "Unexpected request error");
  res.status(500).json({ error: "Internal server error", code: "INTERNAL_ERROR" });
};
