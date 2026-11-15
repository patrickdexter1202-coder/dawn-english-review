const normalize=(s,sensitive)=>{let v=String(s).trim().replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ');return sensitive?v:v.toLowerCase();};
export function grade(q,answer){if(q.segments?.length){const values=Array.isArray(answer)?answer:[];const parts=q.segments.map((s,i)=>grade({...s,caseSensitive:q.caseSensitive},values[i]??''));return {correct:values.length===q.segments.length&&parts.every(p=>p.correct),parts,answer};}return {correct:(q.answers||[]).some(a=>normalize(a,q.caseSensitive)===normalize(answer,q.caseSensitive)),answer:String(answer)};}
export function stats(attempts=[]){const result={};for(const a of attempts){const s=result[a.questionId]??={attempts:0,wrong:0,streak:0,assisted:0};s.attempts++;if(a.assisted)s.assisted++;if(!a.correct){s.wrong++;s.streak=0;}else if(!a.assisted)s.streak++;else s.streak=0;s.last=a.at;s.active=(s.wrong>0||s.assisted>0)&&s.streak<3;}return result;}
export function plan(pool,attempts=[],size=20,all=false){const s=stats(attempts);for(const q of pool)if(q.segments?.length){const parts=q.segments.map(p=>s[q.id+'::'+p.id]);s[q.id]=parts.every(Boolean)?{active:parts.some(p=>p.active),wrong:parts.reduce((a,p)=>a+p.wrong,0)}:parts.some(p=>p?.active)?{active:true,wrong:parts.reduce((a,p)=>a+(p?.wrong||0),0)}:undefined;}return [...pool].sort(()=>Math.random()-.5).filter(q=>all||!s[q.id]||s[q.id].active).sort((a,b)=>((s[b.id]?.active?100:0)+(s[b.id]?.wrong||0))-((s[a.id]?.active?100:0)+(s[a.id]?.wrong||0))).slice(0,size);}
export function expandPlan(groups){return groups.flatMap(q=>q.segments?.length?q.segments.map((s,i)=>({...q,...s,id:q.id+'::'+s.id,groupId:q.id,compound:true,segmentIndex:i,segmentTotal:q.segments.length,groupSegments:q.segments,segments:null,phonetic:''})):q);}
// Keep word boundaries and punctuation. Never expose all letters of a multi-letter word.
export function makeHint(answer,difficulty='medium'){
 const level=['easy','medium','hard'].includes(difficulty)?difficulty:'medium';
 return String(answer).split(/\s+/).map(word=>{
  const letters=[...word],indexes=letters.map((c,i)=>/[a-z]/i.test(c)?i:-1).filter(i=>i>=0),n=indexes.length;
  const count=n<=1?n:Math.min(n-1,level==='easy'?Math.max(1,Math.ceil(n*.6)):level==='medium'?Math.max(1,Math.ceil(n*.3)):1);
  // P09 reveals the word ends; easy additionally places evenly spaced middle letters.
  const show=new Set(count===1?[indexes[0]]:Array.from({length:count},(_,i)=>indexes[Math.round(i*(n-1)/(count-1))]));
  return letters.map((c,i)=>/[a-z]/i.test(c)&&!show.has(i)?'_':c).join(' ');
 }).join('   ');
}
export function roundSummary(round=[],planned=round.length){const independent=round.filter(a=>a.correct&&!a.assisted).length,assisted=round.filter(a=>a.assisted).length,wrong=round.filter(a=>!a.correct).length;return {planned,completed:round.length,unanswered:Math.max(0,planned-round.length),independent,assisted,wrong,reinforce:round.length-independent};}
export function wordMeanings(q,content={}){const normalize=s=>String(s).toLowerCase().replace(/’/g,"'").trim();const textbook=new Map((content.items||[]).filter(x=>x.type==='word'&&/[\u3400-\u9fff]/.test(x.meaning||'')).map(x=>[normalize(x.english),x.meaning]));const words=String(q.answers?.[0]||'').replace(/’/g,"'").match(/[A-Za-z]+(?:'[A-Za-z]+)*(?:-[A-Za-z]+)*/g)||[];return words.map((word,index)=>{const key=normalize(word),record=content.glossary?.[key];return {position:index+1,meaning:textbook.get(key)||record?.meaning||'词义暂未收录',source:textbook.has(key)?'textbook':record?.source||'missing'};});}
export function chineseMeaning(q,content={}){if(/[\u3400-\u9fff]/.test(q.prompt||''))return q.prompt;const x=content.items?.find(x=>x.id===q.itemId);if(/[\u3400-\u9fff]/.test(x?.meaning||''))return x.meaning;const parts=wordMeanings(q,content);return parts.length===1&&parts[0].source!=='missing'?parts[0].meaning:q.prompt||'';}
export function initialOf(q){return String(q.speechText||q.answers?.[0]||'').match(/[a-z]/i)?.[0].toUpperCase()||'';}
export function isDictation(q){return q.mode==='word'||q.mode==='phrase';}
export function selectedPlan(exercises,ids){
 const active=new Set(ids);
 return exercises.filter(q=>q.unit!=='TERM'&&isDictation(q)).flatMap(q=>{
  if(!q.segments?.length)return active.has(q.id)?[q]:[];
  const segments=q.segments.filter(part=>active.has(q.id+'::'+part.id));
  return segments.length?[{...q,segments}]:[];
 });
}
export function reviewPool(exercises,selection={}){
 const {scope='unit',mode='all',unit='all',topic='all',letter='all',term='all'}=selection;
 return exercises.flatMap(q=>{
  if(scope==='term')return q.unit==='TERM'&&(term==='all'||q.tags?.includes(term))?[q]:[];
  if(q.unit==='TERM'||(mode!=='all'&&q.mode!==mode))return [];
  if(scope==='alphabet'){
   if(!['word','phrase'].includes(q.mode))return [];
   if(letter==='all')return [q];
   if(q.segments?.length){const segments=q.segments.filter(s=>initialOf(s)===letter);return segments.length?[{...q,segments}]:[];}
   return initialOf(q)===letter?[q]:[];
  }
  return (unit==='all'||q.unit===unit)&&(topic==='all'||q.tags?.includes(topic))?[q]:[];
 });
}
