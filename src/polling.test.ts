import assert from "node:assert/strict";
import test from "node:test";
import { startPolling, type Polled } from "./polling.ts";

const delay = 3000;

test("取得中は次の取得を始めず、失敗しても次の周期で再試行する", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const first = Promise.withResolvers<string>();
  let calls = 0;
  const results: Polled[] = [];
  const stop = startPolling("/repo", () => {
    calls += 1;
    return calls === 1 ? first.promise : Promise.resolve("status");
  }, (result) => results.push(result), delay);
  t.after(stop);

  t.mock.timers.tick(delay * 2);
  assert.equal(calls, 1);

  first.reject(new Error("git failed"));
  await Promise.resolve();
  assert.deepEqual(results, [{ dir: "/repo", error: "Error: git failed" }]);

  t.mock.timers.tick(delay - 1);
  assert.equal(calls, 1);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.equal(calls, 2);
  assert.deepEqual(results[1], { dir: "/repo", out: "status" });

  stop();
  t.mock.timers.tick(delay);
  assert.equal(calls, 2);
});

test("プロジェクト切り替え後に届いた古い応答は表示せず再取得もしない", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const previous = Promise.withResolvers<string>();
  const results: Polled[] = [];
  let previousCalls = 0;
  const publish = (result: Polled) => results.push(result);
  const stopPrevious = startPolling("/old", () => {
    previousCalls += 1;
    return previous.promise;
  }, publish, delay);
  stopPrevious();
  const stopCurrent = startPolling("/new", async () => "current", publish, delay);
  t.after(stopCurrent);

  await Promise.resolve();
  previous.resolve("stale");
  await Promise.resolve();
  assert.deepEqual(results, [{ dir: "/new", out: "current" }]);

  t.mock.timers.tick(delay);
  assert.equal(previousCalls, 1);
});
