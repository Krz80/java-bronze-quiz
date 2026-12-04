// 選択肢の前に付ける記号
const LABELS = ["A", "B", "C", "D", "E", "F"];

// questions.json を読み込んで、ランダムに1問表示する
async function start() {
  try {
    const response = await fetch("questions.json");
    const questions = await response.json();
    const index = Math.floor(Math.random() * questions.length);
    showQuestion(questions[index]);
  } catch (error) {
    document.querySelector(".question").textContent = "問題を読み込めませんでした。";
    console.error(error);
  }
}

// 1問分のデータを画面に書き込む
function showQuestion(q) {
  document.querySelector(".category").textContent = q.category;
  document.querySelector(".question").textContent = q.question;

  const list = document.querySelector(".choices");
  list.innerHTML = "";
  q.choices.forEach((choice, i) => {
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = LABELS[i];

    const button = document.createElement("button");
    button.append(label, choice);

    const item = document.createElement("li");
    item.append(button);
    list.append(item);
  });
}

start();
