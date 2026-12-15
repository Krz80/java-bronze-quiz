// 選択肢の前に付ける記号
const LABELS = ["A", "B", "C", "D", "E", "F"];

// 長押しとみなすまでの時間（ミリ秒）と、指が動いても長押しを続ける距離（ピクセル）
const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

let questions = [];
let current = null;      // 表示中の問題
let selected = new Set(); // 選んでいる選択肢の番号
let struck = new Set();  // 取り消し線を引いた選択肢の番号
let answered = false;    // 答えたあとかどうか
let mode = "all";        // "all"（全問題）か "review"（解き直し）
let order = [];          // 画面の上から順に、元の選択肢の番号（シャッフルしないときは 0, 1, 2, …）
// 選択・消去線・正誤判定・記録は、すべて元の番号で扱う。並べ替えるのは画面に出す順番だけ

const actionButton = document.querySelector(".action");
const page = document.querySelector(".page");

// 設定（選択肢のシャッフル、画面の色）。解いた記録とは別の場所に保存する
// theme は "auto"（スマホの設定に合わせる）/ "light" / "dark"
const SETTINGS_KEY = "javaBronzeQuizSettings";
const DEFAULT_SETTINGS = { shuffle: false, theme: "auto" };

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) };
  } catch (error) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    console.warn("設定を保存できませんでした", error);
  }
}

const settings = loadSettings();

// 配列の中身をランダムに並べ替える（フィッシャー–イェーツのシャッフル）
function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

// シャッフルのオン／オフを切り替える。答える前なら今の問題にもすぐ反映する
const shuffleButton = document.querySelector(".shuffle-toggle");
function updateShuffleButton() {
  shuffleButton.textContent = settings.shuffle ? "選択肢のシャッフル オン" : "選択肢のシャッフル オフ";
  shuffleButton.classList.toggle("active", settings.shuffle);
  shuffleButton.setAttribute("aria-pressed", settings.shuffle);
}
shuffleButton.addEventListener("click", () => {
  settings.shuffle = !settings.shuffle;
  saveSettings();
  updateShuffleButton();
  if (current && !answered && !page.classList.contains("is-notice")) showQuestion(current);
});
updateShuffleButton();

// 画面の色を 自動 → ライト → ダーク → 自動… の順に切り替える
// 色を当てる applyTheme() は、画面を描く前に使うため index.html の中に書いてある
const THEMES = ["auto", "light", "dark"];
const THEME_NAMES = { auto: "自動", light: "ライト", dark: "ダーク" };
const themeButton = document.querySelector(".theme-toggle");
function updateThemeButton() {
  themeButton.textContent = "画面 " + THEME_NAMES[settings.theme];
  themeButton.setAttribute("aria-label", `画面の色：${THEME_NAMES[settings.theme]}（タップで切り替え）`);
}
themeButton.addEventListener("click", () => {
  settings.theme = THEMES[(THEMES.indexOf(settings.theme) + 1) % THEMES.length];
  saveSettings();
  applyTheme(settings.theme);
  updateThemeButton();
});
if (!THEMES.includes(settings.theme)) settings.theme = "auto"; // 保存された値が読めないとき
updateThemeButton();

// questions.json を読み込んで、ランダムに1問表示する
async function start() {
  try {
    const response = await fetch("questions.json");
    questions = await response.json();
    updateModes();
    nextQuestion();
  } catch (error) {
    document.querySelector(".question").textContent = "問題を読み込めませんでした。";
    console.error(error);
  }
}

// 解き直しの対象の問題（一度でも間違えて、連続正解数が2未満）
function reviewTargets() {
  const records = loadRecords().questions;
  return questions.filter((q) => isReviewTarget(records[q.id]));
}

// 今のモードで出せる問題。解き直しでは、今日もう正解した問題は出さない
function availableQuestions() {
  if (mode === "all") return questions;
  const records = loadRecords().questions;
  return reviewTargets().filter((q) => !correctToday(records[q.id]));
}

// ランダムに1問選ぶ（2問以上あるときは、今の問題と同じものは避ける）。出せる問題がなければ null
function pickQuestion() {
  const pool = availableQuestions();
  if (pool.length === 0) return null;
  const candidates = pool.length > 1 ? pool.filter((q) => q !== current) : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

// 次の問題を出す。出せる問題がなければお知らせを出す
function nextQuestion() {
  const q = pickQuestion();
  if (q) showQuestion(q);
  else showNotice();
}

// 解き直す問題がないとき・今日の分が終わったときのお知らせ
function showNotice() {
  const remaining = reviewTargets().length;
  document.querySelector(".notice-text").textContent = remaining === 0
    ? "解き直す問題はありません"
    : `今日の解き直しは終わりです（残り${remaining}問は明日以降）`;
  page.classList.add("is-notice");
  document.querySelector(".notice").hidden = false;
  window.scrollTo(0, 0);
}

// モードを切り替えて、そのモードの問題を出す
function setMode(newMode) {
  if (newMode === mode) return;
  mode = newMode;
  updateModes();
  nextQuestion();
}

// 切り替えボタンの見た目と、解き直しの対象の数を更新する
function updateModes() {
  document.querySelectorAll(".mode").forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", active);
  });
  document.querySelector(".review-count").textContent = reviewTargets().length;
}

document.querySelectorAll(".mode").forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});
document.querySelector(".notice-back").addEventListener("click", () => setMode("all"));

// 成績の画面を開く／閉じる
// 問題の画面は消さずに隠すだけなので、戻ると解いていた問題がそのまま（選んだ選択肢も残る）
const statsSection = document.querySelector(".stats");
let scrollBeforeStats = 0; // 成績を開く前のスクロール位置（戻ったときに元の位置に戻すため）

function openStats() {
  scrollBeforeStats = window.scrollY;
  renderStats(questions);
  page.classList.add("is-stats");
  statsSection.hidden = false;
  window.scrollTo(0, 0);
}

function closeStats() {
  page.classList.remove("is-stats");
  statsSection.hidden = true;
  window.scrollTo(0, scrollBeforeStats);
}

document.querySelector(".stats-open").addEventListener("click", openStats);
document.querySelector(".stats-back").addEventListener("click", closeStats);

// 1問分のデータを画面に書き込み、状態をリセットする
function showQuestion(q) {
  page.classList.remove("is-notice");
  document.querySelector(".notice").hidden = true;
  current = q;
  selected = new Set();
  struck = new Set();
  answered = false;

  document.querySelector(".category").textContent = q.category;
  document.querySelector(".question").textContent = q.question;
  showCode(q.code);
  document.querySelector(".result").hidden = true;
  document.querySelector(".hint").hidden = false;

  // 選択肢の並び。シャッフルがオンで、問題に "shuffle": false がなければ並べ替える
  order = q.choices.map((_, i) => i);
  if (settings.shuffle && q.shuffle !== false) shuffleArray(order);

  const list = document.querySelector(".choices");
  list.innerHTML = "";
  order.forEach((i, position) => {
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = LABELS[position];

    const text = document.createElement("span");
    text.className = "text";
    text.textContent = q.choices[i];

    const button = document.createElement("button");
    button.dataset.index = i;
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

// 選ぶ数（正解の数）と、複数選択の問題かどうか
const requiredCount = () => current.answer.length;
const isMulti = () => current.type === "multi";

// タップ：選択する／選択を外す（線の入った選択肢は選べない）
// 1つ選ぶ問題では、別の選択肢をタップすると選び直しになる
function toggleSelect(i) {
  if (answered || struck.has(i)) return;
  if (selected.has(i)) {
    selected.delete(i);
  } else {
    if (!isMulti()) selected.clear();
    selected.add(i);
  }
  updateView();
}

// 長押し：線を引く／線を消す（選んでいた選択肢に線を引いたら選択も外す）
function toggleStrike(i) {
  if (answered) return;
  if (struck.has(i)) {
    struck.delete(i);
  } else {
    struck.add(i);
    selected.delete(i);
  }
  updateView();
}

// 「答える」→ 正誤と解説を出す、「次の問題」→ 次へ進む
actionButton.addEventListener("click", () => {
  if (answered) {
    nextQuestion();
    return;
  }
  if (selected.size !== requiredCount()) return;
  answered = true;
  showResult();
  updateView();
});

// 正誤・正解・解説を表示する
function showResult() {
  // 選んだものが正解とすべて同じときだけ正解（部分点なし）
  const isCorrect = selected.size === current.answer.length && current.answer.every((a) => selected.has(a));
  recordAnswer(current.id, isCorrect);
  updateModes();
  const verdict = document.querySelector(".verdict");
  verdict.textContent = isCorrect ? "○ 正解" : "× 不正解";
  verdict.className = "verdict " + (isCorrect ? "is-correct" : "is-wrong");

  // 正解は、画面に表示されている記号と順番で書く
  const answerText = current.answer
    .map((a) => order.indexOf(a))
    .sort((x, y) => x - y)
    .map((position) => `${LABELS[position]} ${current.choices[order[position]]}`)
    .join("、");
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
  document.querySelectorAll(".choices button").forEach((button) => {
    const i = Number(button.dataset.index); // 元の選択肢の番号
    button.classList.toggle("selected", selected.has(i));
    button.classList.toggle("struck", struck.has(i));
    button.setAttribute("aria-pressed", selected.has(i));
    button.disabled = answered;

    button.querySelector(".mark")?.remove();
    button.classList.remove("is-correct", "is-wrong");
    if (!answered) return;

    // 答えたあと：正解の選択肢と、自分が選んだ選択肢に印を付ける
    const isAnswer = current.answer.includes(i);
    const isMine = selected.has(i);
    if (!isAnswer && !isMine) return;

    button.classList.add(isAnswer ? "is-correct" : "is-wrong");
    const mark = document.createElement("span");
    mark.className = "mark";
    if (isAnswer && isMine) mark.textContent = "○ 正解・あなたの答え";
    else if (isAnswer) mark.textContent = "○ 正解";
    else mark.textContent = "× あなたの答え";
    button.append(mark);
  });

  // 複数選択の問題では、選ぶ数と今選んでいる数を出す
  const count = document.querySelector(".select-count");
  count.hidden = !isMulti();
  count.textContent = `${requiredCount()}つ選んでください（選択中：${selected.size}）`;

  actionButton.textContent = answered ? "次の問題" : "答える";
  actionButton.disabled = !answered && selected.size !== requiredCount();
}

start();

// 電波がないときでも動くように、Service Worker を登録する（https か localhost のときだけ使える）
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((error) => console.warn("Service Worker を登録できませんでした", error));
}
