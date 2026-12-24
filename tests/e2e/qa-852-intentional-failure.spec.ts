import { expect, test } from "@playwright/test";

// Temporary QA-only negative control. Never merge this spec.
test("QA #852: intentional Playwright failure", () => {
  expect(1).toBe(2);
});
