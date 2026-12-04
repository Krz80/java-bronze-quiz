// 選択肢の前に付ける記号
const LABELS = ["A", "B", "C", "D", "E", "F"];

// 長押しとみなすまでの時間（ミリ秒）と、指が動いても長押しを続ける距離（ピクセル）
const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

let questions = [];
let current = null;      // 表示中の問題
let selected = null;     // 選んでいる選択肢の番号（未選択なら null）
let struck = new Set();  // 取り消し線を引いた選択肢の番号
let answered = false;    // 答えたあとかどうか

const actionButton = document.querySelector(".action");

// questions.json を読み込んで、ランダムに1問表示する
async function start() {
  try {
    const response = await fetch("questions.json");
    questions = await response.json();
    showQuestion(pickQuestion());
  } catch (error) {
    document.querySelector(".question").textContent = "問題を読み込めませんでした。";
    console.error(error);
  }
}

// ランダムに1問選ぶ（2問以上あるときは、今の問題と同じものは避ける）
function pickQuestion() {
  const candidates = questions.length > 1 ? questions.filter((q) => q !== current) : questions;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

// 1問分のデータを画面に書き込み、状態をリセットする
function showQuestion(q) {
  current = q;
  selected = null;
  struck = new Set();
  answered = false;

  document.querySelector(".category").textContent = q.category;
  document.querySelector(".question").textContent = q.question;
  showCode(q.code);
  document.querySelector(".result").hidden = true;
  document.querySelector(".hint").hidden = false;

  const list = document.querySelector(".choices");
  list.innerHTML = "";
  q.choices.forEach((choice, i) => {
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = LABELS[i];

    const text = document.createElement("span");
    text.className = "text";
    text.textContent = choice;

    const button = document.createElement("button");
    button.append(label, text);
    setupPress(button, i);

    const item = document.createElement("li");
    item.append(button);
    list.append(item);
  });

  actionButton.textContent = "答える";
  updateView();
  window.scrollTo(0, 0);
}

// コードがあれば1行ずつ並べて表示する（行番号はCSSで付ける）。なければ枠ごと隠す
function showCode(code) {
  const pre = document.querySelector(".code");
  const box = pre.querySelector("code");
  box.innerHTML = "";
  pre.hidden = !code;
  if (!code) return;

  code.split("\n").forEach((text) => {
    const line = document.createElement("span");
    line.className = "line";
    line.textContent = text;
    box.append(line);
  });
  pre.scrollLeft = 0;
}

// 選択肢ボタンに、タップと長押しの動きを付ける
function setupPress(button, i) {
  let timer = null;
  let startX = 0;
  let startY = 0;
  let longPressed = false;

  const cancel = () => {
    clearTimeout(timer);
    timer = null;
  };

  button.addEventListener("pointerdown", (e) => {
    if (answered) return;
    longPressed = false;
    startX = e.clientX;
    startY = e.clientY;
    timer = setTimeout(() => {
      longPressed = true;
      toggleStrike(i);
    }, LONG_PRESS_MS);
  });

  // 指が大きく動いたら（スクロールなど）長押しをやめる
  button.addEventListener("pointermove", (e) => {
    if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_TOLERANCE) cancel();
  });
  button.addEventListener("pointerup", cancel);
  button.addEventListener("pointercancel", cancel);
  button.addEventListener("pointerleave", cancel);

  // 長押しのあとに続けて起きるタップは無視する
  button.addEventListener("click", () => {
    if (longPressed) {
      longPressed = false;
      return;
    }
    toggleSelect(i);
  });

  // 長押しで出るスマホのメニューを止める
  button.addEventListener("contextmenu", (e) => e.preventDefault());
}

// タップ：選択する／選択を外す（線の入った選択肢は選べない）
function toggleSelect(i) {
  if (answered || struck.has(i)) return;
  selected = selected === i ? null : i;
  updateView();
}

// 長押し：線を引く／線を消す（選んでいた選択肢に線を引いたら選択も外す）
function toggleStrike(i) {
  if (answered) return;
  if (struck.has(i)) {
    struck.delete(i);
  } else {
    struck.add(i);
    if (selected === i) selected = null;
  }
  updateView();
}

// 「答える」→ 正誤と解説を出す、「次の問題」→ 次へ進む
actionButton.addEventListener("click", () => {
  if (answered) {
    showQuestion(pickQuestion());
    return;
  }
  if (selected === null) return;
  answered = true;
  showResult();
  updateView();
});

// 正誤・正解・解説を表示する
function showResult() {
  const isCorrect = current.answer.includes(selected);
  const verdict = document.querySelector(".verdict");
  verdict.textContent = isCorrect ? "○ 正解" : "× 不正解";
  verdict.className = "verdict " + (isCorrect ? "is-correct" : "is-wrong");

  const answerText = current.answer.map((a) => `${LABELS[a]} ${current.choices[a]}`).join("、");
  document.querySelector(".correct-answer").textContent = "正解：" + answerText;
  document.querySelector(".explanation").textContent = current.explanation;
  const result = document.querySelector(".result");
  result.hidden = false;
  document.querySelector(".hint").hidden = true;

  // コードが長いと結果が画面の上に隠れるので、見える位置までスクロールする
  if (result.getBoundingClientRect().top < 0) result.scrollIntoView({ block: "start" });
}

// 今の状態に合わせて、選択肢とボタンの見た目を整える
function updateView() {
  document.querySelectorAll(".choices button").forEach((button, i) => {
    button.classList.toggle("selected", selected === i);
    button.classList.toggle("struck", struck.has(i));
    button.setAttribute("aria-pressed", selected === i);
    button.disabled = answered;

    button.querySelector(".mark")?.remove();
    button.classList.remove("is-correct", "is-wrong");
    if (!answered) return;

    // 答えたあと：正解の選択肢と、自分が選んだ選択肢に印を付ける
    const isAnswer = current.answer.includes(i);
    const isMine = selected === i;
    if (!isAnswer && !isMine) return;

    button.classList.add(isAnswer ? "is-correct" : "is-wrong");
    const mark = document.createElement("span");
    mark.className = "mark";
    if (isAnswer && isMine) mark.textContent = "○ 正解・あなたの答え";
    else if (isAnswer) mark.textContent = "○ 正解";
    else mark.textContent = "× あなたの答え";
    button.append(mark);
  });

  actionButton.textContent = answered ? "次の問題" : "答える";
  actionButton.disabled = !answered && selected === null;
}

start();
