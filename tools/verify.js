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
//
// 問題に "args"（文字列の配列）があれば、java Main のあとにその引数を付けて実行する
// （例："args": ["A", "B"] → java Main A B）。
//
// コードに package 文があれば、パッケージ名を付けて実行する
// （例：package shop; → javac -d . Main.java でコンパイルして、java shop.Main で実行）。
//
// 最後に、問題文とコードがほかの問題とほぼ同じものがないかも調べる（コードがない問題も含めて全問）：
//   まったく同じ                       → NG（同じ問題を2回入れている）
//   似ている度合いが SIMILAR_LIMIT 以上 → 注意（NGにはしない。わざと似せた問題か、自分の目で確かめる）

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

// コードのクラス名（public class のあとの名前。なければ Main）
const classNameOf = (code) => (code.match(/public\s+class\s+(\w+)/) || [])[1] || "Main";

// 実行するときの名前。package 文があれば、パッケージ名を付ける（例：package shop; → shop.Main）
function runNameOf(code) {
  const packageName = (code.match(/^\s*package\s+([\w.]+)\s*;/m) || [])[1];
  return packageName ? `${packageName}.${classNameOf(code)}` : classNameOf(code);
}

// コードを一時フォルダに保存して、コンパイル・実行する
function run(code, args = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bronze-"));
  try {
    const className = classNameOf(code);
    fs.writeFileSync(path.join(dir, className + ".java"), code, "utf8");
    const runName = runNameOf(code);

    // -d . を付けると、package 文があるときに javac がパッケージのフォルダ（shop/）を作って .class をその中に置く

    // エラーメッセージは文字化けしないように英語で出す
    const compile = spawnSync("javac", ["-J-Duser.language=en", "-encoding", "UTF-8", "-d", ".", className + ".java"],
      { cwd: dir, encoding: "utf8" });
    if (compile.status !== 0) {
      const firstError = (compile.stderr.match(/error: (.+)/) || [])[1] || compile.stderr.trim();
      return { kind: "compile_error", text: "コンパイルエラー", detail: firstError };
    }

    const exec = spawnSync(JAVA, ["-Duser.language=en", "-Dfile.encoding=UTF-8", "-Dsun.stdout.encoding=UTF-8", "-cp", ".", runName, ...args],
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
  const actual = run(q.code, q.args);
  const pass = expected.kind === actual.kind && (expected.kind !== "output" || expected.text === actual.text);
  pass ? ok++ : ng++;

  console.log(`${pass ? "OK" : "NG"}   ${q.id}  ${q.category}`);
  if (q.args) console.log(`     実行：java ${runNameOf(q.code)} ${q.args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ")}`.trimEnd());
  console.log(`     期待：${oneLine(expected.text)}`);
  console.log(`     実際：${oneLine(actual.text)}${actual.detail ? `（${actual.detail}）` : ""}`);
  if (pass && q.verified !== true) console.log("     ※ verified を true にできる");
  if (!pass && q.verified === true) console.log("     ※ verified が true のままになっている。直すまで false にする");
}

// ---- ほぼ同じ問題がないかのチェック ----

// これ以上似ていたら「注意」として表示する（0〜1。1はまったく同じ）
const SIMILAR_LIMIT = 0.9;

// 比べる文字：問題文とコードをつなげ、空白と改行をすべて消す（インデントの違いなどで差が出ないように）
const compareText = (q) => (q.question + (q.code || "")).replace(/\s+/g, "");

// 似ている度合い：2文字ずつの組（「次の」「のコ」「コー」…）が、2つの文でどれだけ共通しているか
// （ダイス係数という計算。0ならまったく違い、1ならまったく同じ）
function pairsOf(text) {
  const pairs = new Map();
  for (let i = 0; i < text.length - 1; i++) {
    const pair = text.slice(i, i + 2);
    pairs.set(pair, (pairs.get(pair) || 0) + 1);
  }
  return pairs;
}

function similarity(a, b) {
  if (a.text === b.text) return 1;
  let common = 0;
  for (const [pair, n] of a.pairs) common += Math.min(n, b.pairs.get(pair) || 0);
  return (2 * common) / (a.size + b.size);
}

const items = questions.map((q) => {
  const text = compareText(q);
  return { q, text, pairs: pairsOf(text), size: Math.max(text.length - 1, 0) };
});

let duplicates = 0;
let similars = 0;
console.log(`\nほぼ同じ問題のチェック（全${questions.length}問。問題文とコードを比べる）`);
for (let i = 0; i < items.length; i++) {
  for (let j = i + 1; j < items.length; j++) {
    const score = similarity(items[i], items[j]);
    if (score < SIMILAR_LIMIT) continue;
    const a = items[i].q;
    const b = items[j].q;
    if (score === 1) {
      duplicates++;
      console.log(`NG   ${a.id} と ${b.id}  問題文とコードがまったく同じ`);
    } else {
      similars++;
      console.log(`注意 ${a.id} と ${b.id}  ${Math.round(score * 100)}%似ている（わざと似せた問題でなければ、作り直す）`);
    }
  }
}
if (duplicates === 0 && similars === 0) console.log(`OK   似ている問題はない（${Math.round(SIMILAR_LIMIT * 100)}%以上似ているものがない）`);

console.log(`\n結果：OK ${ok}問 / NG ${ng}問 / 対象外 ${skipped}問`);
console.log(`      同じ問題 ${duplicates}組（NG） / 似ている問題 ${similars}組（注意）`);
process.exitCode = ng > 0 || duplicates > 0 ? 1 : 0;
