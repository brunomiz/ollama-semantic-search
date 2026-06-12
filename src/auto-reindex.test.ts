import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createDebouncer } from "./auto-reindex";

describe("createDebouncer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("calls the function after the delay", async () => {
    const fn = vi.fn();
    const debounced = createDebouncer(1000, fn);

    debounced("arg1");
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledOnce();
    expect(fn).toHaveBeenCalledWith("arg1");
  });

  it("resets the timer on repeated calls, calling fn only once", () => {
    const fn = vi.fn();
    const debounced = createDebouncer(1000, fn);

    debounced("first");
    vi.advanceTimersByTime(500);
    debounced("second");
    vi.advanceTimersByTime(500);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledOnce();
    expect(fn).toHaveBeenCalledWith("second");
  });

  it("uses the argument from the last call", () => {
    const fn = vi.fn();
    const debounced = createDebouncer(500, fn);

    debounced("a");
    debounced("b");
    debounced("c");
    vi.advanceTimersByTime(500);

    expect(fn).toHaveBeenCalledOnce();
    expect(fn).toHaveBeenCalledWith("c");
  });

  it("allows a second call after the first has fired", () => {
    const fn = vi.fn();
    const debounced = createDebouncer(500, fn);

    debounced("first");
    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledOnce();

    debounced("second");
    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith("second");
  });
});
