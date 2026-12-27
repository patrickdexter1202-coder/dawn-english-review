import {spelling, forms, sounds, grammar, sentences, banks, readings, writing, writingGoal, cloze, focusRows, starterRows, starterReadings} from './daily-bank.mjs';

function shiftDateKey(day, delta) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}
export const topics = ["校园生活", "家人与朋友", "饮食与烹饪", "运动与安全", "动物与自然", "旅行计划"];
export const practiceUnits = [0,'S',...topics.map((_,i)=>i+1)];
export const unitName = unit => unit==='S'?'Starter':unit?'Unit '+unit:'全部单元';
export const unitTopic = unit => unit==='S'?'入门复习':unit?topics[unit-1]:'混合练习';
export const skills = {
  spell: "看音标写词", sound: "辨音", form: "适当形式填空", bank: "选词填空",
  grammar: "语法选择", sentence: "句型与对话", cloze: "小完形", read: "阅读理解", write: "小练笔",
};

function field(label, answer, clue, choices) {
  return { label, answers: answer.split("|"), clue, choices };
}

const textbookLessons = writing.map(([title, prompt, scaffold, sample], i) => {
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

export const sections = {g:'语法', r:'阅读', m:'小练习', w:'写作'};
export const unitFocus = [
  '社团与课表 · 介词、问句和词形',
  '家务与庆祝 · 代词、一般现在时和现在进行时',
  '均衡饮食 · 名词复数、可数与不可数',
  '比赛与安全 · 频率副词和过去时',
  '人与动物 · 疑问词、代词和反意疑问句',
  '出行计划 · 将来时和提建议'
];
function makeFocusTask([key,type,text,a,b,c,d,e,f,g,h]){
  const item={id:'focus-'+key+'-'+type,unit:key[0]==='S'?'S':Number(key[0]),section:key[1],position:Number(key.slice(2)),type,text};
  if(type==='sound')return {...item,fields:[field('选择单词',a,e,[a,b,c,d])]};
  if(type==='write')return {...item,fields:[],prompt:a,scaffold:b,sample:c,goal:'建议写 3–5 句'};
  if(type==='read')return {...item,fields:[field(a,b,g,[b,c,d]),field(e,f,h)]};
  if(type==='bank')return {...item,fields:[a,b,c].map((v,i)=>field('第 '+(i+1)+' 空',v,[e,f,g][i],[a,b,c,d]))};
  if(type==='grammar'||type==='cloze')return {...item,fields:[field('选出最佳答案',a,d,[a,b,c])]};
  return {...item,fields:[field(text.includes('____')?'只写空缺部分':'写出完整句子',a,b)]};
}
const focusTasks=focusRows.map(makeFocusTask);
const starter=Object.fromEntries(starterRows.map(row=>[row[0],makeFocusTask(row)]));
starterReadings.forEach(({title,text,wordBox,questions},i)=>{
  const key='Sr'+(i+1);
  starter[key]={id:'focus-'+key+'-read',unit:'S',section:'r',position:i+1,type:'read',title,text,wordBox,
    fields:questions.map(([label,answer,clue,...other])=>field(label,answer,clue,wordBox||(other.length?[answer,...other]:undefined)))};
});
// Keep the saved lesson indices 0–23. A recommendation references existing groups, never a copy.
const starterLessons=[
  ['Sm5','Sm6','Sm7','Sg7','Sg8','Sm8','Sr1','Sw1'],
  ['Sm9','Sg9','Sm10','Sg10','Sg11','Sm11','Sr3','Sw2'],
  ['Sm12','Sm13','Sm14','Sg12','Sg13','Sm15','Sr5','Sw3'],
  ['Sm16','Sg14','Sm17','Sg15','Sg16','Sm18','Sr6','Sw4']
].map(keys=>keys.map(key=>starter[key]));
export const lessons=[...textbookLessons,...starterLessons];
const lessonOrder=starterLessons.flatMap((_,i)=>[
  ...topics.map((_,j)=>i*topics.length+j),textbookLessons.length+i
]);
const orderedTasks=[...textbookLessons.flat(),...focusTasks,...Object.values(starter)];
export const tasks = Object.fromEntries(orderedTasks.map(task => [task.id, task]));
const groups={g:['grammar','form','sentence'],r:['read'],m:['bank','cloze','spell','sound'],w:['write']};
export function sectionPool(section,unit){
  const rows=orderedTasks.filter(t=>(!unit||t.unit===unit)&&
    (t.section?t.section===section:groups[section].includes(t.type)));
  return rows.sort((a,b)=>(a.position??100)-(b.position??100));
}

// Each submitted group counts once, including when it was practised in a mixed round.
export function sectionStats(runs, unit) {
  const seen = new Set(runs.flatMap(run => run.attempts.map(a => a.id)));
  return Object.fromEntries(Object.keys(sections).map(key => {
    const pool = sectionPool(key, unit);
    const tried = pool.filter(task => seen.has(task.id)).length;
    return [key, {total: pool.length, tried, unseen: pool.length - tried}];
  }));
}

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
export function unitLimits(unit){
  return unit?Object.fromEntries(Object.entries(pools).map(([type,pool])=>[type,pool.filter(t=>t.unit===unit).length])):limits;
}

export function practiceSettings(value = {}) {
  const counts = Object.fromEntries(Object.keys(skills).map(type => {
    const n = value?.counts?.[type];
    return [type, Number.isInteger(n) ? Math.min(limits[type], Math.max(0, n)) : 0];
  }));
  const unit=practiceUnits.includes(value?.unit)?value.unit:0;
  const section=Object.prototype.hasOwnProperty.call(sections,value?.section)?value.section:'';
  const size=Number.isInteger(value?.size)?Math.max(1,Math.min(20,value.size)):5;
  return { custom: value?.custom === true, counts, unit, section, size,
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
function customIds(runs, settings, due) {
  const {unit,section,size,counts}=settings;
  const lastSeen = new Map();
  let order = 0;
  for (const run of runs) for (const a of run.attempts) lastSeen.set(a.id, ++order);
  const priority = new Map(due.map(({id}, i) => [id, i - due.length]));
  const rank = task => priority.get(task.id) ?? lastSeen.get(task.id) ?? 0;
  if(section)return sectionPool(section,unit).sort((a,b)=>rank(a)-rank(b)).slice(0,size).map(t=>t.id);
  return Object.keys(skills).flatMap(type => pools[type].filter(t=>!unit||t.unit===unit)
    .sort((a,b) => rank(a) - rank(b)).slice(0, counts[type]).map(t => t.id));
}

export function planPractice(runs, date, settings = {}, resume = true) {
  const last = runs[runs.length-1];
  if (resume && last && !last.endedAt) return last;
  const prefs=practiceSettings(settings);
  const {unit,section}=prefs;
  const custom=!!section||prefs.custom;
  const number = last ? last.number + 1 : 0;
  const prior = [...runs].reverse().find(r => !r.custom&&(r.unit||0)===unit);
  const cycle = unit ? lessonOrder.filter(i=>lessons[i][0].unit===unit) : lessonOrder;
  const lesson = cycle[(cycle.indexOf(prior?.lesson)+1)%cycle.length];
  const due = reviewQueue(runs).filter(item => item.due <= date&&(!unit||tasks[item.id].unit===unit));
  const ids = custom ? customIds(runs,prefs,due) : lessons[lesson].map(t => t.id);
  const alreadyAdded = runs.filter(r => r.date === date && !r.custom)
    .reduce((n, r) => n + r.attempts.filter(a => r.reviews.includes(a.id)).length, 0);
  const dueIds = due.map(item => item.id);
  const reviews = custom ? ids.filter(id => dueIds.includes(id))
    : dueIds.filter(id => !ids.includes(id)).slice(0, Math.max(0, 2 - alreadyAdded));
  if (!custom) ids.splice(2, 0, ...reviews);
  // Removing an earlier record must not reuse a later round's visible number.
  const round = runs.reduce((max, r) => r.date === date ? Math.max(max, r.round || 1) : max, 0) + 1;
  return { date, number, round, custom, unit, section, sectionName:sections[section], lesson, ids, reviews, cursor: 0, attempts: [] };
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

