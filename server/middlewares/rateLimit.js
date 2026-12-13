import { ipKeyGenerator } from "express-rate-limit";

/**
 * Key generator shared by every rate limiter.
 *
 * Express exposes `request.ip` through a getter that depends on the underlying
 * socket. When a browser aborts a request (for example React StrictMode's
 * double-mount), the connection can be destroyed before the rate limiter runs,
 * so `request.ip` is `undefined`. Draft-8 headers hash the key, and
 * express-rate-limit validates the IP only once and swallows that validation
 * error, which used to crash with `ERR_INVALID_ARG_TYPE` when hashing
 * `undefined`. Falling back to the socket address (or a constant) keeps the
 * limiter working and never leaks the raw IP.
 */
export function clientKeyGenerator(request) {
  const ip =
    request.ip ||
    request.socket?.remoteAddress ||
    request.connection?.remoteAddress ||
    "0.0.0.0";

  return ipKeyGenerator(ip);
}
