import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeBody } from "../src/lib/content.ts";

test("sanitizes unsafe markup and preserves safe discussion formatting", () => {
  const result = sanitizeBody(
    '<p>Hello <strong>team</strong></p><script>alert(1)</script><a href="javascript:alert(2)">open</a>',
  );

  assert.equal(result, "<p>Hello <strong>team</strong></p><a>open</a>");
});

test("removes embedded event handlers from allowed links", () => {
  const result = sanitizeBody(
    '<a href="https://example.com" onclick="alert(1)">resource</a>',
  );

  assert.equal(result, '<a href="https://example.com">resource</a>');
});
