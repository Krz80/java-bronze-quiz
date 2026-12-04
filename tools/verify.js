// questions.json のうちコードがある問題を javac でコンパイル・実行して、
// 正解の選択肢と結果が合っているかを確かめる。
//
// 使い方（プロジェクトのフォルダで）：
//   node tools/verify.js                 … questions.json を確かめる
//   node tools/verify.js ほかのファイル.json … 別のファイルを確かめる
//
// 正解の選択肢の文字で、期待する結果を決める：
//   「コンパイルエラー」を含む         → コンパイルに失敗すればOK
//   「例外」「実行時エラー」を含む     → 実行中にエラーで止まればOK
//   それ以外                           → 実行して出た文字が選択肢と同じならOK

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const file = process.argv[2] || path.join(__dirname, "..", "questions.json");
const questions = JSON.parse(fs.readFileSync(file, "utf8"));
const TIMEOUT_MS = 10000;

// javac と同じJDKにある java を直接使う。
// Windows の「java」は中継役のプログラムで、時間切れで止めても本物の java が残ってしまうため。
function findJava() {
  const result = spawnSync("javac", ["-J-XshowSettings:properties", "-version"], { encoding: "utf8" });
  const javaHome = ((result.stderr + result.stdout).match(/java\.home = (.+)/) || [])[1];
  return javaHome ? path.join(javaHome.trim(), "bin", "java") : "java";
}
const JAVA = findJava();

// 正解の選択肢から、期待する結果を決める
function expectedOf(q) {
  const choice = q.choices[q.answer[0]];
  if (choice.includes("コンパイルエラー")) return { kind: "compile_error", text: "コンパイルエラー" };
  if (choice.includes("例外") || choice.includes("実行時エラー")) return { kind: "runtime_error", text: "実行時エラー" };
  return { kind: "output", text: normalize(choice) };
}

// 改行コードと行末の空白、最後の空行をそろえて比べやすくする
function normalize(text) {
  return text.replace(/\r\n/g, "\n").split("\n").map((line) => line.trimEnd()).join("\n").trimEnd();
}

// コードを一時フォルダに保存して、コンパイル・実行する
function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bronze-"));
  try {
    const className = (code.match(/public\s+class\s+(\w+)/) || [])[1] || "Main";
    fs.writeFileSync(path.join(dir, className + ".java"), code, "utf8");

    // エラーメッセージは文字化けしないように英語で出す
    const compile = spawnSync("javac", ["-J-Duser.language=en", "-encoding", "UTF-8", className + ".java"],
      { cwd: dir, encoding: "utf8" });
    if (compile.status !== 0) {
      const firstError = (compile.stderr.match(/error: (.+)/) || [])[1] || compile.stderr.trim();
      return { kind: "compile_error", text: "コンパイルエラー", detail: firstError };
    }

    const exec = spawnSync(JAVA, ["-Duser.language=en", "-Dfile.encoding=UTF-8", "-Dsun.stdout.encoding=UTF-8", "-cp", ".", className],
      { cwd: dir, encoding: "utf8", timeout: TIMEOUT_MS, killSignal: "SIGKILL" });
    if (exec.error) return { kind: "timeout", text: "時間切れ", detail: `${TIMEOUT_MS / 1000}秒以内に終わらなかった` };
    if (exec.status !== 0) {
      const exception = (exec.stderr.match(/Exception in thread "\w+" ([\w.$]+)/) || [])[1] || exec.stderr.trim();
      return { kind: "runtime_error", text: "実行時エラー", detail: exception };
    }
    return { kind: "output", text: normalize(exec.stdout) };
  } finally {
    // 一時フォルダを消す。消せなくても検証は続ける
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      console.log(`     （一時フォルダを消せなかった：${dir}）`);
    }
  }
}

// 表示用：改行を「⏎」にして1行で見えるようにする
const oneLine = (text) => text.replace(/\n/g, "⏎");

const targets = questions.filter((q) => q.code && q.code.trim() !== "");
let ok = 0;
let ng = 0;
let skipped = 0;

console.log(`検証するファイル：${file}`);
console.log(`全${questions.length}問のうち、コードがある問題：${targets.length}問\n`);

for (const q of targets) {
  if (q.type !== "single" || q.answer.length !== 1) {
    console.log(`--   ${q.id}  対象外（1つ選ぶ問題だけ自動で確かめられる。手で確認する）`);
    skipped++;
    continue;
  }
  const expected = expectedOf(q);
  const actual = run(q.code);
  const pass = expected.kind === actual.kind && (expected.kind !== "output" || expected.text === actual.text);
  pass ? ok++ : ng++;

  console.log(`${pass ? "OK" : "NG"}   ${q.id}  ${q.category}`);
  console.log(`     期待：${oneLine(expected.text)}`);
  console.log(`     実際：${oneLine(actual.text)}${actual.detail ? `（${actual.detail}）` : ""}`);
  if (pass && q.verified !== true) console.log("     ※ verified を true にできる");
  if (!pass && q.verified === true) console.log("     ※ verified が true のままになっている。直すまで false にする");
}

console.log(`\n結果：OK ${ok}問 / NG ${ng}問 / 対象外 ${skipped}問`);
process.exitCode = ng > 0 ? 1 : 0;
