"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.asyncHandler = asyncHandler;
exports.errorBody = errorBody;
/** Lets async route handlers throw: the error reaches Express' error handler. */
function asyncHandler(handler) {
    return (req, res, next) => {
        handler(req, res, next).catch(next);
    };
}
/** Error body the storefront shows to the buyer (it reads `message`). */
function errorBody(message) {
    return { message, error: message };
}
