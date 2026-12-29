{
const $ = (s,e=document)=>e.querySelector(s), app=$('#app'), KEY='lashon-v1';
const rnd = n=>Math.floor(Math.random()*n), shuf = a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const uniq = a=>[...new Set(a)], NBR=/(?<![א-ת])[א-ת](?:-[א-ת]){2,3}(?![א-ת])/;
// ---------- שמירת התקדמות ----------
let S={t:0,sk:{},conf:{},miss:[],done:{},niq:true,diag:0,exams:[]}, remote=null, saveTm=0;
try{ const x=JSON.parse(localStorage.getItem(KEY)); if(x&&x.sk) S={...S,...x}; }catch(e){}
function save(){ S.t=Date.now(); try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){} clearTimeout(saveTm); if(remote) saveTm=setTimeout(()=>remote.set(JSON.parse(JSON.stringify(S))).catch(()=>{}),2500); }
async function sync(){ try{
  if(!window.claude||!claude.use) return;
  const [db,user]=await Promise.all([claude.use('db'),claude.use('user')]); if(!db||!user) return;
  const id=await user.id(); if(!id) return;
  const doc=db.doc('data/users/'+id+'/progress'), snap=await doc.get();
  if(snap.metadata&&snap.metadata.fromCache&&!snap.exists) return;
  const d=snap.exists&&snap.data(); remote=doc;
  if(d&&d.t>S.t){ S={...S,...JSON.parse(JSON.stringify(d))}; try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){} if(!busy) route(); }
  else if(S.t&&(!d||S.t>d.t)) save();
}catch(e){} }
let busy=false;
const m = k=>S.sk[k]||{n:0,m:0};
const lvl = k=>{const x=m(k);return !x.n?['none','עוד לא נבדק']:x.m<.55?['weak','חלש']:x.m<.8?['mid','בדרך']:['good','חזק']};
const kind=x=>Object.keys(SKILLS).filter(k=>SKILLS[k][1]===x), find=kind('f'), rest=kind('m'), other=kind('o'), outOf=kind('x'), morph=[...find,...rest];
function grade(sk,ok){ const x=S.sk[sk]||(S.sk[sk]={n:0,m:0}); x.m=x.n?x.m+.28*((ok?1:0)-x.m):(ok?.62:.15); x.n++; }

// ---------- שאלות ----------
const seenCount={}; const BQ={}; BANK.forEach(q=>{const n=seenCount[q[0]]=(seenCount[q[0]]||0)+1; BQ[q[0]+'_'+n]=q;});
const verbs=Object.values(V).filter(v=>SKILLS[GIZ[v.g].sk][1]!=='x'), every=Object.values(V), words=Object.values(W), of=g=>every.filter(v=>v.g===g);
// שורש כמו נ-כ-ר לא נשבר בין שורות
new MutationObserver(()=>{ const w=document.createTreeWalker(app,4), a=[]; while(w.nextNode()) if(NBR.test(w.currentNode.data)&&!w.currentNode.parentNode.closest('.nb,option,input')) a.push(w.currentNode);
  a.forEach(x=>{const s=document.createElement('span'); s.innerHTML=esc(x.data).replace(new RegExp(NBR,'g'),'<span class="nb">$&</span>'); x.replaceWith(...s.childNodes)}); }).observe(app,{childList:true,subtree:true});
const show = w=>S.niq?w:strip(w);
const all = v=>Object.keys(SLOTS).filter(s=>s!=='n'&&form(v,s));
const BCONF={paal:['nifal','piel','hifil'],nifal:['paal','piel','hufal'],piel:['paal','pual','hifil'],pual:['hufal','piel','nifal'],hifil:['piel','hufal','paal'],hufal:['pual','hifil','nifal'],hitpael:['piel','nifal','hifil']};
const skOf = v=>GIZ[v.g].sk;
const names=(a)=>a.map(x=>[...x].join('-'));
function rootOpts(v,A){
  const r=v.root, g=v.g, out=[], push=(x,w)=>{ const t=rootStr(x); if(t!==rootStr(r)&&!out.some(o=>o[0]===t)) out.push([t,w,gizOf(x)]); };
  const gw=x=>{const k=gizOf(x);return SEE[k==='nav'&&x[1]==='י'?'navy':k]+'. כאן זה לא קורה.'};
  if(r.length===4){ push([r[0],r[1],r[2]],'שכחתם אות. יש כאן ארבע אותיות שורש.'); push([r[1],r[2],r[3]],'האות הראשונה היא חלק מהשורש, ולא תחילית.'); push([r[0],r[2],r[3]],'שכחתם אות באמצע. יש כאן ארבע אותיות שורש.'); return out; }
  if(g==='shl'){
    A.cs.forEach((c,i)=>{ const x=bs(c); if(A.role[i]==='r'||r.includes(x)) return; const w=`האות ${x}׳ היא מוספית של ${A.role[i]==='p'?'הגוף והזמן':'הבניין'}, ולא אות שורש.`;
      if(i<A.map[0]) push([x,r[0],r[1]],w); else if(i>A.map[2]) push([r[1],r[2],x],w); else push([r[0],x,r[2]],w); });
    [[r[0],'ו',r[2]],['נ',r[1],r[2]],[r[0],r[1],'ה']].forEach(x=>push(x,`האות ${disp(x).find(l=>!r.includes(l))||'הזאת'}׳ אינה מופיעה במילים הקרובות: ${v.why}.`)); return shuf(out.slice(0,3));
  }
  let a,b; if(['hpn','hpz','hpy','npa','npv'].includes(g)){a=r[1];b=r[2]} else if(g==='nav'){a=r[0];b=r[2]} else {a=r[0];b=r[1]}
  const C={נ:['נ',a,b],י:['י',a,b],ו:[a,'ו',b],כ:[a,b,b],ה:[a,b,'ה'],א:[a,b,'א'],אא:['א',a,b]};
  const pri={hpn:['י','ו','כ','ה'],hpz:['נ','ו','כ'],hpy:['נ','ו','ה','כ'],npa:['י','ו','ה'],npv:['ו','נ','כ','ה'],nly:['א','ו','כ','נ'],nla:['ה','ו','כ','נ'],nav:['כ','נ','י','ה'],kfl:['ו','נ','ה']}[g];
  pri.forEach(k=>{ if(v.id==='hlk'&&k==='י') return; push(C[k],gw(C[k])); }); return out.slice(0,3);
}
// שאלות על שורש: אותו מנגנון לפועל מהטבלה ולמילה מתוך words.js
const LK=['hpn','hpy','nav','nly','nla'];
function subject(ref){
  if(ref.k==='w'){ const w=W[ref.v]; return w&&{v:w,w:w.word,A:w,how:howW(w),frames:wordFrames(w),sk:ref.sk||w.sk,kin:w.why}; }
  const v=V[ref.v]; if(!v) return null; return {v,w:form(v,ref.s),A:analyze(v,ref.s),how:how(v,ref.s),frames:verbFrames(v,ref.s),sk:ref.sk||skOf(v),kin:v.why}; }
const heard=A=>A.cs.filter((c,i)=>A.role[i]==='r').map(bs);
const canLack=(v,A)=>['hpn','hpy','npv','nav','nly','nla'].includes(v.g)&&!['hlk','ktn'].includes(v.id)&&v.root.length===3&&heard(A).length===2;
function rootQ(ref,x){
  const {v,A}=x, R=rootStr(v.root), base={ref,word:show(x.w),frames:x.frames,sk:uniq([x.sk,...(ref.k==='g'?[skOf(v)]:[])]),conf:v.g,why:`${x.how}. <b>בדיקה במילים קרובות:</b> ${x.kin}.`};
  if(ref.t==='tap') return {...base,tap:A,q:'לחצו על כל <b>אותיות השורש</b> שאתם רואים במילה',ans:`אותיות השורש במילה: ${A.cs.filter((c,i)=>'rhs'.includes(A.role[i])).map(c=>c[0]).join(', ')}. השורש המלא: ${R}`};
  if(ref.t==='lack'&&canLack(v,A)){ const me=lkey(v)==='npv'?'hpy':lkey(v), [a,b]=heard(A), o=shuf(LK.filter(k=>LETTER[k]!==LETTER[me]&&!(me==='navy'&&k==='nav'))).slice(0,3);
    return {...base,q:`מהשורש שומעים רק <b>${a}׳</b> ועוד <b>${b}׳</b>. מה האות השלישית, ואיפה היא?`,ans:`${LETTER[me]}. השורש: ${R}`,opts:shuf([{t:LETTER[me],ok:1,w:''},...o.map(k=>({t:LETTER[k],g:k,w:SEE[k]+'.'}))])}; }
  if(ref.t==='rtype') return {...base,type:2,root:v.root,x,q:'כתבו את <b>השורש</b>, כולל אות שחסרה במילה',ans:R,hint:x.how+'.'};
  return {...base,q:'מה <b>השורש</b>?',ans:R,opts:shuf([{t:R,ok:1,w:''},...rootOpts(v,A).map(y=>({t:y[0],w:y[1],g:y[2]}))])};
}
function makeQ(ref){
  if(ref.k==='b'){ const q=BQ[ref.i]; if(!q||OUT.has(ref.i)) return null;
    return {ref,sk:[q[0]],q:q[1],opts:shuf([{t:q[2],ok:1,w:''},...q[3].map(x=>({t:x[0],w:x[1]}))]),ans:q[2],why:q[4],frames:parseFrames(q[5])}; }
  if(ref.k==='w'||['giz','root','rtype','lack','tap'].includes(ref.t)){ const x=subject(ref); return x&&rootQ(ref,x); }
  const v=V[ref.v], s=ref.s; if(!v) return null;
  const w=form(v,s), base={ref,word:show(w),frames:verbFrames(v,s)};
  if(ref.t==='bin'){ base.sk=['bin'];
    return {...base,q:`מה <b>הבניין</b>?`,ans:BIN[v.bin].n,opts:shuf([{t:BIN[v.bin].n,ok:1,w:''},...BCONF[v.bin].map(k=>({t:BIN[k].n,w:`ב${BIN[k].n}: ${BIN[k].sign}. למשל ${BIN[k].ex}.`}))]),why:`${BIN[v.bin].sign}. בעבר, הוא: ${form(v,'p.hu')}.`}; }
  if(ref.t==='time'){ base.sk=['conj']; const st=strip(w), p=s.split('.')[1];
    let c=all(v).filter(x=>x!==s&&strip(form(v,x))!==st); const same=shuf(c.filter(x=>x.split('.')[1]===p)), near=shuf(c.filter(x=>x[0]===s[0]&&!same.includes(x)));
    c=uniq([...same.slice(0,1),...near.slice(0,2),...shuf(c)]).slice(0,3);
    return {...base,q:'מה <b>הזמן והגוף</b>?',ans:SLOTS[s],opts:shuf([{t:SLOTS[s],ok:1,w:''},...c.map(x=>({t:SLOTS[x],w:`ב${SLOTS[x]} אומרים ${form(v,x)}.`}))]),why:`הצורה ${w} היא ${SLOTS[s]}.`}; }
  if(ref.t==='type'){ base.sk=['conj'];
    return {...base,word:'',type:1,q:`<b>הטו:</b> שורש <b>${rootStr(v.root)}</b>, בניין <b>${BIN[v.bin].n}</b>, <b>${SLOTS[s].replace(' או היא','')}</b>`,ans:w,hint:`אתמול הוא ${form(v,'p.hu')}. עכשיו העבירו לזמן ולגוף שביקשו.`,why:`${how(v,s)}.`,asIf:asIf(v.root,v.bin,s,LIKE[v.id]),v}; }
  return null;
}
function checkRoot(q,val){
  const L=[...val.replace(/[^א-ת]/g,'')].map(bs), R=q.root.map(bs), y=a=>{a=[...a]; if(a.length===3&&rootStr(R).slice(-1)==='י'&&'הי'.includes(a[2])) a[2]='י'; return a.join('')};
  const want=y(disp(R)), got=y(L), {v,A}=q.x; if(got===want||ALT[want]===got) return [1,L[2]==='ה'&&want.slice(-1)==='י'?`נכון. את האות האחרונה עדיף לכתוב י׳: ${q.ans}.`:''];
  if(L.length<R.length) return [0,L.length===2&&canLack(v,A)?`כתבתם רק שתי אותיות. חסרה עוד אחת: ${q.x.how}.`:`כתבתם ${L.length===1?'אות אחת':L.length+' אותיות'}. בשורש הזה יש ${R.length}.`];
  const hit=rootOpts(v,A).find(o=>o[0].replace(/-/g,'')===got); if(hit) return [0,hit[1],hit[2]];
  const ex=L.find(l=>!R.includes(l)&&A.cs.some((c,i)=>bs(c)===l&&'bp'.includes(A.role[i]))); if(ex) return [0,`האות ${ex}׳ נמצאת במילה, אבל היא תוספת ולא אות שורש.`];
  if([...L].sort().join()===[...R].sort().join()) return [0,'אלה האותיות הנכונות, אבל הסדר שונה. כותבים אותן לפי הסדר במילה.'];
  return [0,`${q.x.how}.`]; }
const norm = w=>strip(w).replace(/[^א-ת]/g,'').replace(/יי/g,'י').replace(/וו/g,'ו');
function checkTyped(q,val){ const a=norm(val), b=norm(q.ans); if(a===b) return [1,''];
  const lo=x=>x.replace(/[יו]/g,''); const weak=q.v.root.some(l=>'יו'.includes(l));
  if(!weak&&lo(a)===lo(b)&&a[0]===b[0]&&a.slice(-1)===b.slice(-1)&&a.length>2) return [1,`נכון. בכתיב המלא כותבים: ${strip(q.ans)}.`];
  if(q.asIf&&a===norm(q.asIf)&&q.v.g!=='shl') return [0,`כתבתם את הצורה כאילו כל אותיות השורש נשארות. אבל כאן ${GIZ[q.v.g].sign}.`];
  const hit=all(q.v).find(x=>norm(form(q.v,x))===a); if(hit) return [0,`הצורה שכתבתם קיימת, אבל היא ${SLOTS[hit]}.`];
  return [0,'השוו אות אחר אות בהדגמה.']; }
let recent=[];
const keyOf = r=>r.k==='b'?r.i:[r.t,r.v,r.s||'w'].join('/');
function gen(t,vs,sk){ const v=vs[rnd(vs.length)], sl=t==='type'?all(v).filter(s=>s!=='inf'||v.inf):v.g!=='shl'&&t!=='time'&&t!=='bin'?telling(v):all(v);
  let s=sl[rnd(sl.length)]; if(t==='bin'&&s==='inf') s=sl[0]; return {k:'g',t,v:v.id,s,sk}; }
const genW=(t,ws,sk)=>({k:'w',t,v:ws[rnd(ws.length)].id,sk});
const RT=['rtype','rtype','lack','root','tap'];
function refFor(sk){
  const bank=Object.keys(BQ).filter(k=>BQ[k][0]===sk&&!OUT.has(k)).map(i=>({k:'b',i})), g=Object.keys(GIZ).find(k=>GIZ[k].sk===sk&&k!=='shl'), c=[];
  const weak=verbs.filter(v=>!['shl','mrb'].includes(v.g)), ws=words.filter(w=>w.sk===sk), wk=words.filter(w=>LK.includes(w.g)||w.g==='npv');
  RT.forEach((t,i)=>{
    if(g){ c.push(gen(t,of(g),sk)); if(i===1) c.push(gen('type',of(g),sk)); }
    if(ws.length) c.push(genW(t,ws,sk),genW(t,ws,sk));
    if(sk==='root'&&t!=='lack') c.push(gen(t,of('shl'),sk));
    if(sk==='giz') c.push(gen(t,weak,sk),genW(t,wk,sk));
    if(sk==='conj') c.push(gen('time',verbs),gen('type',i%2?of('shl'):weak));
    if(sk==='bin') c.push(gen('bin',verbs.filter(v=>v.g!=='mrb')));
  });
  const pool=shuf([...bank,...c]).filter(r=>!recent.includes(keyOf(r)));
  const fromBank=pool.find(r=>r.k==='b'), fromGen=pool.find(r=>r.k!=='b');
  const r=(fromGen&&(!fromBank||Math.random()<(SKILLS[sk][1]==='f'?.72:.55))?fromGen:fromBank)||shuf([...bank,...c])[0];
  recent.push(keyOf(r)); if(recent.length>40) recent.shift(); return r;
}
function smartSkill(pool){ const w=pool.map(k=>{const x=m(k);return (x.n?Math.pow(1-x.m,2)+.04:.4)*({o:.35,m:.55}[SKILLS[k][1]]||1)}); let r=Math.random()*w.reduce((a,b)=>a+b,0); for(let i=0;i<pool.length;i++){r-=w[i];if(r<=0)return pool[i]} return pool[0]; }

// ---------- חידון ----------
function note(q,o,ok){ q.sk.forEach(k=>grade(k,ok)); const key=keyOf(q.ref), at=S.miss.findIndex(x=>keyOf(x.r)===key);
  if(!ok){ if(at<0) S.miss.push({r:q.ref,c:0}); else S.miss[at].c=0; if(S.miss.length>80) S.miss.shift(); if(o&&o.g&&q.conf&&LETTER[o.g]&&LETTER[q.conf]&&LETTER[o.g]!==LETTER[q.conf]){const c=q.conf+'>'+o.g;S.conf[c]=(S.conf[c]||0)+1} }
  else if(at>=0){ if(++S.miss[at].c>=2) S.miss.splice(at,1); if(q.conf) for(const c in S.conf) if(c.startsWith(q.conf+'>')) S.conf[c]=Math.max(0,S.conf[c]-.5); }
  save(); }
function quiz({title,refs,next,total,silent,back='#practice',onEnd}){
  busy=true; if(location.hash!=='#quiz') location.hash='quiz'; mark('practice'); let i=0, right=0; const queue=refs?[...refs]:[], log=[];
  const len=()=>refs?queue.length:total;
  const step=()=>{ stopStages(); scrollTo(0,0);
    if(i>=len()) return end();
    let q=makeQ(refs?queue[i]:(queue[i]=queue[i]||next(i))); if(!q){i++;return step()}
    app.innerHTML=`<div class="wrap quiz"><div class="row" style="justify-content:space-between;margin-bottom:10px"><b>${title}</b><span class="no">${i+1} מתוך ${len()}</span></div><div class="bar"><i style="width:${100*i/len()}%"></i></div>
    ${q.word?`<p class="word">${q.word}</p>`:''}<p class="q">${q.q}</p><div id="ans"></div><div id="fb" class="fb" aria-live="polite"></div></div>`;
    const box=$('#ans'), fb=$('#fb');
    if(q.type){ box.innerHTML=`<form><input class="type" id="typed" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="${q.type===2?'השורש':'הצורה'}" placeholder="${q.type===2?'למשל: כתב':'הקלידו כאן'}"><div class="row"><button class="pri">בדיקה</button>${silent?'':'<button type="button" id="hint">רמז</button>'}<button type="button" id="dunno">לא יודע/ת</button></div></form><p class="no" id="ht"></p>`;
      const inp=$('#typed'); if(matchMedia('(min-width:760px)').matches) inp.focus();
      box.firstChild.onsubmit=e=>{e.preventDefault(); if(!inp.value.trim()||inp.disabled) return; const [ok,w,g]=(q.type===2?checkRoot:checkTyped)(q,inp.value); done(ok,{t:inp.value,w,g});};
      if($('#hint')) $('#hint').onclick=()=>{$('#ht').innerHTML='רמז: '+q.hint}; $('#dunno').onclick=()=>{if(!inp.disabled)done(0,{t:'',w:''})};
    } else if(q.tap){ const A=q.tap, on=new Set();
      box.innerHTML=`<div class="tap">${A.cs.map((c,j)=>`<button type="button" data-j="${j}" aria-pressed="false">${show(c)}</button>`).join('')}</div><button type="button" class="pri" id="tk" disabled>בדיקה</button>`;
      box.firstChild.onclick=e=>{const b=e.target.closest('button'); if(!b||b.disabled) return; const j=+b.dataset.j; on.has(j)?on.delete(j):on.add(j); b.setAttribute('aria-pressed',on.has(j)); $('#tk').disabled=!on.size};
      $('#tk').onclick=()=>{ const bad=[...on].find(j=>'bp'.includes(A.role[j])), lost=A.role.findIndex((x,j)=>x==='r'&&!on.has(j)), ok=bad===undefined&&lost<0;
        const w=ok?'':[bad!==undefined?`${A.cs[bad][0]}׳ היא ${A.role[bad]==='p'?'סימן של גוף, זמן או רבים':'תוספת של הבניין או התבנית'}, ולא אות שורש.`:'',lost>=0?`${A.cs[lost][0]}׳ היא אות שורש, ולא סימנתם אותה.`:''].join(' ').trim();
        box.querySelectorAll('.tap button').forEach((b,j)=>b.classList.add('L-'+A.role[j])); done(ok?1:0,{t:[...on].sort((a,b)=>a-b).map(j=>A.cs[j][0]).join(', '),w}); };
    } else { box.className='opts'; box.innerHTML=q.opts.map((o,j)=>`<button type="button" data-j="${j}">${o.t}</button>`).join(''); box.onclick=e=>{const b=e.target.closest('button'); if(b&&!b.disabled) done(q.opts[b.dataset.j].ok?1:0,q.opts[b.dataset.j],b)}; }
    const done=(ok,o,b)=>{ note(q,o,ok); right+=ok?1:0; log.push({q,o,ok});
      if(silent){ i++; return step(); }
      if(!ok&&!onEnd){ const at=Math.min(queue.length,i+3); if(refs) queue.splice(at,0,q.ref); }
      box.querySelectorAll('button,input').forEach(x=>x.disabled=true);
      if(q.type) $('#typed').blur(); else if(q.opts) q.opts.forEach((x,j)=>{const el=box.children[j]; if(x.ok){el.classList.add('y');el.insertAdjacentHTML('beforeend','<small>נכון</small>')} else if(x===o){el.classList.add('n');el.insertAdjacentHTML('beforeend','<small>בחרתם</small>')}});
      fb.className='fb '+(ok?'y':'n');
      fb.innerHTML=`<h2>${ok?['נכון','מצוין','בדיוק'][rnd(3)]:'לא נכון, וככה מתקנים'}</h2>${o.w?`<p>${!ok&&o.t?`<b>${esc(strip(o.t)===o.t||q.type?o.t:o.t)}</b>: `:''}${o.w}</p>`:''}${ok?'':`<p><b>התשובה: ${q.ans}.</b></p>`}<p>${ok?'<b>למה זה נכון:</b> ':''}${q.why}</p><div id="st"></div><div class="row"><button class="pri" id="nx">${i+1<len()?'לשאלה הבאה':'לסיכום'}</button><a class="btn" href="#lesson-${q.sk[0]}">לשיעור: ${SKILLS[q.sk[0]][0]}</a></div>`;
      mountStage($('#st'),q.frames,{now:1}); $('#nx').onclick=()=>{i++;step()}; fb.scrollIntoView({behavior:calm.matches?'auto':'smooth',block:'start'}); };
  };
  const end=()=>{ busy=false; if(onEnd&&onEnd(log,right)) return; const n=log.length;
    const bad=uniq(log.filter(x=>!x.ok).flatMap(x=>x.q.sk[0]));
    app.innerHTML=`<div class="wrap quiz"><h1>סיכום התרגול</h1><p class="score">${right}/${n}</p><p>${bad.length?'כדאי לחזור על אלה:':'בלי טעויות. אפשר לעבור לנושא הבא.'}</p>${fixes(bad.slice(0,4))}<div class="row"><button class="pri" id="again">עוד תרגול</button><a class="btn" href="${back}">חזרה</a></div></div>`;
    $('#again').onclick=()=>smart(); bindDrills(); };
  step();
}
const fixes = ks=>ks.map(k=>`<div class="fix"><h3>${SKILLS[k][0]}</h3><p>${TIPS[k]||''}</p><div class="row"><a class="btn" href="#lesson-${k}">ללמוד את זה</a><button data-drill="${k}">לתרגל את זה</button></div></div>`).join('');
const TIPS={}; LESSONS.forEach(l=>{const t=l.b.find(x=>x[0]==='tip'); if(t) TIPS[l.id]=t[1]});
const drill = (k,n=8)=>quiz({title:SKILLS[k][0],next:()=>refFor(k),total:n,back:'#lesson-'+k});
const smart = (pool)=>quiz({title:'תרגול חכם',next:i=>{ const d=S.miss.filter(x=>!recent.includes(keyOf(x.r))); if(i%4===3&&d.length){const r=d[rnd(d.length)].r;recent.push(keyOf(r));return r} return refFor(smartSkill(pool||[...morph,'num','oti'])); },total:12});
function invest(){ const refs=[], add=(k,v,s)=>{ const id=s?{k,v,s}:{k,v}, x=subject(id); refs.push({...id,t:'tap'}); if(canLack(x.v,x.A)) refs.push({...id,t:'lack'}); refs.push({...id,t:'rtype'}); };
  const pick=words.filter(w=>canLack(w,w)), w=pick[rnd(pick.length)], vs=verbs.filter(v=>!['shl','mrb'].includes(v.g)); let v,s; do{ v=vs[rnd(vs.length)]; const sl=telling(v); s=sl[rnd(sl.length)]; }while(!canLack(v,analyze(v,s)));
  add('g',v.id,s); add('w',w.id); quiz({title:'שורש צעד־צעד',refs}); }
function report(title,save_){ return (log,right)=>{ if(save_==='diag') S.diag=Date.now(); else S.exams.push({t:Date.now(),r:right,n:log.length}); save();
  const by={}; log.forEach(x=>{const k=x.q.sk[0];(by[k]=by[k]||[]).push(x.ok)}); const bad=Object.keys(by).filter(k=>by[k].some(o=>!o)).sort((a,b)=>m(a).m-m(b).m);
  app.innerHTML=`<div class="hero"><div class="wrap"><div><h1>${title}</h1><p>${bad.length?`נמצאו ${bad.length} נושאים לחיזוק. הם מסודרים מהחלש לחזק יותר, ולכל אחד יש שיעור ותרגול.`:'לא נמצאו נקודות חולשה. עברו לסימולציה.'}</p></div><p class="score" style="color:#ffd527">${right}/${log.length}</p></div></div><div class="wrap"><h2>מה לתקן קודם</h2>${fixes(bad.slice(0,4))||'<p>הכול נכון.</p>'}${bad.length>4?`<h2 style="margin-top:34px">ואחר כך</h2>${skillList(bad.slice(4))}`:''}<h2 style="margin-top:34px">כל השאלות וההסברים</h2>${log.map((x,i)=>`<details data-i="${i}"><summary>${x.ok?'נכון':'טעות'}: ${x.q.word?x.q.word+' · ':''}${x.q.q}</summary><p>${x.ok?'':`${x.o.t?'עניתם: <b>'+esc(x.o.t)+'</b>. ':''}${x.o.w||''}<br>`}<b>התשובה: ${x.q.ans}.</b> ${x.q.why}</p><div></div></details>`).join('')}<div class="row" style="margin-top:24px"><a class="btn pri" href="#home">למפת השליטה</a></div></div>`;
  app.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',()=>{const el=d.lastElementChild; if(d.open&&!el.className) mountStage(el,log[d.dataset.i].q.frames,{now:1})}));
  bindDrills(); scrollTo(0,0); return true; }; }
const diag = ()=>quiz({title:'אבחון',refs:shuf([...morph,'num','oti'].map(refFor)),silent:1,onEnd:report('זה מה שהאבחון מצא','diag')});
const examRefs = ()=>{ const a=[]; shuf(find.filter(k=>k!=='giz')).forEach(k=>{ const ws=words.filter(w=>w.sk===k), g=Object.keys(GIZ).find(x=>GIZ[x].sk===k&&x!=='shl'); a.push(g&&Math.random()<.5||!ws.length?gen('rtype',of(g||'shl'),k):genW('rtype',ws,k)); });
  ['bin','bin','bin','conj','mean','mean','ben','ben','msh','msh','tez','tez','hid','ntg','dyk'].forEach(k=>a.push(refFor(k))); return a; };
const exam = ()=>quiz({title:'סימולציה: צורות',refs:examRefs(),silent:1,onEnd:report('תוצאות הסימולציה')});
function bindDrills(){ app.querySelectorAll('[data-drill]').forEach(b=>b.onclick=()=>drill(b.dataset.drill)); }

// ---------- עמודים ----------
const EXAM=new Date(2027,0,4), DAYS=[
 [29,11,'יסודות השורש',['root','conj','bin','giz']],[30,11,'האות החסרה',['hpn','hpy','npv','nav']],[31,11,'סוף השורש ומקרים מיוחדים',['nly','nla','mrb','hag','shm']],
 [1,0,'משמעות, בינוני ומשקלים',['mean','ben','msh']],[2,0,'תצורה וחידושים',['tez','hid','ntg','dyk']],[3,0,'מספר, שימוש וסימולציה',['num','oti','ans','hav']]];
const WD=['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'], ttl=k=>LESSONS.find(l=>l.id===k).t;
function skillList(ks){ return `<ul class="skills">${ks.map(k=>{const [c,t]=lvl(k),x=m(k);return `<li><a href="#lesson-${k}" class="${c}"><b>${SKILLS[k][0]}</b><span>${t}</span><i style="--v:${x.n?Math.max(6,Math.round(x.m*100)):0}%"></i></a></li>`}).join('')}</ul>`; }
function home(){
  const now=new Date(), days=Math.round((EXAM-new Date(now.getFullYear(),now.getMonth(),now.getDate()))/864e5), weak=[...morph,...other].filter(k=>m(k).n&&m(k).m<.55).sort((a,b)=>m(a).m-m(b).m);
  const conf=Object.entries(S.conf).filter(x=>x[1]>=2&&x[0].split('>').every(k=>LETTER[k])&&new Set(x[0].split('>').map(k=>LETTER[k])).size===2).sort((a,b)=>b[1]-a[1])[0];
  app.innerHTML=`<div class="hero"><div class="wrap"><div><h1>לשון עד יום שני</h1><p>${days>1?`נשארו ${days} ימים לבגרות. `:days===1?'הבגרות מחר. ':days===0?'הבגרות היום. בהצלחה! ':''}${S.diag?'ממשיכים מהמקום החלש ביותר.':'מתחילים באבחון קצר, והאתר יראה לכם איך למצוא כל שורש ומה לתקן.'}</p><div class="row">${S.diag?`<button class="pri" id="go">תרגול של מה שחלש</button><a class="btn" href="#learn">לשיעורים</a>`:`<button class="pri" id="dg">לאבחון: ${morph.length+2} שאלות</button><a class="btn" href="#lesson-root">לשיעור הראשון</a>`}</div></div><div id="demo"></div></div></div>
  <div class="wrap">${weak.length||conf?`<h2>לתקן עכשיו</h2>${conf?(([a,b])=>`<div class="fix"><h3>כשחסרה ${LETTER[a]}, אתם משלימים ${LETTER[b]}</h3><p>${SEE[a]}.<br>${SEE[b]}.</p><button data-drill="${GIZ[a].sk}">לתרגל את ההבדל</button></div>`)(conf[0].split('>')):''}${fixes(weak.slice(0,2))}`:''}
  <h2>מציאת שורש</h2>${skillList(find)}<h2 style="margin-top:38px">שאר פרק הצורות</h2>${skillList(rest)}<h2 style="margin-top:38px">שאר הבחינה</h2>${skillList(other)}</div>
  <div class="band2"><div class="wrap"><h2>תוכנית עד הבחינה</h2><ul class="plan">${DAYS.map(([d,mo,t,ls])=>{const dt=new Date(mo===11?2026:2027,mo,d),on=dt.toDateString()===now.toDateString();return `<li class="${on?'now':''}"><b>${on?'היום':'יום '+WD[dt.getDay()]}<br>${d}.${mo+1}</b><div><b>${t}</b><br>${ls.map(k=>`<a href="#lesson-${k}">${ttl(k)}</a>${S.done[k]?' ✓':''}`).join(' · ')}</div></li>`}).join('')}</ul></div></div>
  <div class="wrap read"><h2>איך בנויה הבחינה</h2><p>לפי בחינת חורף תשפ״ה של שאלון 11281: 50 נקודות על הבנה והבעה ו־50 על לשון. בלשון יש פרק חובה (שם המספר ואותיות השימוש, 10 נקודות), ואז פרק אחד לבחירה: תחביר <b>או</b> מערכת הצורות (40 נקודות).</p><p>האתר מסודר לפי <b>המיקוד הרשמי של תשפ״ז</b>. כתוב בו שלא תידרשו לציין שמות של גזרות. צריך למצוא <b>שורש, בניין ומשקל</b>, ולכן כאן הגזרה היא רק הדרך לשורש.</p><p><b>לא במיקוד:</b> פעלים כמו הִצִּיג, יֹאכַל והֵקֵל, איך נוצר שורש מרובע, שברים, מילות יחס, משפט סתמי וייחוד. אם המורה אמר/ה אחרת, לכו לפי המורה.</p><p class="no">ההתקדמות נשמרת לבד.</p></div>`;
  mountStage($('#demo'),verbFrames(V.nkr,'p.hu'),{now:1,loop:1});
  if($('#go')) $('#go').onclick=()=>smart(); if($('#dg')) $('#dg').onclick=diag; bindDrills();
}
function learn(){ const gs=uniq(LESSONS.map(l=>l.g));
  app.innerHTML=`<div class="wrap"><h1>שיעורים</h1><p>לכל שיעור יש הסבר, הדגמה שזזה ותרגול.</p>${gs.map(g=>`<h2>${g}</h2><ul class="lessons">${LESSONS.filter(l=>l.g===g).map(l=>`<li><a href="#lesson-${l.id}"><b>${l.t}</b><small>${l.q}</small>${S.done[l.id]?'<em>נלמד</em>':''}</a></li>`).join('')}</ul>`).join('')}</div>`; }
const colored=(v,s)=>{const A=analyze(v,s);return A.cs.map((c,i)=>`<span class="L-${A.role[i]}">${S.niq?c:c[0]}</span>`).join('')};
const slotsOf=t=>Object.keys(SLOTS).filter(s=>s.split('.')[0]===t);
function block(x,i){ const [k,a,b]=x;
  if(k==='p')return `<p>${a}</p>`; if(k==='h')return `<h3>${a}</h3>`; if(k==='tip')return `<div class="tip">${a}</div>`; if(k==='warn')return `<div class="warn">${a}</div>`;
  if(k==='ol')return `<ol>${a.map(y=>`<li>${y}</li>`).join('')}</ol>`; if(k==='ul')return `<ul class="t">${a.map(y=>`<li>${y}</li>`).join('')}</ul>`;
  if(k==='tab')return `<div class="scroll"><table><thead><tr>${a.map(y=>`<th>${y}</th>`).join('')}</tr></thead><tbody>${b.map(r=>`<tr>${r.map(y=>`<td>${y}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  if(k==='bins')return Object.values(BIN).map(y=>`<h3>${y.n}</h3><p>${y.sign}.<br>${y.ex}</p>`).join('');
  if(k==='conj'){const v=V[a];return `<h3>${TENSE[b]}: ${rootStr(v.root)}, ${BIN[v.bin].n}</h3><p class="no">שורש <span class="L-r">מודגש</span>, <span class="L-p">גוף וזמן</span>, <span class="L-b">בניין</span>. קו מתחת: אות שלא נשמעת או התחלפה.</p><table class="conj"><tbody>${slotsOf(b).filter(s=>form(v,s)).map(s=>`<tr><td>${PRON[s.split('.')[1]]}</td><td>${colored(v,s)}</td></tr>`).join('')}</tbody></table>`;}
  return `<div data-st="${i}"></div>`; }
function lesson(id){ const n=LESSONS.findIndex(l=>l.id===id), l=LESSONS[n]; if(!l) return learn(); const nx=LESSONS[n+1];
  app.innerHTML=`<div class="wrap read"><p><a href="#learn">כל השיעורים</a></p><h1>${l.t}</h1><p class="q">${l.q}</p>${l.b.map(block).join('')}<div class="row" style="margin-top:30px">${SKILLS[id]?`<button class="pri" id="dr">לתרגול הנושא</button>`:`<button class="pri" id="ex">לסימולציה</button>`}${nx?`<a class="btn" href="#lesson-${nx.id}">הבא: ${nx.t}</a>`:''}</div></div>`;
  app.querySelectorAll('[data-st]').forEach(el=>{const x=l.b[el.dataset.st]; mountStage(el,x[0]==='v'?verbFrames(V[x[1]],x[2]):parseFrames(x[1]))});
  if($('#dr')) $('#dr').onclick=()=>drill(id); if($('#ex')) $('#ex').onclick=exam;
  if(!S.done[id]){ const mark=new IntersectionObserver(e=>{if(e[0].isIntersecting){mark.disconnect();S.done[id]=1;save()}}); mark.observe($('#dr')||$('#ex')); } }
function practice(){ const n=S.miss.length;
  app.innerHTML=`<div class="wrap"><h1>תרגול</h1><div class="modes"><button class="pri" id="m1"><b>תרגול חכם</b><span>12 שאלות, בעיקר על מה שחלש אצלכם</span></button><button id="m2"><b>שורש צעד־צעד</b><span>מסמנים, משלימים את האות החסרה וכותבים שורש</span></button><button id="m3"${n?'':' disabled'}><b>הטעויות שלי</b><span>${n?`${n} שאלות. תשובה נכונה פעמיים מוחקת אותן`:'אין כרגע טעויות לתיקון'}</span></button><button id="m4"><b>סימולציה: צורות</b><span>${find.length+14} שאלות, והסברים בסוף</span></button><button id="m5"><b>אבחון</b><span>${morph.length+2} שאלות שמוצאות מה חלש</span></button></div>
  ${[["מציאת שורש",find],["שאר פרק הצורות",rest],["שאר הבחינה",other]].map(([h,ks])=>`<h2>${h}</h2><div class="chips" style="margin-bottom:26px">${ks.map(k=>`<button data-drill="${k}">${SKILLS[k][0]}</button>`).join('')}</div>`).join('')}
  <h2 style="margin-top:34px">ניקוד</h2><p>בבחינה רוב המילים בלי ניקוד. כשמרגישים בטוחים, כדאי לכבות אותו.</p><div class="chips" id="nq"><button class="${S.niq?'on':''}" aria-pressed="${S.niq}">עם ניקוד</button><button class="${S.niq?'':'on'}" aria-pressed="${!S.niq}">בלי ניקוד</button></div></div>`;
  $('#m1').onclick=()=>smart(); $('#m2').onclick=invest; $('#m3').onclick=()=>quiz({title:'הטעויות שלי',refs:shuf(S.miss.map(x=>x.r)).slice(0,15)}); $('#m4').onclick=exam; $('#m5').onclick=diag; bindDrills();
  $('#nq').onclick=e=>{const b=e.target.closest('button'); if(b){S.niq=b===$('#nq').firstChild;save();practice()}}; }
let L={g:'',v:'nkr',t:'p',s:'p.hu'};
function lab(){ let list=every.filter(v=>!L.g||v.g===L.g); if(!list.some(v=>v.id===L.v)) L.v=list[0].id; const v=V[L.v];
  let tn=Object.keys(TENSE).filter(t=>t==='x'?v.inf||v.n:slotsOf(t).some(s=>form(v,s))); if(!tn.includes(L.t)) L.t='p';
  const sl=(L.t==='x'?['inf','n']:slotsOf(L.t)).filter(s=>form(v,s)); if(!sl.includes(L.s)) L.s=sl[0];
  app.innerHTML=`<div class="wrap"><h1>מעבדת ההטיות</h1><p>בחרו פועל ולחצו על צורה כדי לראות אותה מתפרקת.</p><div class="lab"><div id="ls"></div><div><div class="two"><label>מה קורה בשורש<select id="lg"><option value="">כל הפעלים</option>${Object.keys(GIZ).map(k=>`<option value="${k}"${L.g===k?' selected':''}>${k==='shl'?'שלוש אותיות, לא חסר כלום':SKILLS[GIZ[k].sk][0]}</option>`).join('')}</select></label><label>פועל<select id="lv">${list.map(x=>`<option value="${x.id}"${x.id===L.v?' selected':''}>${strip(form(x,'p.hu'))} (${BIN[x.bin].n})</option>`).join('')}</select></label></div>
  <div class="chips" style="margin:14px 0">${tn.map(t=>`<button data-t="${t}" class="${t===L.t?'on':''}">${TENSE[t]}</button>`).join('')}</div>
  <table class="conj"><tbody>${sl.map(s=>`<tr class="${s===L.s?'sel':''}"><td>${L.t==='x'?SLOTS[s]:PRON[s.split('.')[1]]}</td><td><button data-s="${s}">${colored(v,s)}</button></td></tr>`).join('')}</tbody></table>
  <p style="margin-top:16px"><b>השורש: ${rootStr(v.root)}. הבניין: ${BIN[v.bin].n}.</b> ${GIZ[v.g].sign}.</p><button class="pri" id="lq">לבחון אותי על הפועל הזה</button></div></div></div>`;
  mountStage($('#ls'),verbFrames(v,L.s),{now:1});
  const re=()=>{const y=scrollY;stopStages();lab();scrollTo(0,y)};
  $('#lg').onchange=e=>{L.g=e.target.value;re()}; $('#lv').onchange=e=>{L.v=e.target.value;re()};
  app.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{L.t=b.dataset.t;re()});
  app.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{L.s=b.dataset.s;stopStages();app.querySelectorAll('.conj tr').forEach(r=>r.className='');b.closest('tr').className='sel';mountStage($('#ls'),verbFrames(v,L.s),{now:1});if(innerWidth<760)$('#ls').scrollIntoView({behavior:calm.matches?'auto':'smooth',block:'start'})});
  $('#lq').onclick=()=>quiz({title:'הטיה: '+strip(form(v,'p.hu')),back:'#lab',refs:shuf(all(v).filter(s=>s!=='inf')).slice(0,8).map(s=>({k:'g',t:'type',v:v.id,s}))}); }
function terms(){ app.innerHTML=`<div class="wrap read"><h1>מושגים</h1><label>חיפוש מושג<input id="ts" type="search" autocomplete="off"></label><dl id="tl"></dl></div>`;
  const draw=()=>{const f=$('#ts').value.trim(), r=TERMS.filter(t=>!f||(t[0]+t[1]).includes(f)).sort((a,b)=>a[0].localeCompare(b[0],'he')); $('#tl').innerHTML=r.map(t=>`<dt>${t[0]}</dt><dd>${t[1]}. <br>${t[2]}<br><a href="#lesson-${t[3]}">לשיעור: ${ttl(t[3])}</a></dd>`).join('')||'<p>לא נמצא מושג כזה. נסו מילה אחרת.</p>'}; $('#ts').oninput=draw; draw(); }
function mark(on){ document.querySelectorAll('#nav a').forEach(a=>{const y=a.hash==='#'+on;a.classList.toggle('on',y);y?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')}); }
function route(){ if(location.hash==='#quiz'&&busy) return; stopStages(); busy=false; S.miss=S.miss.filter(x=>makeQ(x.r)); const h=location.hash.slice(1)||'home';
  ({home,learn,practice,lab,terms}[h]||(h.startsWith('lesson-')?()=>lesson(h.slice(7)):home))();
  mark(h.startsWith('lesson-')?'learn':h==='quiz'?'home':h); scrollTo(0,0); }
addEventListener('hashchange',route);
document.querySelectorAll('header a').forEach(a=>a.addEventListener('click',()=>{if(a.hash===location.hash)route()}));
route(); sync();
}
