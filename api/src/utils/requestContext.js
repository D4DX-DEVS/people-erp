/**
 * Per-request context available anywhere in the async call chain (model hooks
 * included) without threading `req` through every function.
 *
 * Used by the Application workflow history: its pre-save hook needs to know
 * who made a status / stage change and to group several saves made by one
 * request into a single undoable step.
 */
const { AsyncLocalStorage } = require('async_hooks');
const crypto = require('crypto');

const storage = new AsyncLocalStorage();

/** Express middleware: open a context for the rest of the request. */
function requestContextMiddleware(req, res, next) {
  storage.run({ req, id: crypto.randomUUID() }, next);
}

/** The current request context ({ req, id }) or undefined outside a request. */
function getRequestContext() {
  return storage.getStore();
}

module.exports = { requestContextMiddleware, getRequestContext };
