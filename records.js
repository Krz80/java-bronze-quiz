// 解いた結果を localStorage（スマホのブラウザの中）に保存する
//
// 保存の形（version 1）：
// {
//   "version": 1,
//   "questions": {                       … 問題のidごとの記録
//     "q0004": {
//       "attempts": 3,                   … 解いた回数
//       "correct": 2,                    … 正解した回数
//       "lastResult": "correct",         … 最後の結果（"correct" か "wrong"）
//       "lastAnsweredAt": "2026-12-05T13:20:11.000Z", … 最後に解いた日時
//       "streak": 1,                     … 連続正解数（別の日の正解だけ数える。不正解で0）
//       "lastCorrectDate": "2026-12-05"  … 最後に正解した日（スマホの時計の日付）。不正解で消す
//     }
//   },
//   "days": {                            … 日付（スマホの時計の日付）ごとの記録
//     "2026-12-05": { "attempts": 5, "correct": 3 }
//   }
// }
// streak と lastCorrectDate は後から足した項目。ない記録は 0 /「まだ正解していない」として扱う。
// 保存の形を変えるときは、RECORDS_VERSION を上げて、loadRecords() で古い形を新しい形に直す。

const RECORDS_KEY = "javaBronzeQuiz";
const RECORDS_VERSION = 1;

// 保存されている記録を読み出す。まだないときや読めないときは空の記録を返す
function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (saved && saved.version === RECORDS_VERSION) return saved;
  } catch (error) {
    console.warn("記録を読み込めませんでした", error);
  }
  return { version: RECORDS_VERSION, questions: {}, days: {} };
}

// 1問分の結果を記録に足して保存する
function recordAnswer(id, isCorrect) {
  const records = loadRecords();
  const now = new Date();

  const day = localDate(now);

  const q = records.questions[id] || { attempts: 0, correct: 0 };
  q.attempts += 1;
  if (isCorrect) q.correct += 1;
  q.lastResult = isCorrect ? "correct" : "wrong";
  q.lastAnsweredAt = now.toISOString();

  // 連続正解数：同じ日に何回正解しても1回分。不正解で0に戻り、最後に正解した日も消す
  // （消さないと、同じ日に「正解→不正解→正解」と解いたとき、最後の正解が数えられない）
  if (isCorrect) {
    if (q.lastCorrectDate !== day) q.streak = (q.streak || 0) + 1;
    q.lastCorrectDate = day;
  } else {
    q.streak = 0;
    delete q.lastCorrectDate;
  }
  records.questions[id] = q;

  const d = records.days[day] || { attempts: 0, correct: 0 };
  d.attempts += 1;
  if (isCorrect) d.correct += 1;
  records.days[day] = d;

  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch (error) {
    // プライベートモードなどで保存できなくても、問題は解けるようにする
    console.warn("記録を保存できませんでした", error);
  }
}

// 解き直しの対象か：一度でも間違えたことがあり、連続正解数が2未満
function isReviewTarget(record) {
  if (!record) return false;
  return record.attempts > record.correct && (record.streak || 0) < 2;
}

// 今日もう正解したか
function correctToday(record) {
  return !!record && record.lastCorrectDate === localDate(new Date());
}

// スマホの時計での日付を "2026-12-05" の形にする
function localDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
