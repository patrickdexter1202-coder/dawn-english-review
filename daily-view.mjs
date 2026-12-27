import { grade, optionsFor, planPractice, recentSkills, reviewQueue, score, skills, tasks, lessons, practiceUnits, unitName, unitTopic, practiceSettings, describePractice, finishedToday, unitLimits, sections, sectionStats, unitFocus } from './daily.mjs';

const plain = value => value.replace(/[\[\]]/g, '');
const checks = ['写到了题目要求的内容', '检查了主语、动词和词尾', '检查了大写、拼写和标点'];
const words = text => text.match(/[a-z]+(?:['’-][a-z]+)*/gi)?.length ?? 0;
const markSound = text => text.replace(/\[([^\]]+)\]/g, '<u>$1</u>');

// Session snapshots keep records readable even when the question bank is updated.
export function makeAttempt(task, values, at, day) {
  return {
    id: task.id, day, at, values, marks: grade(task, values),
    title: skills[task.type], text: task.text, prompt: task.prompt,
    labels: task.fields.map(f => f.label),
    keys: task.fields.map(f => plain(f.answers[0])),
  };
}

const settingsKey = 'dawn-review-daily-preferences-v1';
const standardMix = {spell:1, sound:1, bank:1, grammar:1, sentence:1, cloze:1, read:1, write:1};
const focusHints={
  g:unitFocus,
  m:['实验课选词与活动拼写','家庭聚会与视频通话','烹饪步骤与饮食搭配','运动装备与安全建议','救助小猫与动物保护色','旅行搭配与交通建议'],
  r:['课表与校园活动','家务分工与健康建议','甜点做法与美食节','运动会通知与比分','农场产量与动物园导览','行程时间与计划变更'],
  w:['介绍喜欢的一节课','描写家庭庆祝场景','为午餐搭配食物','报道接力赛','介绍动物朋友','设计上海一日游']
};
const defaultSizes={g:5,r:2,m:5,w:1};
const starterHints={g:'代词、冠词与基础问句',r:'购物、天气、校园、家庭与电影',m:'自我介绍、学习用品与时间安排',w:'新同学、学习计划与电影短评'};
const lessonUnit = row => lessons[row.lesson]?.[0].unit;
const overviewHints={g:'词形、选择与句型',r:'短文选择与简答',m:'拼写、选词与填空',w:'主题练笔与例文自查'};

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey));
    if (saved) return practiceSettings(saved);
  } catch {}
  return practiceSettings({counts:standardMix});
}

function quantities(max, value, min=0) {
  return Array.from({length:max-min+1}, (_, i) => i+min)
    .map(n => `<option ${n===value?'selected':''}>${n}</option>`).join('');
}

export function openDaily({ focusMode=false, host, runs, save, close, esc, today, record, releaseId, setPlanning }) {
  let run;
  let retry = false;
  let settings = loadSettings();
  const plan = () => planPractice(runs,day(),{...settings,section:focusMode ? settings.section||'g' : ''},false);
  const label = row => sections[row.section] || (row.custom?'自选组合':'推荐套题');
  let storageWarning = '';
  const day = () => today(Date.now());
  const get = selector => host.querySelector(selector);

  function updateSettings(change, focus) {
    settings = practiceSettings({...settings, ...change});
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)); }
    catch { storageWarning='浏览器无法保存设置，离开后需重新选择。'; }
    planner();
    get(focus)?.focus({preventScroll:true});
  }

  function begin() {
    run = plan();
    if (!run.ids.length) return;
    retry = false;
    render();
  }

  function focusPicker(unit, section, planned) {
    const stats=sectionStats(runs,unit);
    const total=Object.values(stats).reduce((n,row)=>n+row.total,0);
    const range=unitName(unit)+(unit?' · '+unitTopic(unit):'');
    const tiles=Object.entries(sections).map(([key,name])=>{
      const {total,tried,unseen}=stats[key];
      const hint=unit==='S'?starterHints[key]:unit?focusHints[key][unit-1]:overviewHints[key];
      return `<button data-section="${key}" aria-pressed="${section===key}">
        <span>${name}<small>${total} 组</small></span>
        <small class="focus-topic">${hint}</small>
        <small class="focus-progress">已练 ${tried} · 未练 ${unseen}</small>
      </button>`;
    }).join('');
    const max=Math.min(20,stats[section].total);
    return `<div class="focus-range" role="status"><strong>${range}</strong>题库共 ${total} 组</div>
      <div class="focus-tiles">${tiles}</div>
      <div class="scope-detail"><p>本轮 · ${unitName(unit)} · ${sections[section]}</p>
        <label>每轮<select id="focus-size" aria-label="分类练习组数">${quantities(max,planned.ids.length,1)}</select>组</label>
      </div>`;
  }

  function planner() {
    setPlanning(true);
    host.className='daily-plan';
    const date = day();
    const complete = finishedToday(runs, date);
    const {custom, counts, goal,unit} = settings;
    const section=settings.section||'g';
    const planned=plan();
    const limits=unitLimits(unit);
    const amount=Math.min(5,limits.spell);
    const last = runs[runs.length-1];
    const pending = last && !last.endedAt ? last : null;
    const previous = [...runs].reverse().find(r => r.endedAt && !r.early && (r.finishedDay ?? r.date) === date);
    const detail = describePractice(planned.ids);
    const title = planned.custom ? label(planned)+(planned.unit?' · '+unitName(planned.unit):'') : unitName(lessonUnit(planned))+' · '+unitTopic(lessonUnit(planned));
    const passages=planned.ids.map(id=>tasks[id].title).filter(Boolean);
    const types = Object.keys(skills);
    const summary = types.map(type => {
      const n = planned.ids.filter(id => tasks[id].type === type).length;
      return n ? `<li>${skills[type]}<b>× ${n}</b></li>` : '';
    }).join('');
    const unitBar = `<div class="unit-strip" role="group" aria-label="练习单元">
      ${practiceUnits.map(i=>`<button data-unit="${i}" aria-pressed="${unit===i}">${unitName(i)}<small>${unitTopic(i)}</small></button>`).join('')}
    </div>`;
    host.innerHTML=`<style>${dailyStyles}</style>
      <div class="plan-head">
        <h1>${focusMode?'分类复习':'今日综合练习'}</h1>
        <div class="plan-goal">
          <label>每日目标<select id="daily-goal" aria-label="每日目标轮数">${quantities(10,goal,1)}</select>轮</label>
          <span>已完成 ${complete} 轮${complete>=goal?' · 已达标':''}</span>
        </div>
      </div>
      ${unitBar}
      ${pending ? `<div class="plan-panel"><strong>上轮进度 · ${label(pending)} · 已提交 ${pending.attempts.length} / ${pending.ids.length} 组</strong> <button class="button light" id="resume-daily">继续上轮</button></div>` : ''}
      <div class="plan-panel">
        ${focusMode ? focusPicker(unit,section,planned) : `<div class="plan-switch">
          <button id="balanced" aria-pressed="${!custom}">推荐套题</button>
          <button id="custom-mix" aria-pressed="${custom}">自选组合</button>
        </div>`}
        ${focusMode ? `<ul class="plan-list">${summary}</ul>` : custom ? `<div class="plan-tools">
          <span>每轮各做几组？选 0 可跳过。</span>
          <button id="spelling-only">音标专项 · ${amount} 题</button>
          <button id="mix-reset">恢复默认</button>
          <button id="mix-clear">全部清零</button>
        </div>
        <div class="plan-inputs">${types.map(type => `<label>
          <span>${skills[type]}${type==='bank'?'<small>每组 3 空</small>':type==='read'?'<small>每组 '+(unit==='S'?'5':unit?'2':'2 或 5')+' 题</small>':''}</span>
          <select data-count="${type}" aria-label="${skills[type]}组数">${quantities(limits[type],Math.min(limits[type],counts[type]))}</select>
        </label>`).join('')}</div>` :
        `<h2>${title}</h2><ul class="plan-list">${summary}</ul>`}
        ${passages.length?`<p class="plan-note">Starter 阅读改编 · ${passages.join("、")}</p>`:""}
        <div class="plan-total">
          <div aria-live="polite"><strong>${detail ? (planned.section?'本轮 ':'')+planned.ids.length+' 组 · '+detail : '请至少选一组题'}</strong>
          <p>${planned.reviews.length?'含 '+planned.reviews.length+' 组到期复习。':''}${planned.section?'优先复习到期错题，再选没做过或较久没练的题。':planned.custom?'按所选数量出题，优先复习到期错题。':(planned.unit?'本单元 4 套':lessons.length+' 套')+'依次轮换，每天最多加 2 组到期错题。'}</p></div>
          <button id="begin-daily" class="button primary large" ${detail?'':'disabled'}>${pending?'结束上轮并开始本轮':complete>=goal?'再练一轮':complete?'开始下一轮':focusMode?'开始分类复习':'开始综合练习'} →</button>
        </div>
        ${previous ? '<button class="text-button" id="last-report">查看上轮小结</button>' : ''}
        <p class="plan-note">${storageWarning || '本机记住题型和每日目标。完成目标后仍可加练。'}</p>
      </div>`;
    get('#daily-goal').onchange = e => updateSettings({goal:Number(e.target.value)}, '#daily-goal');
    for(const el of host.querySelectorAll('[data-unit]'))el.onclick=()=>updateSettings({unit:el.dataset.unit==='S'?'S':Number(el.dataset.unit)},'[data-unit="'+el.dataset.unit+'"]');
    for(const el of host.querySelectorAll('[data-section]'))el.onclick=()=>{
      const key=el.dataset.section;
      if(key!==section)updateSettings({section:key,size:defaultSizes[key]},'[data-section="'+key+'"]');
    };
    if(get('#focus-size'))get('#focus-size').onchange=e=>updateSettings({section,size:Number(e.target.value)},'#focus-size');
    const actions = {
      '#balanced':{custom:false}, '#custom-mix':{custom:true},
      '#mix-clear':{counts:{}}, '#mix-reset':{counts:standardMix}, '#spelling-only':{counts:{spell:amount}},
    };
    for (const [selector, change] of Object.entries(actions)) {
      if (get(selector)) get(selector).onclick = () => updateSettings(change, selector);
    }
    for (const control of host.querySelectorAll('[data-count]')) control.onchange = () => {
      const type = control.dataset.count;
      updateSettings({counts:{...counts,[type]:Number(control.value)}}, '[data-count="'+type+'"]');
    };
    if (pending) get('#resume-daily').onclick=()=>{run=pending;retry=false;render();};
    get('#begin-daily').onclick=()=>{
      if (pending) {
        if (!window.confirm('结束上轮并开始所选练习？已提交的作答会保留。')) return;
        run=pending;
        commit({early:true,endedAt:new Date().toISOString(),finishedDay:day()});
      }
      begin();
    };
    if (previous) get('#last-report').onclick=()=>{run=previous;render();};
  }

  function commit(changes) {
    const now = new Date().toISOString();
    run = { ...run, ...changes, sessionId: run.sessionId || crypto.randomUUID(), startedAt: run.startedAt || now };
    const index = runs.findIndex(r => r.sessionId === run.sessionId);
    if (index === -1) runs.push(run);
    else runs[index]=run;
    save({
      id: run.sessionId, method: 'daily-v1', startedAt: run.startedAt, endedAt: run.endedAt,
      reason: run.early ? 'early-end' : run.endedAt ? 'completed' : undefined, releaseId,
      planned: run.ids.length, completed: run.attempts.length, daily: run,
    });
  }

  function fields(task) {
    const bank = task.type === 'bank'||!!task.wordBox;
    const options = bank && optionsFor(task.fields[0].choices,run.date,task.wordBox?task.id+'-bank':task.id);
    const intro = bank ? `<p class="daily-bank">${options.map(esc).join(' · ')}<small>每词限用一次，多一个选项。</small></p>` : '';
    return intro + `<div class="${bank ? 'daily-blanks' : ''}">` + task.fields.map((field, i) => {
      const attrs = `name="answer${i}" aria-label="${esc(field.label)}" required`;
      let control;
      if (bank) {
        control = `<select ${attrs}><option value="">选词</option>${options.map(v => `<option>${esc(v)}</option>`).join('')}</select>`;
      } else if (field.choices && task.title) {
        const choices=optionsFor(field.choices,run.date,task.id+'-'+i);
        control=`<select ${attrs}><option value="">请选择</option>${choices.map(v=>`<option>${esc(v)}</option>`).join('')}</select>`;
      } else if (field.choices) {
        const options=optionsFor(field.choices,run.date,task.id);
        control = '<div class="daily-options">' + options.map((v, j) =>
          `<label><input type="radio" required name="answer${i}" value="${esc(v)}"><span>${String.fromCharCode(65 + j)}</span><span>${markSound(esc(v))}</span></label>`
        ).join('') + '</div>';
      } else {
        control = `<input type="text" ${attrs} autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="180">`;
      }
      return `<fieldset><legend>${esc(field.label)}</legend>${control}</fieldset>`;
    }).join('') + '</div>';
  }

  function form(task) {
    const writing = task.type === 'write';
    const draft = run.draft || '';
    return `<form id="daily-answer">${writing ? `
      <details><summary>需要开头提示</summary><p>${esc(task.scaffold)}</p></details>
      <textarea name="answer0" aria-label="我的练笔" required rows="6" maxlength="2000" spellcheck="false" autocorrect="off">${esc(draft)}</textarea>
      <small>已写 <span id="daily-count">${words(draft)}</span> 词 · 写完对照例文，自查不计分</small>` : fields(task)}
      <div class="daily-actions">
        ${writing ? '' : '<button type="button" id="daily-skip">不会，先看解析</button>'}
        <button class="daily-primary" type="submit">${writing ? '对照例文' : retry ? '检查订正' : '提交答案'} →</button>
      </div></form>`;
  }

  function feedback(task, attempt) {
    const writing = task.type === 'write';
    const missed = attempt.marks.includes(false);
    const review = attempt.correction;
    const result = writing ? `<div class="daily-feedback"><strong>我的练笔</strong><p>${esc(attempt.values[0])}</p>
      <strong>参考写法</strong><p>${esc(task.sample)}</p></div>
      <p>按实际情况勾选，练笔不计分。</p>${checks.map((item, i) =>
        `<label class="daily-check"><input type="checkbox" value="${i}" ${attempt.checks?.includes(i) ? 'checked' : ''}>${item}</label>`).join('')}`
    : `<div class="daily-feedback" role="status"><strong>${missed ? '再看一遍线索' : '答对了'}</strong>
      ${task.fields.map((f, i) => `<div>
        ${task.fields.length > 1 ? '<small>' + esc(f.label) + '</small><br>' : ''}
        <span class="${attempt.marks[i] ? 'answer-ok' : 'answer-miss'}">${attempt.marks[i] ? '✓' : '✗'} ${esc(plain(attempt.values[i] || '未答'))}</span>
        ${attempt.marks[i] ? '' : '<b> → ' + esc(plain(f.answers[0])) + '</b>'}
        <p>${esc(f.clue)}</p></div>`).join('')}</div>
      ${review ? '<p>订正 · ' + review.values.map(v => esc(plain(v || '未答'))).join(' / ') + ' · ' + (review.marks.every(Boolean) ? '已答对' : '仍需练习') + '</p>' : ''}
      ${missed ? '<small>保留第一次答案，明天起安排复习。</small>' : ''}`;
    return result + (task.section ? `<small>${task.title?'按校内阅读改编':'按校内考点另编'} · ${unitName(task.unit)} · ${sections[task.section]}</small>` : '') + `<div class="daily-actions">
      ${missed && !review ? '<button type="button" id="daily-retry">遮住答案再做</button>' : ''}
      <button class="daily-primary" id="daily-next">${run.cursor+1===run.ids.length ? '完成并看小结' : '下一组'} →</button></div>`;
  }

  function report() {
    const history = runs;
    const stats = recentSkills(history, today(Date.now()));
    const pending = reviewQueue(history);
    const weak = stats.filter(s => s.right < s.total).sort((a, b) => a.right/a.total - b.right/b.total)[0];
    const first = score(run.attempts.filter(a => !run.reviews.includes(a.id)));
    const review = score(run.attempts.filter(a => run.reviews.includes(a.id)));
    const written = run.attempts.filter(a=>tasks[a.id].type==='write').length;
    const complete = finishedToday(history,day());
    const progress = [first.total && '常规题首答 '+first.right+' / '+first.total, written && '练笔 '+written+' 篇'].filter(Boolean);
    return `<div class="daily-kicker">${esc(run.date)} · ${run.custom?label(run):unitTopic(lessonUnit(run))}</div>
      <h1>${run.section?'分类复习':'综合练习'}完成</h1><p class="daily-question">${progress.join(' · ')}</p>
      ${review.total ? '<p>到期复习 ' + review.right + ' / ' + review.total + '</p>' : ''}
      ${record({daily: run}, false)}
      <h2>近 7 天各题型首答</h2><small>只统计常规题，不含复习、订正和练笔。</small>
      <div class="daily-stats">${stats.map(s => `<div>${s.name}<strong>${s.right}/${s.total}</strong></div>`).join('')}</div>
      <p>${weak ? '优先巩固「' + weak.name + '」。' : stats.length?'近 7 天已统计的常规题都答对了。':'近 7 天暂无常规题记录。'}
      ${pending.length ? '还有 ' + pending.length + ' 组待复习。' : '目前没有待复习的错题。'}</p>
      <strong>今天完成 ${complete} 轮 · 目标 ${settings.goal} 轮${complete>=settings.goal?'，已达标':''}</strong>
      <div class="daily-actions"><button data-plan>调整组合</button>
      <button class="daily-primary" id="again">${runs[runs.length-1]?.endedAt ? '再练一轮' : '继续未完成练习'} →</button></div>`;
  }

  function render() {
    setPlanning(false);
    host.className='daily-layout';
    const task = tasks[run.ids[run.cursor]];
    const attempt = run.attempts[run.cursor];
    const input = !attempt || retry;
    host.innerHTML = `<style>${dailyStyles}</style><aside>
      <button class="daily-back" data-daily-home>‹ 返回首页</button>
      <div class="daily-kicker">上海六上　/　第 ${Number(run.round)||1} 轮</div>
      <h2>${label(run)}</h2><p>已完成 ${Number(run.cursor)} / ${run.ids.length} 组</p>
      <progress aria-label="综合练习进度" max="${run.ids.length}" value="${Number(run.cursor)}"></progress>
      <ol>${run.ids.map((id, i) => `<li ${i === run.cursor ? 'aria-current="step"' : ''}>
        <span>${i < run.cursor ? '✓' : i + 1}</span>${run.reviews.includes(id) ? '复习 · ' : ''}${skills[tasks[id].type]}</li>`).join('')}</ol>
      <button class="daily-back" data-plan>返回练习设置</button></aside>
      <section class="daily-sheet">${run.endedAt ? report() : `
        <div class="daily-kicker">${unitName(task.unit)}　/　${unitTopic(task.unit)}${run.reviews.includes(task.id) ? ' · 到期复习' : ''}</div>
        <h1>${task.title||skills[task.type]}</h1><p class="daily-question">${esc(task.text)}</p>
        ${task.prompt ? '<p>' + esc(task.prompt) + ' ' + task.goal + '。</p>' : ''}
        ${input ? form(task) : feedback(task, attempt)}`}</section>`;
    host.querySelectorAll('[data-daily-home]').forEach(b => b.onclick = close);
    host.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => {planner();window.scrollTo(0,0);});
    if (get('#again')) get('#again').onclick = () => {
      if (!focusMode && settings.custom && !Object.values(settings.counts).some(Boolean)) planner();
      else if (runs.length && !runs[runs.length-1].endedAt) {run=runs[runs.length-1];retry=false;render();}
      else begin();
    };
    const answer = get('form');
    if (answer) {
      const submit = () => {
        const data = new FormData(answer);
        const values = Array.from({length: task.fields.length || 1}, (_, i) => (data.get('answer' + i) || '').trim());
        const now = new Date();
        const entry = makeAttempt(task, values, now.toISOString(), today(now));
        const next = retry ? { ...attempt, correction: { values, marks: entry.marks, at: entry.at } } : entry;
        commit({ draft: undefined, attempts: [...run.attempts.slice(0, run.cursor), next] });
        retry = false;
        render();
      };
      answer.onsubmit = e => { e.preventDefault(); submit(); };
      if (get('#daily-skip')) get('#daily-skip').onclick = submit;
      answer.oninput = () => {
        const skip = get('#daily-skip');
        if (skip) skip.hidden = [...answer.querySelectorAll('input,select')].every(el => el.type === 'radio' ? answer.querySelector('input:checked') : el.value.trim());
        const entries = [...answer.querySelectorAll('input[type=text],textarea')];
        for (const el of entries) el.setCustomValidity(el.value && !el.value.trim() ? '请填写答案' : '');
        if (task.type === 'write') {
          const draft = get('textarea').value;
          get('#daily-count').textContent = words(draft);
          commit({ draft });
        }
        const selects = [...answer.querySelectorAll('.daily-blanks select')];
        const used = selects.map(el => el.value);
        for (const el of selects) for (const option of el.options) {
          option.disabled = !!option.value && el.value !== option.value && used.includes(option.value);
        }
      };
    }
    if (get('#daily-retry')) get('#daily-retry').onclick = () => { retry = true; render(); };
    if (get('#daily-next')) get('#daily-next').onclick = () => {
      const cursor = run.cursor + 1;
      commit({ cursor, ...(cursor === run.ids.length && { endedAt: new Date().toISOString(), finishedDay:day() }) });
      render();
    };
    for (const box of host.querySelectorAll('.daily-check input')) box.onchange = () => {
      const checks = [...host.querySelectorAll('.daily-check input:checked')].map(el => Number(el.value));
      commit({ attempts: [...run.attempts.slice(0, run.cursor), { ...attempt, checks }] });
    };
    window.scrollTo(0, 0);
    const current = get('[aria-current="step"]');
    if (current) current.parentElement.scrollTop = current.offsetTop - current.parentElement.offsetTop - 80;
    const focus = (task?.type !== 'read' && get('input[type=text],textarea')) || get('#daily-next') || get('h1');
    if (focus.tagName === 'H1') focus.tabIndex = -1;
    focus.focus({preventScroll:true});
  }
  planner();
}

// Loaded with the exercise screen. Home and records keep their own small stylesheet.
const dailyStyles = `
.daily-plan {font-size:18px}
.unit-strip,.focus-tiles{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px;margin-bottom:18px}
.unit-strip button,.focus-tiles button{color:var(--ink);background:#ffffff80;border:1px solid #fff;min-height:66px;border-radius:16px;padding:10px 4px;font-size:19px;cursor:pointer}
.unit-strip small,.focus-tiles small{display:block;font-size:14px;margin-top:5px}
.unit-strip [aria-pressed=true]{background:var(--ink);color:white}
.focus-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}
.focus-range{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:14px;font-size:16px}
.focus-range strong{font-size:19px}
.focus-tiles button{display:flex;flex-direction:column;padding:16px;text-align:left;font-size:24px;line-height:1.4}
.focus-tiles .focus-topic{flex:1}
.focus-tiles .focus-progress{border-top:1px solid var(--line);padding-top:7px;margin-top:9px;color:var(--soft)}
.focus-tiles button>*{width:100%}
.focus-tiles span{display:flex;align-items:center;justify-content:space-between}
.focus-tiles [aria-pressed=true]{background:#eaf1ff;color:#163e99;border-color:#356aec;box-shadow:inset 0 0 0 1px #356aec}
.focus-tiles [aria-pressed=true] span:after{content:'✓';order:1}
.focus-tiles span small{order:2;margin:0 0 0 auto;padding-left:8px;white-space:nowrap;font:bold 16px system-ui,sans-serif}
.scope-detail,.scope-detail label{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin:0}
.daily-plan .scope-detail label{flex-direction:row;flex-wrap:nowrap}.scope-detail{margin:14px 0;padding-bottom:15px;border-bottom:1px solid var(--line)}
.scope-detail p{margin:0;font-size:17px}
@media(max-width:850px){.focus-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.focus-tiles button{padding:12px}.unit-strip{gap:6px}.unit-strip small{font-size:13px}}
@media(max-width:745px){.unit-strip{grid-template-columns:repeat(4,minmax(0,1fr))}.unit-strip button{font-size:16px;min-height:48px}.focus-tiles button{font-size:19px;padding:10px 7px}.focus-tiles small{font-size:12px}.focus-tiles span small{padding-left:3px}.scope-detail p{font-size:16px}.focus-tiles [aria-pressed=true] span:after{display:none}}
.plan-head,.plan-goal,.plan-goal label,.plan-tools,.plan-total,.plan-switch {display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.plan-head,.plan-total {justify-content:space-between}
.study-body .plan-head h1 {margin:0;font-size:clamp(26px,3vw,36px);line-height:1.3}
.plan-head {margin:20px 0}
.plan-goal label {flex-direction:row;gap:10px;margin:0;font-size:18px}
.plan-goal span,.plan-note,.plan-total p {color:var(--soft);font-size:16px}
.daily-plan label select {width:76px;min-height:44px;font-size:18px;border-radius:12px;background:#fffc;padding:6px 10px}
.plan-panel {border:1px solid #fffd;border-radius:26px;padding:clamp(16px,3vw,32px);background:#ffffff72}
.plan-panel h2 {margin:24px 0 12px;font-size:26px}
.plan-switch {width:max-content;max-width:100%;border:1px solid #fff;background:#ffffff75;border-radius:16px;padding:4px;gap:4px}
.plan-switch button,.plan-tools button {border:0;background:none;color:var(--soft);padding:8px 20px;border-radius:12px;min-height:44px}
.plan-switch button[aria-pressed=true]{background:var(--ink);color:white}
.plan-tools {margin:14px 0 6px;gap:6px}
.plan-tools span {margin-right:auto}
.plan-tools button,.plan-panel .text-button {color:#1f50bb;font-size:16px;padding:6px 10px;min-height:44px}
.plan-tools button:hover {background:#fff}
.plan-list,.plan-inputs {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));list-style:none;gap:0 32px;margin:0;padding:0}
.plan-list li,.plan-inputs label {display:flex;flex-direction:row;align-items:center;justify-content:space-between;margin:0;border-bottom:1px solid var(--line);padding:11px 0;font-size:19px;min-width:0}
.plan-list b {font-size:17px;color:var(--soft)}
.plan-inputs small{font-size:14px;color:var(--soft);margin-left:10px}
.plan-total {margin-top:24px}
.plan-total strong {font-size:23px}
.plan-total p,.plan-note {margin:6px 0 0}
.plan-total .button {min-width:210px}
.plan-note {font-size:14px}
@media(max-width:920px){
 .plan-list,.plan-inputs {grid-template-columns:repeat(2,minmax(0,1fr));column-gap:18px}
 .plan-inputs small{display:block;margin:0}
 .plan-tools span {width:100%}
}
@media(max-width:620px){
 .focus-range,.focus-range strong{font-size:15px}
 .focus-tiles span small{font-size:14px}
 .plan-head,.plan-goal {gap:8px}
 .plan-goal {justify-content:space-between;width:100%}
 .plan-goal label,.plan-goal span {font-size:16px}
 .plan-switch {width:100%;display:grid;grid-template-columns:1fr 1fr}
 .plan-switch button {padding:6px;font-size:16px}
 .plan-list li {font-size:16px;gap:6px;flex-wrap:wrap}
 .plan-list b {font-size:14px}
 .plan-inputs {grid-template-columns:1fr}
 .plan-inputs label {padding:5px 0;font-size:17px}
 .plan-inputs small {display:inline;margin-left:6px}
 .plan-tools button {padding:4px;font-size:15px}
 .plan-total .button {width:100%}
 .plan-total strong {font-size:20px}
}
.daily-layout {
  width: min(1020px, 100%);
  margin: 0 auto;
  padding: 22px 0 45px;
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 48px;
  outline: none;
}
.daily-layout button { min-height: 44px; cursor: pointer; }
.daily-layout button:disabled { opacity: .58; cursor: default; }
.daily-layout aside { padding: 0 4px; }
.daily-layout h2 { margin: 12px 0; font-size: 1.65rem; font-weight: 400; }
.daily-layout progress { display: block; width: 100%; height: 9px; accent-color: var(--blue); }
.daily-back { display: flex; gap: 6px; align-items: center; padding: 0; border: none; background: none; margin-bottom: 22px; }
.daily-kicker { color: #295491; font: 600 .88rem/1.6 system-ui, sans-serif; letter-spacing: .05em; }
.daily-layout ol { padding: 0; margin: 18px 0; list-style: none; max-height:44vh; overflow:auto; }
.daily-layout li { display: flex; gap: 12px; align-items: center; min-height: 38px; color: var(--soft); }
.daily-layout li span { width: 22px; text-align: center; font-size: 1.12rem; }
.daily-layout li[aria-current] { color: #154bac; font-weight: 600; font-size: 1.15rem; }
.daily-layout li[aria-current] span { line-height:22px; color: white; border-radius: 50%; background: var(--blue-deep); }
.daily-sheet {
  min-width: 0;
  align-self: start;
  padding: clamp(26px, 4vw, 48px);
  border: 1px solid white;
  border-radius: 34px;
  background: #ffffffa6;
  box-shadow: 0 24px 60px #2646781a;
  line-height: 1.65;
  font-size: 1.1rem;
  overflow-wrap: anywhere;
}
.daily-sheet h1 { margin: 8px 0 22px; font-weight: 400; font-size: clamp(2rem, 4vw, 3rem); line-height: 1.15; }
.daily-question, .daily-record p, .daily-feedback p { white-space: pre-line; }
.daily-question { margin: 0 0 22px; font: 1.38rem/1.65 Georgia, "KaiTi", serif; }
.daily-sheet fieldset { border: 0; min-width: 0; margin: 18px 0 0; padding: 0; }
.daily-sheet legend { font-size: 1.08rem; padding: 0 0 8px; color: var(--soft); }
.daily-sheet :is(input[type="text"],select,textarea), .daily-options label {
  width: 100%;
  border-radius: 14px;
  border: 1px solid #a7bfe0;
  color: var(--ink);
  background: #fff;
  min-height: 52px;
  padding: 10px 14px;
  font: 1.2rem/1.5 Georgia, "KaiTi", serif;
}
.daily-sheet textarea { resize: vertical; margin: 10px 0 0; }
.daily-options { display: grid; grid-template-columns:minmax(0,1fr); gap: 10px; }
.daily-options label, .daily-check { cursor: pointer; display: grid; gap: 12px; align-items: center; margin:0; min-width:0; }
.daily-options label {grid-template-columns:20px 1.1em minmax(0,1fr);min-height:52px}
.daily-options label span:first-of-type {color:var(--soft);text-align:center}
.daily-options label span:last-child {white-space:normal;word-break:normal;overflow-wrap:break-word}
.daily-check {grid-template-columns:20px minmax(0,1fr);min-height:44px}
.daily-sheet .daily-options input[type=radio],.daily-sheet .daily-check input[type=checkbox] {
  width:19px;min-width:19px;max-width:19px;height:19px;min-height:19px;
  padding:0;margin:0;accent-color:var(--blue-deep);
}
.daily-options label:has(:checked) { background: #e2edff; border-color: var(--blue); }
.daily-options u { text-underline-offset: 4px; text-decoration-thickness: 2px; }
.daily-bank { margin: 12px 0; color: #194992; font-size: 1.2rem; }
.daily-bank small { display: block; margin-top: 6px; }
.daily-blanks { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 12px; }
.daily-sheet .daily-blanks select { font-size: 1.03rem; padding-inline: 8px; }
.daily-layout small { color: var(--soft); font-size: .92rem; }
.daily-actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: space-between; margin-top: 26px; }
.daily-actions button, .daily-layout .daily-primary {
  background: #ffffffb0; border: 1px solid var(--line); padding: 10px 18px; border-radius: 16px;
}
.daily-layout .daily-primary { background: var(--blue-deep); color: white; display: flex; gap: 16px; align-items: center; margin-left: auto; }
.daily-feedback { background: #fff; border-radius: 18px; padding: 20px; margin: 16px 0; }
.daily-feedback p, .daily-record p { margin: 4px 0 10px; }
.daily-feedback > strong { display: block; margin-bottom: 8px; }
.answer-ok { color: #11664d; }
.answer-miss { color: #a3371b; }
.daily-sheet summary { cursor: pointer; color: #154bac; padding-block: 10px; min-height: 44px; }
.daily-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 22px; margin: 14px 0; }
.daily-stats div { display: flex; justify-content: space-between; border-bottom: 1px solid var(--line); }
@media (max-width: 920px) {
  .daily-layout { grid-template-columns: minmax(0, 1fr); max-width: 680px; gap: 20px; padding-top: 10px; }
  .daily-layout aside { display: grid; gap: 4px; grid-template-columns: 1fr auto; align-items: center; }
  .daily-layout aside :is(h2,ol,small) { display: none; }
  .daily-back { margin: 0; justify-self: start; }
  .daily-layout aside p { margin: 0; grid-column: 2; grid-row: 2; }
  .daily-layout aside progress { width: 90%; }
}
@media (max-width: 680px) {
  .daily-layout { width: 100%; padding: 0 0 36px; gap: 14px; }
  .daily-sheet { padding: 22px 18px; border-radius: 24px; }
  .daily-question { font-size: 1.17rem; }
  .daily-stats { grid-template-columns: 1fr; }
  .daily-blanks { display: block; }
  .daily-sheet .daily-blanks fieldset { margin-top: 10px; }
  .daily-layout .daily-blanks legend { float: left; padding: 10px 12px 0 0; }
  .daily-sheet .daily-blanks select { width: calc(100% - 85px); }
}
@media (max-width: 390px) {
  .daily-actions button { font-size: 1rem; padding: 10px 12px; }
}


.study-body .daily-sheet h1{line-height:1.2;margin:8px 0 18px}
.study-body .daily-sheet h1:focus{outline:none}
.study-body .daily-sheet .daily-question{font-family:Georgia,DawnKai,serif}
.study-body .daily-sheet fieldset{display:block}
.daily-sheet .daily-actions button:not(.daily-primary){color:var(--ink)}
.daily-sheet button,.daily-layout .daily-back{color:var(--ink);font-size:17px}
.daily-sheet .daily-primary{color:#fff}
.daily-layout li[aria-current] span{line-height:22px}
.daily-layout .daily-back{justify-content:flex-start}

.daily-sheet .daily-options label{line-height:1.5}
.daily-sheet .daily-check{font-size:17px}
.daily-sheet .daily-feedback p{white-space:pre-wrap;overflow-wrap:anywhere}
@media(min-width:746px) and (max-width:920px){.daily-plan .unit-strip{grid-template-columns:repeat(4,minmax(0,1fr))}}
`;
