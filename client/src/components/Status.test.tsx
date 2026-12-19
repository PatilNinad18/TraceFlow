// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Status } from "./Status";
afterEach(cleanup);
test("shows loading state", () => {
  render(
    <Status loading error={null}>
      Content
    </Status>,
  );
  expect(screen.getByLabelText("Loading")).toBeTruthy();
});
test("shows error state", () => {
  render(
    <Status loading={false} error={new Error("Unavailable")}>
      Content
    </Status>,
  );
  expect(screen.getByRole("alert").textContent).toBe("Unavailable");
});
