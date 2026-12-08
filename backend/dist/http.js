"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HttpError = void 0;
exports.asyncHandler = asyncHandler;
exports.errorBody = errorBody;
/** Lets async route handlers throw: the error reaches Express' error handler. */
function asyncHandler(handler) {
    return (req, res, next) => {
        handler(req, res, next).catch(next);
    };
}
/** An expected problem with a status code the caller should see (400, 404, 409 ...). */
class HttpError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
exports.HttpError = HttpError;
/** Error body the storefront shows to the buyer (it reads `message`). */
function errorBody(message) {
    return { message, error: message };
}
