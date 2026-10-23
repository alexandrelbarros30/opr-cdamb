import { test } from "node:test";
import assert from "node:assert/strict";
import { annotationData } from "./sei-annotation";

test("never reuse the SEI prefix 350007 as a cached RG", () => {
  assert.equal(annotationData("350007/026758/2026", [
    { processo: "350007/026758/2026", numero: "143837305", rg: "350007" },
  ]), undefined);
});

test("reuse authorization and RG only for the exact SEI regardless of prefix", () => {
  assert.deepEqual(annotationData("SEI-350007/024399/2026", [
    { processo: "350007/024399/2026", numero: "142462951", rg: "112.996" },
  ]), { numero: "142462951", rg: "112996" });
});
test("never borrow authorization from another process or incomplete data", () => {
  assert.equal(annotationData("350007/024399/2026", [
    { processo: "350007/024400/2026", numero: "142462951", rg: "112996" },
    { processo: "350007/024399/2026", numero: "142462951", rg: "" },
  ]), undefined);
});