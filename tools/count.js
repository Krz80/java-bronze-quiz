// 分野（category）ごと・小項目（topic）ごとに、今何問あるかを一覧で出す。
// 分野と小項目の一覧は docs/categories.md から読むので、0問の小項目も表示される。
//
// 使い方（プロジェクトのフォルダで）：
//   node tools/count.js                 … questions.json を数える
//   node tools/count.js ほかのファイル.json … 別のファイルを数える

const fs = require("fs");
const path = require("path");

const file = process.argv[2] || path.join(__dirname, "..", "questions.json");
const questions = JSON.parse(fs.readFileSync(file, "utf8"));

// docs/categories.md から、分野（「## 」の見出し）と小項目（その下の「- 」の行）を読み出す
// 最初の見出しより前にある「- 」の行（出典など）は小項目ではないので読まない
function loadCategories() {
  const text = fs.readFileSync(path.join(__dirname, "..", "docs", "categories.md"), "utf8");
  const categories = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("## ")) categories.push({ name: line.slice(3).trim(), topics: [] });
    else if (line.startsWith("- ") && categories.length > 0) categories.at(-1).topics.push(line.slice(2).trim());
  }
  return categories;
}

const categories = loadCategories();
const topicCount = categories.reduce((sum, c) => sum + c.topics.length, 0);

// 「分野 / 小項目」ごとの問題数を数える
const key = (category, topic) => `${category} / ${topic}`;
const counts = new Map();
for (const q of questions) counts.set(key(q.category, q.topic), (counts.get(key(q.category, q.topic)) || 0) + 1);

// 表示用：数字を右にそろえる
const num = (n) => String(n).padStart(3);

console.log(`数えたファイル：${file}`);
console.log(`全${questions.length}問（分野${categories.length}個・小項目${topicCount}個）\n`);

const known = new Set();
for (const c of categories) {
  const total = c.topics.reduce((sum, t) => sum + (counts.get(key(c.name, t)) || 0), 0);
  console.log(`${num(total)}問  ${c.name}`);
  for (const t of c.topics) {
    known.add(key(c.name, t));
    console.log(`  ${num(counts.get(key(c.name, t)) || 0)}  ${t}`);
  }
  console.log("");
}

// 正解の位置（A, B, C…）ごとの数。シャッフルがオフのときに正解の位置が偏っていないかを見る
// 複数選択の問題は、正解の選択肢1つずつを数える（「AとC」が正解ならAとCに1ずつ）
const LETTERS = "ABCDEFGH";
function printPositions(label, list) {
  const maxChoices = Math.max(0, ...list.map((q) => q.choices.length));
  const positions = new Array(maxChoices).fill(0);
  for (const q of list) for (const i of q.answer) positions[i]++;
  const text = positions.map((n, i) => `${LETTERS[i]} ${n}`).join(" / ");
  console.log(`  ${label}（${list.length}問）  ${text || "なし"}`);
}
console.log("正解の位置（シャッフルがオフのときの並び）");
printPositions("1つ選ぶ問題", questions.filter((q) => q.type === "single"));
printPositions("複数選択の問題", questions.filter((q) => q.type === "multi"));
console.log("");

// 分野と小項目の組み合わせが一覧にない問題（topic がない・書き間違い・ほかの分野の小項目など）
const unknown = questions.filter((q) => !known.has(key(q.category, q.topic)));
if (unknown.length > 0) {
  console.log(`docs/categories.md の分野・小項目と合わない問題：${unknown.length}問`);
  for (const q of unknown) console.log(`  ${q.id}  ${q.category} / ${q.topic ?? "（topic なし）"}`);
} else {
  console.log("すべての問題が docs/categories.md の分野・小項目に入っている");
}
