const test = require("node:test");
const assert = require("node:assert/strict");
const { userFacingError } = require("../lib/bot");

test("reports Instagram access and format errors as Instagram errors", () => {
  const message = [
    "WARNING: [Instagram] DcgxqDkFIf0: Instagram API is not granting access",
    "ERROR: [Instagram] Dcgxm1wRIMx: No video formats found!"
  ].join("\n");

  assert.match(userFacingError(new Error(message)), /^⚠️ Instagram/);
  assert.doesNotMatch(userFacingError(new Error(message)), /YouTube/);
});

test("keeps YouTube format errors classified as YouTube errors", () => {
  assert.match(
    userFacingError(new Error("ERROR: [youtube] No video formats found!")),
    /^⚠️ YouTube/
  );
});
