import {spelling, forms, sounds, grammar, sentences, banks, readings, writing, writingGoal, cloze} from './daily-bank.mjs';

function shiftDateKey(day, delta) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}
export const topics = ["校园生活", "家人与朋友", "饮食与烹饪", "运动与安全", "动物与自然", "旅行计划"];
export const skills = {
  spell: "看音标写词", sound: "辨音", form: "适当形式填空", bank: "选词填空",
  grammar: "语法选择", sentence: "句型与对话", cloze: "小完形", read: "阅读理解", write: "小练笔",
};

function field(label, answer, clue, choices) {
  return { label, answers: answer.split("|"), clue, choices };
}

export const lessons = writing.map(([title, prompt, scaffold, sample], i) => {
  const [spellText, word, spellHint] = spelling[i];
  const [grammarText, right, wrong, other, grammarHint] = grammar[i];
  const [sentenceText, sentenceAnswer, sentenceHint] = sentences[i];
  const [context, fit, distractor, spare, clue] = cloze[i];
  const [bankText, ...words] = banks[i];
  const [passage, question, choice, b, c, short, answer, evidence] = readings[i];
  const pair = Math.floor(i / 12) * 6 + i % 6;
  const [formText, form, formHint] = forms[pair];
  const sound = sounds[pair];
  const options = sound.slice(0, 4);
  const second = Math.floor(i / 6) % 2 === 0
    ? { type: "sound", text: "选出画线部分发音不同的一项（英音）。", fields: [field("选择单词", options[sound[4]], sound[5], options)] }
    : { type: "form", text: formText, fields: [field("写出正确形式", form, formHint)] };

  return [
    { type: "spell", text: spellText, fields: [field("按音标和句意填写单词", word, spellHint)] },
    second,
    { type: "bank", text: bankText, fields: words.slice(0, 3).map((key, j) =>
      field("第 " + (j + 1) + " 空", key, words[4 + j], words.slice(0, 4))) },
    { type: "grammar", text: grammarText, fields: [field("选出最佳答案", right, grammarHint, [right, wrong, other])] },
    { type: "sentence", text: sentenceText, fields: [field(sentenceText.includes("____") ? "只写空缺部分" : "写出完整句子", sentenceAnswer, sentenceHint)] },
    { type: "cloze", text: context, fields: [field("读前后句，选出最合适的一项", fit, clue, [fit, distractor, spare])] },
    { type: "read", text: passage, fields: [field(question, choice, evidence, [choice, b, c]), field(short, answer, "")] },
    { type: "write", text: title, prompt, scaffold, sample, goal: writingGoal(i), fields: [] },
  ].map(task => ({ ...task, id: (i + 1) + "-" + task.type, unit: i % 6 + 1 }));
});

export const tasks = Object.fromEntries(lessons.flat().map(task => [task.id, task]));

export function normalize(value) {
  return value.normalize("NFKC").toLowerCase().trim().replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ").replace(/\s*[,，]\s*/g, " ").replace(/[.!?。！？]+$/, "").trim();
}

export function grade(task, values) {
  return task.fields.map(({ answers }, i) => answers.some(key => normalize(values[i] ?? "") === normalize(key)));
}

export function score(attempts) {
  const marks = attempts.flatMap(attempt => attempt.marks);
  return { right: marks.filter(Boolean).length, total: marks.length };
}

export function recentSkills(runs, today) {
  const first = shiftDateKey(today, -6);
  const attempts = runs.flatMap(run => run.attempts.filter(a =>
    (a.day ?? run.date) >= first && (a.day ?? run.date) <= today && !run.reviews.includes(a.id)));
  return Object.entries(skills).map(([type, name]) => ({
    name, ...score(attempts.filter(a => tasks[a.id]?.type === type)),
  })).filter(item => item.total);
}

// Only an independent, fully correct first attempt advances a review interval.
export function reviewQueue(runs) {
  const queue = new Map();
  for (const run of runs) {
    for (const { id, marks, day = run.date } of run.attempts) {
      if (!tasks[id] || !marks.length) continue;
      const previous = queue.get(id);
      if (!marks.every(Boolean)) {
        queue.set(id, { id, due: shiftDateKey(day, 1), streak: 0 });
      } else if (previous && previous.due <= day) {
        const streak = previous.streak + 1;
        if (streak === 3) queue.delete(id);
        else queue.set(id, { id, due: shiftDateKey(day, streak === 1 ? 3 : 7), streak });
      }
    }
  }
  return Array.from(queue.values()).sort((a, b) => a.due.localeCompare(b.due));
}

const pools = Object.fromEntries(Object.keys(skills).map(type =>
  [type, Object.values(tasks).filter(task => task.type === type)]));
export const limits = Object.fromEntries(Object.entries(pools).map(([type, pool]) => [type, pool.length]));

export function practiceSettings(value = {}) {
  const counts = Object.fromEntries(Object.keys(skills).map(type => {
    const n = value?.counts?.[type];
    return [type, Number.isInteger(n) ? Math.min(limits[type], Math.max(0, n)) : 0];
  }));
  return { custom: value?.custom === true, counts,
    goal: Number.isInteger(value?.goal) ? Math.max(1, Math.min(10, value.goal)) : 1 };
}

export function finishedToday(runs, day) {
  return runs.filter(r => r.endedAt && !r.early && (r.finishedDay ?? r.date) === day).length;
}

export function describePractice(ids) {
  const rows = ids.map(id => tasks[id]);
  const points = rows.reduce((n, row) => n + row.fields.length, 0);
  const essays = rows.filter(row => row.type === 'write').length;
  return [points && points + ' 小题', essays && essays + ' 篇练笔'].filter(Boolean).join(' · ');
}

// Select due items within the requested mix, then unseen and least recently used items.
function customIds(runs, counts, due) {
  const lastSeen = new Map();
  let order = 0;
  for (const run of runs) for (const a of run.attempts) lastSeen.set(a.id, ++order);
  const priority = new Map(due.map(({id}, i) => [id, i - due.length]));
  const rank = task => priority.get(task.id) ?? lastSeen.get(task.id) ?? 0;
  return Object.keys(skills).flatMap(type => [...pools[type]]
    .sort((a,b) => rank(a) - rank(b)).slice(0, counts[type]).map(t => t.id));
}

export function planPractice(runs, date, settings = {}) {
  const last = runs.at(-1);
  if (last && !last.endedAt) return last;
  const { custom, counts } = practiceSettings(settings);
  const number = last ? last.number + 1 : 0;
  const prior = [...runs].reverse().find(r => !r.custom);
  const lesson = prior ? (prior.lesson + 1) % lessons.length : 0;
  const due = reviewQueue(runs).filter(item => item.due <= date);
  const ids = custom ? customIds(runs, counts, due) : lessons[lesson].map(t => t.id);
  const alreadyAdded = runs.filter(r => r.date === date && !r.custom)
    .reduce((n, r) => n + r.attempts.filter(a => r.reviews.includes(a.id)).length, 0);
  const dueIds = due.map(item => item.id);
  const reviews = custom ? ids.filter(id => dueIds.includes(id))
    : dueIds.filter(id => !ids.includes(id)).slice(0, Math.max(0, 2 - alreadyAdded));
  if (!custom) ids.splice(2, 0, ...reviews);
  // Removing an earlier record must not reuse a later round's visible number.
  const round = runs.reduce((max, r) => r.date === date ? Math.max(max, r.round || 1) : max, 0) + 1;
  return { date, number, round, custom, lesson, ids, reviews, cursor: 0, attempts: [] };
}

// Shuffle deterministically to keep option positions stable on refresh.
export function optionsFor(choices, date, id) {
  let seed = Number(date.replaceAll("-", ""));
  for (const char of id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
  const result = [...choices];
  for (let i = result.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 4294967296) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  // Avoid giving the three blanks in answer order even with a spare word interspersed.
  if (id.endsWith("-bank") && result.indexOf(choices[0]) < result.indexOf(choices[1])
    && result.indexOf(choices[1]) < result.indexOf(choices[2])) result.reverse();
  return result;
}

