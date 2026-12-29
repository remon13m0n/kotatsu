import { test } from "node:test";
import assert from "node:assert/strict";
import { moveItem, parseWorkspace, restoreSessions } from "./workspace.ts";

test("保存したワークスペースとセッションを読み戻す", () => {
  const text = JSON.stringify({
    projects: [{ dir: "/a", name: "a", color: 0 }],
    sessions: [{ dir: "/a", agent: "claude", persona: true, sessionId: "0f3c2a9e-7b1d" }],
  });

  assert.deepEqual(parseWorkspace(text), {
    projects: [{ dir: "/a", name: "a", color: 0 }],
    sessions: [{ dir: "/a", agent: "claude", persona: true, sessionId: "0f3c2a9e-7b1d" }],
  });
});

test("保存がない・壊れているときは空から始める", () => {
  assert.deepEqual(parseWorkspace(null), { projects: [], sessions: [] });
  assert.deepEqual(parseWorkspace("{"), { projects: [], sessions: [] });
  assert.deepEqual(parseWorkspace("[]"), { projects: [], sessions: [] });
});

test("知らないエージェントや、閉じたワークスペースのセッションは捨てる", () => {
  const text = JSON.stringify({
    projects: [{ dir: "/a", name: "a", color: 0 }],
    sessions: [
      { dir: "/a", agent: "unknown", persona: false },
      { dir: "/b", agent: "claude", persona: false },
      { dir: "/a", agent: "codex", persona: false },
    ],
  });

  assert.deepEqual(parseWorkspace(text).sessions, [{ dir: "/a", agent: "codex", persona: false }]);
});

test("選んだ隙間に項目を移す", () => {
  const list = ["a", "b", "c"];

  assert.deepEqual(moveItem(list, 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveItem(list, 0, 2), ["b", "a", "c"]);
  assert.deepEqual(moveItem(list, 0, 3), ["b", "c", "a"]);
});

test("開き直すセッションに、同じフォルダとエージェントの中で 1 から番号を振る", () => {
  const sessions = restoreSessions([
    { dir: "/a", agent: "claude", persona: false, sessionId: "1" },
    { dir: "/a", agent: "codex", persona: false },
    { dir: "/a", agent: "claude", persona: false },
  ]);

  assert.deepEqual(
    sessions.map(({ key, n, agent, resume }) => ({ key, n, agent, resume })),
    [
      { key: 0, n: 1, agent: "claude", resume: "1" },
      { key: 1, n: 1, agent: "codex", resume: undefined },
      { key: 2, n: 2, agent: "claude", resume: undefined },
    ],
  );
});
