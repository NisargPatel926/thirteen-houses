import { test } from "node:test";
import assert from "node:assert/strict";
import { audit } from "../tools/region/audit.mjs";

test("nothing in the region stands in anything else", async () => {
  const { list, things, trees } = await audit();
  assert.ok(things > 2000 && trees > 50000, "the region is built up");
  assert.deepEqual(list, []);
});
