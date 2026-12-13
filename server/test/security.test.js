import test from "node:test";
import assert from "node:assert/strict";

import {
  sanitizeMongoInput,
  sanitizeRequestInput,
} from "../middlewares/security.js";
import { validateObjectId } from "../middlewares/validate.js";

test("sanitizeMongoInput removes operators and dotted keys", () => {
  const result = sanitizeMongoInput({
    email: { $gt: "" },
    "profile.name": "x",
    nested: [{ $where: "1" }, { safe: "yes" }],
    number: 5,
  });

  assert.deepEqual(result, {
    email: {},
    nested: [{}, { safe: "yes" }],
    number: 5,
  });
});

test("validateObjectId accepts real ids and rejects operators", () => {
  assert.equal(validateObjectId("507f1f77bcf86cd799439011"), true);
  assert.equal(validateObjectId("not-an-id"), false);
  assert.equal(validateObjectId({ $ne: null }), false);
});

test("sanitizeRequestInput scrubs Express 5 re-parsed query objects", () => {
  // Express 5 exposes req.query as a prototype getter that re-parses the URL
  // on every access, so deleting keys on the returned object is ineffective.
  const prototype = {};
  Object.defineProperty(prototype, "query", {
    configurable: true,
    get() {
      return { $where: "1", "profile.name": "x", search: "ok" };
    },
  });

  const req = Object.create(prototype);
  req.body = { email: { $gt: "" }, title: "ok" };

  let called = false;
  sanitizeRequestInput(req, {}, () => {
    called = true;
  });

  assert.equal(called, true);
  assert.deepEqual(req.body, { email: {}, title: "ok" });
  assert.deepEqual(req.query, { search: "ok" });
});
