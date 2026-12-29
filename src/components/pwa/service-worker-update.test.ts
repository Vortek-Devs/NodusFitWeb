import { describe, expect, it } from "vitest";
import {
  isUpdateWaiting,
  SERVICE_WORKER_UPDATE_CHECK_THROTTLE_MS,
  SERVICE_WORKER_UPDATE_MESSAGE,
  shouldCheckForServiceWorkerUpdate,
} from "./service-worker-update";

describe("service worker update helpers", () => {
  it("only treats an installed worker with an existing controller as an update", () => {
    expect(isUpdateWaiting("installed", true)).toBe(true);
    expect(isUpdateWaiting("installed", false)).toBe(false);
    expect(isUpdateWaiting("installing", true)).toBe(false);
    expect(isUpdateWaiting("activating", true)).toBe(false);
    expect(isUpdateWaiting("activated", true)).toBe(false);
    expect(isUpdateWaiting("redundant", true)).toBe(false);
    expect(isUpdateWaiting(null, true)).toBe(false);
  });

  it("throttles update checks and allows the first one", () => {
    expect(shouldCheckForServiceWorkerUpdate(0, 10_000)).toBe(true);
    const start = 1_000_000;
    expect(shouldCheckForServiceWorkerUpdate(start, start + 1_000)).toBe(false);
    expect(
      shouldCheckForServiceWorkerUpdate(
        start,
        start + SERVICE_WORKER_UPDATE_CHECK_THROTTLE_MS - 1,
      ),
    ).toBe(false);
    expect(
      shouldCheckForServiceWorkerUpdate(
        start,
        start + SERVICE_WORKER_UPDATE_CHECK_THROTTLE_MS,
      ),
    ).toBe(true);
    expect(shouldCheckForServiceWorkerUpdate(start, Number.NaN)).toBe(false);
  });

  it("keeps the SKIP_WAITING message contract used by the page and sw.js", () => {
    expect(SERVICE_WORKER_UPDATE_MESSAGE).toEqual({ type: "SKIP_WAITING" });
  });
});
