import { test } from "node:test";
import assert from "node:assert/strict";
import { isPartlyStaged, isStaged, parseNumstat, parseStatus, statusLetter } from "./git.ts";

test("変更・追加・未追跡のファイルをそれぞれ読み取る", () => {
  const { files } = parseStatus(" M src/a.ts\0A  src/b.ts\0?? new.txt\0");

  assert.deepEqual(files, [
    { path: "src/a.ts", index: " ", worktree: "M" },
    { path: "src/b.ts", index: "A", worktree: " " },
    { path: "new.txt", index: "?", worktree: "?" },
  ]);
});

test("リネームは新しいパスだけを残し、元のパスを別のファイルとして数えない", () => {
  const { files } = parseStatus("R  new.ts\0old.ts\0 M other.ts\0");

  assert.deepEqual(
    files.map((f) => f.path),
    ["new.ts", "other.ts"],
  );
});

test("スペースを含むパスもそのまま読み取る", () => {
  const { files } = parseStatus(" M docs/my file.md\0");

  assert.equal(files[0].path, "docs/my file.md");
});

test("変更がなければ空の一覧になる", () => {
  assert.deepEqual(parseStatus(""), { files: [] });
});

test("ステージ済みかどうかはステージ側の記号で決まり、未追跡はステージ済みにしない", () => {
  const [modified, added, untracked] = parseStatus(" M a\0A  b\0?? c\0").files;

  assert.equal(isStaged(modified), false);
  assert.equal(isStaged(added), true);
  assert.equal(isStaged(untracked), false);
});

test("ステージ後にさらに編集したファイルは一部だけステージ済みになる", () => {
  const [file] = parseStatus("MM a.ts\0").files;

  assert.equal(isPartlyStaged(file), true);
});

test("表示する記号はステージ側を優先し、未追跡は U にする", () => {
  const [staged, unstaged, untracked] = parseStatus("A  a\0 D b\0?? c\0").files;

  assert.equal(statusLetter(staged), "A");
  assert.equal(statusLetter(unstaged), "D");
  assert.equal(statusLetter(untracked), "U");
});

test("先頭の ## 行からブランチ名を読み取り、ファイルとしては数えない", () => {
  const status = parseStatus("## feature/x...origin/feature/x [ahead 1]\0 M a.ts\0");

  assert.equal(status.branch, "feature/x");
  assert.equal(status.files.length, 1);
});

test("リモートのないブランチやまだコミットのないブランチも名前を読み取る", () => {
  assert.equal(parseStatus("## main\0").branch, "main");
  assert.equal(parseStatus("## No commits yet on main\0").branch, "main");
});

test("ブランチから外れた HEAD ではブランチ名を出さない", () => {
  assert.equal(parseStatus("## HEAD (no branch)\0").branch, undefined);
});

test("numstat から追加・削除の行数をパスごとに読み取る", () => {
  const counts = parseNumstat("6\t4\tsrc/a.ts\0" + "48\t0\tsrc/b.ts\0");

  assert.deepEqual(counts.get("src/a.ts"), { added: 6, removed: 4 });
  assert.deepEqual(counts.get("src/b.ts"), { added: 48, removed: 0 });
});

test("リネームは新しいパスの行数として読み取る", () => {
  const counts = parseNumstat("1\t2\t\0old.ts\0new.ts\0");

  assert.deepEqual([...counts.keys()], ["new.ts"]);
  assert.deepEqual(counts.get("new.ts"), { added: 1, removed: 2 });
});

test("バイナリファイルは行数を持たない", () => {
  const counts = parseNumstat("-\t-\timage.png\0");

  assert.equal(counts.has("image.png"), false);
});
