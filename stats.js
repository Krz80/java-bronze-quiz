// 成績の画面：解いた記録から、全体・分野別・小項目別の「解いた数」と「正答率」を数えて表示する
//
// 数え方
// - 解いた数：1回以上解いた問題の数（分母はその範囲の全問題数）
// - 正答率：解いた問題のうち、最後に解いたときに正解だった問題の割合（records.js の lastResult を使う）
// - 1問も解いていない範囲は「未挑戦」と表示する

// 分野と小項目の並び順（docs/categories.md と同じ、公式の出題範囲の順番）
// 分野や小項目の名前を変えたときは、ここも同じように直す
const CATEGORY_ORDER = [
  {
    name: "Java言語のプログラムの流れ",
    topics: [
      "Javaプログラムのコンパイルと実行",
      "Javaテクノロジーの特徴",
      "Javaプラットフォーム各エディションの特徴",
    ],
  },
  {
    name: "データの宣言と使用",
    topics: [
      "Java のデータ型（プリミティブ型、参照型）",
      "変数や定数の宣言と初期化、値の有効範囲",
      "配列（一次元配列）の宣言と作成、使用",
      "コマンドライン引数の利用",
    ],
  },
  {
    name: "演算子と分岐文",
    topics: [
      "各種演算子の使用",
      "演算子の優先順位",
      "if, if/else文の使用",
      "switch文の使用",
    ],
  },
  {
    name: "ループ文",
    topics: [
      "while文の使用",
      "for文および拡張for文の使用",
      "do-while文の作成と使用",
      "ループのネスティング",
    ],
  },
  {
    name: "オブジェクト指向の概念",
    topics: [
      "具象クラス、抽象クラス、インタフェース",
      "データ隠蔽とカプセル化",
      "ポリモフィズム",
    ],
  },
  {
    name: "クラスの定義とオブジェクトの使用",
    topics: [
      "クラスの定義とオブジェクトの生成、使用",
      "メソッドのオーバーロード",
      "コンストラクタの定義",
      "アクセス修飾子 (public, private) の適用とカプセル化",
      "static 変数および static メソッド",
    ],
  },
  {
    name: "継承とポリモフィズム",
    topics: [
      "サブクラスの定義と使用",
      "メソッドのオーバーライド",
      "抽象クラスやインタフェースの定義と実装",
      "ポリモフィズムを使用するコードの作成",
      "参照型の型変換",
      "パッケージ宣言とインポート",
    ],
  },
];

// 数を入れる空の入れ物（total：全問題数、answered：解いた数、correct：最後に正解だった数）
function emptyCount() {
  return { total: 0, answered: 0, correct: 0 };
}

// 1問分を数に足す
function addToCount(count, record) {
  count.total += 1;
  if (!record) return;
  count.answered += 1;
  if (record.lastResult === "correct") count.correct += 1;
}

// 全問題と記録から、全体・分野・小項目ごとの数を数える
// 一覧（CATEGORY_ORDER）にない分野や小項目の問題も、数え忘れないように一覧の後ろに足す
function countStats(questions) {
  const records = loadRecords().questions;
  const overall = emptyCount();
  const categories = CATEGORY_ORDER.map((c) => ({
    name: c.name,
    count: emptyCount(),
    topics: c.topics.map((t) => ({ name: t, count: emptyCount() })),
  }));

  questions.forEach((q) => {
    let category = categories.find((c) => c.name === q.category);
    if (!category) {
      category = { name: q.category, count: emptyCount(), topics: [] };
      categories.push(category);
    }
    let topic = category.topics.find((t) => t.name === q.topic);
    if (!topic) {
      topic = { name: q.topic || "（小項目なし）", count: emptyCount() };
      category.topics.push(topic);
    }

    const record = records[q.id];
    addToCount(overall, record);
    addToCount(category.count, record);
    addToCount(topic.count, record);
  });

  return { overall, categories };
}

// 要素を作る小さな道具（タグ名、クラス名、中の文字）
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// 1行分（名前、解いた数、棒グラフ、正答率）を作る。tag は行の入れ物のタグ（分野は開閉できる summary）
function makeStatRow(tag, className, name, count) {
  const row = makeElement(tag, "stat-row " + className);
  row.append(makeElement("span", "stat-name", name));
  row.append(makeElement("span", "stat-count", `${count.answered} / ${count.total}問`));

  // 棒グラフ：薄い線の上に、正答率の長さだけ濃い色を重ねる
  const bar = makeElement("span", "stat-bar");
  const fill = makeElement("span", "stat-bar-fill");
  bar.append(fill);
  row.append(bar);

  if (count.answered === 0) {
    row.classList.add("is-untried");
    row.append(makeElement("span", "stat-rate", "未挑戦"));
    fill.style.width = "0%";
  } else {
    const rate = Math.round((count.correct / count.answered) * 100);
    row.append(makeElement("span", "stat-rate", `${rate}%`));
    fill.style.width = `${rate}%`;
  }
  return row;
}

// 成績の画面の中身を、今の記録で作り直す
function renderStats(questions) {
  const { overall, categories } = countStats(questions);

  const total = document.querySelector(".stats-total");
  total.innerHTML = "";
  total.append(makeStatRow("div", "is-overall", "解いた問題", overall));

  // 分野ごとに、タップで開閉できる <details> を作る。開くと小項目が並ぶ
  const list = document.querySelector(".stats-categories");
  list.innerHTML = "";
  categories.forEach((category) => {
    const details = makeElement("details", "stat-category");
    details.append(makeStatRow("summary", "is-category", category.name, category.count));

    const topics = makeElement("div", "stat-topics");
    category.topics.forEach((topic) => {
      topics.append(makeStatRow("div", "is-topic", topic.name, topic.count));
    });
    details.append(topics);
    list.append(details);
  });
}
