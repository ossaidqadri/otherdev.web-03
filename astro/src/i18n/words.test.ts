import { expect, it } from "vitest";
import { wordsOf } from "./words";

it("splits every word on a left-to-right page", () => {
  expect(wordsOf("Other Dev builds", "en")).toStrictEqual(["Other", "Dev", "builds"]);
});

it("keeps Latin names in order on a right-to-left page", () => {
  expect(wordsOf("تبني Other Dev منصات رقمية", "ar")).toStrictEqual(["تبني", "Other Dev", "منصات", "رقمية"]);
  expect(wordsOf("Other Dev جدت پسند", "ur")).toStrictEqual(["Other Dev", "جدت", "پسند"]);
  expect(wordsOf("Narkins Real Estate.", "ur")).toStrictEqual(["Narkins Real Estate.\u200e"]);
});
