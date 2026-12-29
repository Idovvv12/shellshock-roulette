{
const $ = (s,e=document)=>e.querySelector(s), app=$('#app'), KEY='lashon-v1';
const rnd = n=>Math.floor(Math.random()*n), shuf = a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const uniq = a=>[...new Set(a)], NBR=/(?<![א-ת])[א-ת](?:-[א-ת]){2,3}(?![א-ת])/;
// ---------- שמירת התקדמות ----------
let S={t:0,sk:{},conf:{},miss:[],done:{},niq:true,diag:0,exams:[],papers:{}}, remote=null, saveTm=0;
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
const skOf = v=>GIZ[v.g].sk;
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
const FW={כ:'ך',מ:'ם',נ:'ן',פ:'ף',צ:'ץ'};
const rootF=(root,g,x)=>({k:'root',l:'השורש',root:[...root],g,x,ans:rootStr([...root])}), binF=b=>({k:'bin',l:'הבניין',b,ans:BIN[b].n});
const srcOf=s=>{ if(!s) return ''; const [m,n]=s.split('.'); return MOED[m]?`${MOED[m].n}, שאלה ${n.replace(/([א-ת])\d$/,'$1')}`:''; };
const sentOf=w=>w.sent?w.sent.replace(/\*(.+?)\*/,'<b>$1</b>'):'';
const HB='שבעת הבניינים: קל, נפעל, פיעל, פועל, הפעיל, הופעל, התפעל';
function rootQ(ref,x){
  const {v,A}=x, R=rootStr(v.root), base={ref,word:show(x.w),frames:x.frames,sk:uniq([x.sk,...(ref.k==='g'?[skOf(v)]:[])]),conf:v.g,src:srcOf(v.src),sent:sentOf(v),
    why:`${x.how}. <b>בדיקה במילים קרובות:</b> ${x.kin}.${v.bin?` <b>הבניין:</b> ${BIN[v.bin].sign}.`:''}`};
  if(ref.t==='tap') return {...base,tap:A,q:'לחצו על כל <b>אותיות השורש</b> שאתם רואים במילה',ans:`אותיות השורש במילה: ${A.cs.filter((c,i)=>'rhs'.includes(A.role[i])).map(c=>c[0]).join(', ')}. השורש המלא: ${R}`};
  if(ref.t==='lack'&&canLack(v,A)){ const me=lkey(v)==='npv'?'hpy':lkey(v), [a,b]=heard(A), at={hpn:0,hpy:0,nav:1,navy:1,nly:2,nla:2}[me], d=disp(v.root)[at];
    return {...base,q:`מהשורש רואים רק <b>${a}׳</b> ועוד <b>${b}׳</b>. מה חסר?`,ans:`${LETTER[me]}. השורש: ${R}`,hint:x.how.split('. ')[0]+'.',rows:[{f:[{k:'let',l:'כתבו את האות החסרה',a:d,me,ans:d+'׳'},{k:'pick',l:'איפה היא חסרה?',w:['בהתחלה','באמצע','בסוף'],ok:[at],ans:['בהתחלה','באמצע','בסוף'][at]}]}]}; }
  const bin=v.bin&&ref.t!=='rtype';
  return {...base,q:bin?'כתבו את <b>השורש</b> ואת <b>הבניין</b>':'כתבו את <b>השורש</b>, כולל אות שחסרה במילה',ans:bin?`${R}, ${BIN[v.bin].n}`:R,hint:x.how+'.'+(bin?' '+HB+'.':''),rows:[{two:1,f:[rootF(v.root,v.g,x),...(bin?[binF(v.bin)]:[])]}]};
}
// שאלות תחביר, קשרים ומספר מתוך bank.js: כותבים את התשובה במקום לבחור אותה
const X=(a,re)=>({k:'re',l:'התשובה שלכם',a,re,ans:a}), Y=(...a)=>({k:'txt',l:'התשובה שלכם',a,ans:a[0]});
const TY={ths_1:X('תיאור סיבה',/סיבה/),ths_2:X('מושא',/מושא/),ths_3:Y('רופא'),ths_4:X('תמורה',/תמורה/),ths_5:X('תיאור מקום',/מקום/),ths_6:X('הסגר (חלק כללי)',/הסגר|כללי/),
  thm_1:X('איחוי (מחובר)',/איחוי|מחובר/),thm_2:X('פסוקית מושא',/מושא/),thm_3:X('פסוקית נושא',/נושא/),thm_4:X('פסוקית לוואי',/לוואי/),thm_7:Y('דן אמר שהוא עייף','דן אמר כי הוא עייף','שהוא עייף'),
  ksh_1:X('ויתור',/ויתור/),ksh_2:Y('כדי','על מנת','במטרה','בשביל'),ksh_4:X('תנאי שלא התקיים',/(לא|אינו|בלתי|לא ה)\s?(ה?תקיים|מתקיים|קיים|אמיתי|מציאותי)|בטל|היפותטי/),ksh_5:X('ניגוד',/ניגוד/),
  num_1:Y('שלוש'),num_2:Y('חמשת'),num_3:Y('עשרים ושלוש'),num_4:Y('קו ארבע','ארבע'),num_5:Y('חמש עשרה'),num_6:Y('בארבעה בינואר','בארבעה','ארבעה בינואר'),num_8:Y('השתים עשרה','שתים עשרה'),num_9:Y('שלושת אלפים'),num_10:Y('שתי')};
const KG=[['sm','bz','hl','rt'],['noun','verb','adj'],['sh','mu'],['past','pres','fut','imp'],['abs','pl','own','adj','small','pro','lang','place','coll','fem','act','tool','sick','ord']];
const fieldOf=f=>f.k==='root'?{...rootF(f.a,gizOf(f.a)),l:f.l}:f.k==='bin'?{...binF(f.a),l:f.l}:f.k==='kw'?{...f,ans:KW[f.a][0]}:f.k==='pick'?{...f,ans:f.ok.map(i=>f.w[i]).join(', ')}:{...f,ans:f.a[0]};
const ansOf=fs=>fs.map(f=>(fs.length>1?f.l.replace(/<[^>]+>/g,'')+': ':'')+f.ans).join('; ');
function makeQ(ref){
  if(ref.k==='b'){ const q=BQ[ref.i]; if(!q||OUT.has(ref.i)||!['o'].includes(SKILLS[q[0]][1])) return null;
    const base={ref,sk:[q[0]],q:q[1],ans:q[2],why:q[4],frames:parseFrames(q[5])};
    if(TY[ref.i]) return {...base,q:base.q.replace(/^(השלימו|בחרו):/,'כתבו את המילה החסרה:'),ans:TY[ref.i].ans,rows:[{f:[{...TY[ref.i],bad:q[3]}]}]};
    if(q[0]==='oti'){ const w=shuf([q[2],...q[3].map(x=>x[0])]); return {...base,rows:[{f:[{k:'pick',l:'הקיפו את התשובה, כמו בבחינה',w,ok:[w.indexOf(q[2])],ans:q[2],bad:q[3]}]}]}; }
    return q[0]==='hav'?{...base,opts:shuf([{t:q[2],ok:1,w:''},...q[3].map(x=>({t:x[0],w:x[1]}))])}:null; }
  if(ref.k==='e'){ const e=EQ[ref.i]; if(!e) return null; const f=e.f.map(fieldOf), hs=[];
    f.forEach(x=>{ if(x.k==='bin') hs.push(HB); if(x.k==='kw'){ const g=KG.find(g=>g.includes(x.a)&&f.filter(y=>y.k==='kw').some(y=>g.includes(y.a))); hs.push((e.sk==='ntg'||x.l.includes('מצי')||x.l.includes('משמעות')?KG[4]:g).map(k=>KW[k][0]).join(', ')); } });
    return {ref,sk:[e.sk],q:e.q,src:srcOf(e.src),rows:[{f}],ans:ansOf(f),why:e.why,hint:uniq(hs).map(h=>'אפשרויות: '+h).join('. '),frames:typeof e.fr==='string'?wordFrames(W[e.fr]):parseFrames(e.fr)}; }
  if(ref.k==='t'){ const ws=words.filter(w=>w.src===ref.i); if(!ws.length) return null;
    const subs=ws.map(w=>makeQ({k:'w',t:'tbl',v:w.id}));
    return {ref,sk:['root'],table:subs,src:srcOf(ref.i),q:'כתבו את <b>השורש</b> של כל מילה מודגשת. כשיש שדה לבניין, כתבו גם אותו.',hint:HB+'.',rows:subs.map(s=>({two:1,h:s.sent,f:s.rows[0].f}))}; }
  if(ref.k==='w'||['giz','root','rtype','lack','tap','tbl','bin'].includes(ref.t)){ const x=subject(ref); return x&&rootQ(ref,x); }
  const v=V[ref.v], s=ref.s; if(!v||ref.t!=='type'||!form(v,s)) return null; const w=form(v,s), o={ans:w,v,asIf:asIf(v.root,v.bin,s,LIKE[v.id])};
  return {ref,sk:['conj'],frames:verbFrames(v,s),q:`<b>הטו:</b> שורש <b>${rootStr(v.root)}</b>, בניין <b>${BIN[v.bin].n}</b>, <b>${SLOTS[s].replace(' או היא','')}</b>`,ans:w,hint:`אתמול הוא ${form(v,'p.hu')}. עכשיו העבירו לזמן ולגוף שביקשו.`,why:`${how(v,s)}.`,rows:[{f:[{k:'conj',l:'הצורה',...o}]}]};
}
function checkRoot(q,val){ // q: שדה שורש
  const L=[...val.replace(/[^א-ת]/g,'')].map(bs), R=q.root.map(bs), R1=disp(R), want=R1.join(''), x=q.x, G=q.g;
  let note=''; const g=[...L]; if(!L.length) return [0,''];
  if(g.length===R1.length&&g.join('')!==want){
    if(g.length===3&&R1[2]==='י'&&g[2]==='ה'){ g[2]='י'; note=`את האות האחרונה עדיף לכתוב י׳: ${q.ans}`; }
    if('hpy npv'.includes(G)&&!['ישר','ישמ'].includes(want)&&g[0]==='ו'){ g[0]='י'; note=`יש פתרונות שמקבלים כאן גם ו׳. מקובל לכתוב ${q.ans}`; }
    if(G==='nav'&&!['ציד','דיק'].includes(want)&&'וי'.includes(g[1])&&g[1]!==R1[1]){ g[1]=R1[1]; note=`באמצע מקבלים בדרך כלל גם י׳ וגם ו׳. כאן כתבנו ${q.ans}`; } }
  const got=g.join(''); if(got===want||ALT[want]===got) return [1,note&&`נכון. ${note}.`];
  if(L.length<R.length) return [0,L.length===2&&x&&canLack(x.v,x.A)?'כתבתם רק שתי אותיות, וחסרה עוד אחת.':`כתבתם ${L.length===1?'אות אחת':L.length+' אותיות'}. בשורש הזה יש ${R.length}.`];
  if(x){ const hit=rootOpts(x.v,x.A).find(o=>o[0].replace(/-/g,'')===got); if(hit) return [0,hit[1],hit[2]];
    const ex=L.find(l=>!R.includes(l)&&x.A.cs.some((c,i)=>bs(c)===l&&'bp'.includes(x.A.role[i]))); if(ex) return [0,`האות ${ex}׳ נמצאת במילה, אבל היא תוספת ולא אות שורש.`]; }
  if([...L].sort().join()===[...R1].sort().join()) return [0,'אלה האותיות הנכונות, אבל הסדר שונה. כותבים אותן לפי הסדר במילה.'];
  return [0,'']; }
const BN={paal:/^(פעל|קל|פעלקל|קלפעל)$/,nifal:/^ניפעל$|^נפעל$/,piel:/^פיעל$/,pual:/^פועל$/,hifil:/^היפעיל$|^הפעיל$|^הפעל$/,hufal:/^הופעל$/,hitpael:/^היתפעל$|^התפעל$/};
function checkBin(b,val){ const a=strip(val).replace(/[^א-ת]/g,'').replace(/^בניין|^בנין/,''), k=Object.keys(BN).find(x=>BN[x].test(a));
  return k===b?[1,'']:[0,k?`ב${BIN[k].n}: ${BIN[k].sign}. למשל ${BIN[k].ex}.`:HB+'.']; }
const norm = w=>strip(w).replace(/[^א-ת]/g,'').replace(/יי/g,'י').replace(/וו/g,'ו').replace(/[םןץףך]/g,c=>({ם:'מ',ן:'נ',ץ:'צ',ף:'פ',ך:'כ'}[c]));
function checkConj(q,val){ const a=norm(val), b=norm(q.ans); if(a===b) return [1,''];
  const lo=x=>x.replace(/[יו]/g,''); const weak=q.v.root.some(l=>'יו'.includes(l));
  if(!weak&&lo(a)===lo(b)&&a[0]===b[0]&&a.slice(-1)===b.slice(-1)&&a.length>2) return [1,`נכון. בכתיב המלא כותבים: ${strip(q.ans)}.`];
  if(q.asIf&&a===norm(q.asIf)&&q.v.g!=='shl') return [0,`כתבתם את הצורה כאילו כל אותיות השורש נשארות. אבל כאן ${GIZ[q.v.g].sign}.`];
  const hit=all(q.v).find(x=>norm(form(q.v,x))===a); if(hit) return [0,`הצורה שכתבתם קיימת, אבל היא ${SLOTS[hit]}.`];
  return [0,'השוו אות אחר אות בהדגמה.']; }
function checkField(f,val,sk){ // מחזיר: נכון או לא, הסבר, וסוג הטעות
  if(f.k==='pick'){ const v=[...val].sort((a,b)=>a-b), ok=v.join()===[...f.ok].sort((a,b)=>a-b).join(), b=f.bad&&f.bad.find(x=>x[0]===f.w[v[0]]); return [ok?1:0,!ok&&b?b[1]:'']; }
  if(!val.trim()) return [0,''];
  if(f.k==='root') return checkRoot(f,val); if(f.k==='bin') return checkBin(f.b,val); if(f.k==='conj') return checkConj(f,val);
  const raw=strip(val).replace(/[^א-ת\s]/g,' ').replace(/\s+/g,' ').trim(), n=norm(val), bad=()=>{const b=(f.bad||[]).find(x=>norm(x[0])===n); return b?b[1]:''};
  if(f.k==='let'){ const l=bs(raw.replace(/ /g,'').slice(-1)); if(l===f.a) return [1,'']; if(f.a==='י'&&(f.me==='nly'&&l==='ה'||f.me==='hpy'&&l==='ו')) return [1,'נכון. מקובל לכתוב כאן י׳.']; if(f.me.startsWith('nav')&&'יו'.includes(l)) return [1,`נכון. כאן כתבנו ${f.a}׳.`];
    const g={נ:'hpn',ו:'nav',א:'nla',ה:'nly',י:f.me==='nly'?'hpy':'nly'}[l]; return [0,g?SEE[g]+'.':'',g]; }
  if(f.k==='kw') return KW[f.a][1].test(raw)?[1,'']:[0,''];
  if(f.k==='re') return f.re.test(raw)?[1,'']:[0,bad()||(f.a.includes(raw)?'זה הכיוון, אבל צריך לדייק יותר.':'')];
  const L=strip(f.l.replace(/<[^>]+>/g,'')).split(/[^א-ת]+/).map(norm), T=raw.split(' ');
  for(const a of f.a){ const b=norm(a); if(n===b) return [1,'']; if(sk==='num'&&T.some((_,i)=>i&&norm(T.slice(0,i).join(''))===b&&T.slice(i).every(w=>L.includes(norm(w))))) return [1,''];
    if(sk==='num'&&b.length>5&&[...b].some((c,i)=>'יו'.includes(c)&&b.slice(0,i)+b.slice(i+1)===n)) return [1,`נכון. בכתיב המלא: ${a}.`];
    if(sk!=='msh'&&sk!=='num'&&[...b].some((c,i)=>c==='י'&&b.slice(0,i)+b.slice(i+1)===n)&&n.length>2) return [1,`נכון. בכתיב המלא: ${a}.`]; }
  return [0,bad()]; }
let recent=[];
const keyOf = r=>'bet'.includes(r.k)?r.i:[r.t,r.v,r.s||'w'].join('/');
function gen(t,vs,sk){ const ref_=sk; const v=vs[rnd(vs.length)], sl=t==='type'?all(v).filter(s=>s!=='inf'||v.inf):v.g!=='shl'&&ref_!=='bin'?telling(v):all(v);
  const s=sl[rnd(sl.length)]; return {k:'g',t,v:v.id,s,sk}; }
const genW=(t,ws,sk)=>({k:'w',t,v:ws[rnd(ws.length)].id,sk});
const RT=['tbl','tbl','rtype','lack','tap'];
function refFor(sk){
  const f=SKILLS[sk][1], bank=f==='o'?Object.keys(BQ).filter(k=>BQ[k][0]===sk).map(i=>({k:'b',i})).filter(makeQ):[], ex=Object.keys(EQ).filter(k=>EQ[k].sk===sk).map(i=>({k:'e',i})), c=[];
  const g=Object.keys(GIZ).find(k=>GIZ[k].sk===sk&&k!=='shl'), weak=verbs.filter(v=>!['shl','mrb'].includes(v.g)), lk=w=>LK.includes(w.g)||w.g==='npv';
  const ws=words.filter(w=>sk==='giz'?lk(w):sk==='bin'?w.bin:'fx'.includes(f)&&w.sk===sk), wx=ws.filter(w=>w.src);
  RT.forEach((t,i)=>{ if(sk==='bin') t='tbl';
    if(wx.length) c.push(genW(t,wx,sk),genW(t,wx,sk),genW(t,wx,sk)); if(ws.length) c.push(genW(t,ws,sk));
    if(g){ c.push(gen(t,of(g),sk)); if(!i) c.push(gen('type',of(g),sk)); }
    if(sk==='root'&&t!=='lack') c.push(gen(t,of('shl'),sk)); if(sk==='giz') c.push(gen(t,weak,sk)); if(sk==='bin') c.push(gen(t,verbs,sk));
    if(sk==='conj') c.push(gen('type',i%2?of('shl'):weak)); });
  const fresh=a=>shuf(a.filter(r=>!recent.includes(keyOf(r))))[0], a=fresh([...bank,...ex]), b=fresh(c);
  const r=(a&&(!b||Math.random()<('fx'.includes(f)?.3:.6))?a:b)||shuf([...bank,...ex,...c])[0];
  recent.push(keyOf(r)); if(recent.length>40) recent.shift(); return r;
}
function smartSkill(pool){ const w=pool.map(k=>{const x=m(k);return (x.n?Math.pow(1-x.m,2)+.04:.4)*({o:.35,m:.55}[SKILLS[k][1]]||1)}); let r=Math.random()*w.reduce((a,b)=>a+b,0); for(let i=0;i<pool.length;i++){r-=w[i];if(r<=0)return pool[i]} return pool[0]; }

// ---------- חידון ----------
function note(q,o,ok){ q.sk.forEach(k=>grade(k,ok)); const key=keyOf(q.ref), at=S.miss.findIndex(x=>keyOf(x.r)===key);
  if(!ok){ if(at<0) S.miss.push({r:q.ref,c:0}); else S.miss[at].c=0; if(S.miss.length>80) S.miss.shift(); if(o&&o.g&&q.conf&&LETTER[o.g]&&LETTER[q.conf]&&LETTER[o.g]!==LETTER[q.conf]){const c=q.conf+'>'+o.g;S.conf[c]=(S.conf[c]||0)+1} }
  else if(at>=0){ if(++S.miss[at].c>=2) S.miss.splice(at,1); if(q.conf) for(const c in S.conf) if(c.startsWith(q.conf+'>')) S.conf[c]=Math.max(0,S.conf[c]-.5); }
  save(); }
function quiz({title,refs,next,total,silent,back='#practice',onEnd,nav='practice'}){
  busy=true; if(location.hash!=='#quiz') location.hash='quiz'; mark(nav); let i=0, right=0; const queue=refs?[...refs]:[], log=[];
  const len=()=>refs?queue.length:total;
  const step=()=>{ stopStages(); scrollTo(0,0);
    if(i>=len()) return end();
    let q=makeQ(refs?queue[i]:(queue[i]=queue[i]||next(i))); if(!q){i++;return step()}
    app.innerHTML=`<div class="wrap quiz"><div class="row" style="justify-content:space-between;margin-bottom:10px"><b>${title}</b><span class="no">${i+1} מתוך ${len()}</span></div><div class="bar"><i style="width:${100*i/len()}%"></i></div>
    ${q.word?`<p class="word">${q.word}</p>`:''}${q.sent?`<p class="sent">${q.sent}</p>`:''}<p class="q">${q.q}</p>${q.src?`<p class="no">מתוך בגרות ${q.src}</p>`:''}<div id="ans"></div><div id="fb" class="fb" aria-live="polite"></div></div>`;
    const box=$('#ans'), fb=$('#fb');
    if(q.rows){ const F=q.rows.flatMap(r=>r.f), sel=F.map(()=>new Set()); let j=-1, warned=0;
      box.innerHTML=`<form novalidate>${q.rows.map(r=>`<div class="qr${r.h?' line':''}">${r.h?`<p class="sent">${r.h}</p>`:''}<div class="${r.two&&r.f.length>1?'two':'one'}">${r.f.map(f=>{j++; return `<div>${f.k==='pick'?`<div role="group" aria-label="${esc(f.l)}"><p class="lb">${f.l}</p><div class="chips circ">${f.w.map((w,i)=>`<button type="button" data-f="${j}" data-w="${i}" aria-pressed="false">${w}</button>`).join('')}</div></div>`
        :`<label>${f.l}<input data-f="${j}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="${j<F.length-1?'next':'done'}"${f.k==='let'?' maxlength="3"':''}></label>`}<p class="res" data-r="${j}"></p></div>`}).join('')}</div></div>`).join('')}<div class="row"><button class="pri">בדיקה</button>${silent||!q.hint?'':'<button type="button" id="hint">רמז</button>'}<button type="button" id="dunno">לא יודע/ת</button></div><p class="no" id="ht" aria-live="polite"></p></form>`;
      const fm=box.firstChild, inps=[...fm.querySelectorAll('input')]; if(inps[0]&&matchMedia('(min-width:760px)').matches) inps[0].focus();
      fm.onclick=e=>{ const b=e.target.closest('[data-w]'); if(!b||b.disabled) return; const f=+b.dataset.f, w=+b.dataset.w, s=sel[f]; if(s.has(w)) s.delete(w); else { if(F[f].ok.length===1) s.clear(); s.add(w); }
        fm.querySelectorAll(`[data-w][data-f="${f}"]`).forEach(x=>x.setAttribute('aria-pressed',s.has(+x.dataset.w))); };
      fm.onkeydown=e=>{ if(e.key!=='Enter'||e.target.tagName!=='INPUT') return; const n=inps.slice(inps.indexOf(e.target)+1).find(x=>!x.value.trim()); if(n){e.preventDefault();n.focus()} };
      const go=()=>{ const val=F.map((f,i)=>f.k==='pick'?[...sel[i]]:fm.querySelector(`input[data-f="${i}"]`).value), res=F.map((f,i)=>checkField(f,val[i],q.sk[0]));
        const txt=i=>F[i].k==='pick'?val[i].map(w=>F[i].w[w]).join(', '):val[i].trim(); let k=0;
        const part=(q0,n)=>{ const ix=Array.from({length:n},()=>k++), bad=ix.filter(i=>!res[i][0]); return {q:q0,ok:bad.length?0:1,fr:n-bad.length,fn:n,o:{t:ix.some(i=>txt(i))?ix.map(i=>txt(i)||'ריק').join(' | '):'',w:ix.map(i=>res[i][1]).filter(Boolean).join(' '),g:(ix.map(i=>res[i][2]).find(Boolean))}}; };
        const parts=q.table?q.table.map((s,i)=>part(s,q.rows[i].f.length)):[part(q,F.length)];
        if(!silent) F.forEach((f,i)=>{ const p=fm.querySelector(`[data-r="${i}"]`), [ok,msg]=res[i]; p.className='res '+(ok?'y':'n'); p.innerHTML=ok?(msg||'נכון'):`<b class="a">${f.ans}</b>${msg}`; const el=fm.querySelector(`input[data-f="${i}"]`);
          if(el) el.classList.add(ok?'y':'n'); else fm.querySelectorAll(`[data-w][data-f="${i}"]`).forEach((b,w)=>b.classList.add(f.ok.includes(w)?'y':sel[i].has(w)?'n':'z')); });
        done(parts.every(p=>p.ok)?1:0,parts[0].o,parts); };
      fm.onsubmit=e=>{ e.preventDefault(); if(fm.dataset.off) return; const empty=F.some((f,i)=>f.k==='pick'?!sel[i].size:!fm.querySelector(`input[data-f="${i}"]`).value.trim()); if(empty&&!warned){warned=1;$('#ht').textContent='נשארו שדות ריקים. אפשר להשלים, או ללחוץ שוב על בדיקה.';return} fm.dataset.off=1; go(); };
      if($('#hint')) $('#hint').onclick=()=>{$('#ht').innerHTML='רמז: '+q.hint}; $('#dunno').onclick=()=>{ if(!fm.dataset.off){fm.dataset.off=1;go()} };
    } else if(q.tap){ const A=q.tap, on=new Set();
      box.innerHTML=`<div class="tap">${A.cs.map((c,j)=>`<button type="button" data-j="${j}" aria-pressed="false">${show(c)}</button>`).join('')}</div><button type="button" class="pri" id="tk" disabled>בדיקה</button>`;
      box.firstChild.onclick=e=>{const b=e.target.closest('button'); if(!b||b.disabled) return; const j=+b.dataset.j; on.has(j)?on.delete(j):on.add(j); b.setAttribute('aria-pressed',on.has(j)); $('#tk').disabled=!on.size};
      $('#tk').onclick=()=>{ const bad=[...on].find(j=>'bp'.includes(A.role[j])), lost=A.role.findIndex((x,j)=>x==='r'&&!on.has(j)), ok=bad===undefined&&lost<0;
        const w=ok?'':[bad!==undefined?`${A.cs[bad][0]}׳ היא ${A.role[bad]==='p'?'סימן של גוף, זמן או רבים':'תוספת של הבניין או התבנית'}, ולא אות שורש.`:'',lost>=0?`${A.cs[lost][0]}׳ היא אות שורש, ולא סימנתם אותה.`:''].join(' ').trim();
        box.querySelectorAll('.tap button').forEach((b,j)=>b.classList.add('L-'+A.role[j])); done(ok?1:0,{t:[...on].sort((a,b)=>a-b).map(j=>A.cs[j][0]).join(', '),w}); };
    } else { box.className='opts'; box.innerHTML=q.opts.map((o,j)=>`<button type="button" data-j="${j}">${o.t}</button>`).join(''); box.onclick=e=>{const b=e.target.closest('button'); if(b&&!b.disabled) done(q.opts[b.dataset.j].ok?1:0,q.opts[b.dataset.j],b)}; }
    const done=(ok,o,parts)=>{ parts=Array.isArray(parts)?parts:[{q,o,ok,fr:ok,fn:1}]; parts.forEach(p=>note(p.q,p.o,p.ok)); log.push(...parts); right+=parts.filter(p=>p.ok).length;
      if(silent){ i++; return step(); }
      if(!ok&&!onEnd&&refs) queue.splice(Math.min(queue.length,i+3),0,q.ref);
      box.querySelectorAll('button,input').forEach(x=>x.disabled=true); if(document.activeElement) document.activeElement.blur(); if(q.rows) box.querySelector('form>.row').remove(),$('#ht').remove();
      if(q.opts) q.opts.forEach((x,j)=>{const el=box.children[j]; if(x.ok){el.classList.add('y');el.insertAdjacentHTML('beforeend','<small>נכון</small>')} else if(x===o){el.classList.add('n');el.insertAdjacentHTML('beforeend','<small>בחרתם</small>')}});
      const fr=parts.reduce((a,p)=>a+p.fr,0), fn=parts.reduce((a,p)=>a+p.fn,0);
      fb.className='fb '+(ok?'y':'n');
      fb.innerHTML=`<h2>${ok?['נכון','מצוין','בדיוק'][rnd(3)]:fn>1&&fr?`${fr} מתוך ${fn} נכון. ככה מתקנים`:'לא נכון, וככה מתקנים'}</h2>${q.rows?'':(o.w?`<p>${!ok&&o.t?`<b>${esc(o.t)}</b>: `:''}${o.w}</p>`:'')+(ok?'':`<p><b>התשובה: ${q.ans}.</b></p>`)}${q.table?`<p>פתחו מילה כדי לראות איך מפרקים אותה.</p>${details(parts,1)}`:`<p>${ok?'<b>למה זה נכון:</b> ':''}${q.why}</p><div id="st"></div>`}<div class="row"><button class="pri" id="nx">${i+1<len()?'לשאלה הבאה':'לסיכום'}</button>${q.table?'':`<a class="btn" href="#lesson-${q.sk[0]}">לשיעור: ${SKILLS[q.sk[0]][0]}</a>`}</div>`;
      if(q.table) bindDetails(fb,parts); else mountStage($('#st'),q.frames,{now:1}); $('#nx').onclick=()=>{i++;step()}; (q.rows?box:fb).scrollIntoView({behavior:calm.matches?'auto':'smooth',block:'start'}); };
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
const details=(log,short)=>log.map((x,i)=>`<details data-i="${i}"><summary>${x.ok?'נכון':'טעות'}: ${short?x.q.word:(x.q.word?x.q.word+' · ':'')+x.q.q}</summary><p>${x.ok?'':`${x.o.t?'עניתם: <b>'+esc(x.o.t)+'</b>. ':''}${x.o.w||''}<br>`}<b>התשובה: ${x.q.ans}.</b> ${x.q.why}</p><div></div></details>`).join('');
const bindDetails=(el,log)=>el.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',()=>{const s=d.lastElementChild; if(d.open&&!s.className) mountStage(s,log[d.dataset.i].q.frames,{now:1})}));
function invest(){ const refs=[], add=(k,v,s)=>{ const id=s?{k,v,s}:{k,v}, x=subject(id); refs.push({...id,t:'tap'}); if(canLack(x.v,x.A)) refs.push({...id,t:'lack'}); refs.push({...id,t:'tbl'}); };
  const pick=words.filter(w=>w.src&&canLack(w,w)), w=pick[rnd(pick.length)], vs=verbs.filter(v=>!['shl','mrb'].includes(v.g)); let v,s; do{ v=vs[rnd(vs.length)]; const sl=telling(v); s=sl[rnd(sl.length)]; }while(!canLack(v,analyze(v,s)));
  add('g',v.id,s); add('w',w.id); quiz({title:'שורש צעד־צעד',refs}); }
function report(title,save_){ return (log,right)=>{ let tot=log.length; if(save_==='diag') S.diag=Date.now(); else if(save_){ const o=S.papers[save_], p={r:log.reduce((a,x)=>a+x.fr,0),n:log.reduce((a,x)=>a+x.fn,0),t:Date.now()}; right=p.r; tot=p.n; if(!o||p.r>=o.r) S.papers[save_]=p; } else S.exams.push({t:Date.now(),r:right,n:log.length}); save();
  const by={}; log.forEach(x=>{const k=x.q.sk[0];(by[k]=by[k]||[]).push(x.ok)}); const bad=Object.keys(by).filter(k=>by[k].some(o=>!o)).sort((a,b)=>m(a).m-m(b).m);
  app.innerHTML=`<div class="hero"><div class="wrap"><div><h1>${title}</h1><p>${bad.length?`נמצאו ${bad.length} נושאים לחיזוק. הם מסודרים מהחלש לחזק יותר, ולכל אחד יש שיעור ותרגול.`:'לא נמצאו נקודות חולשה. אפשר לעבור לבגרות אחרת.'}</p></div><p class="score" style="color:#ffd527">${right}/${tot}</p></div></div><div class="wrap"><h2>מה לתקן קודם</h2>${fixes(bad.slice(0,4))||'<p>הכול נכון.</p>'}${bad.length>4?`<h2 style="margin-top:34px">ואחר כך</h2>${skillList(bad.slice(4))}`:''}<h2 style="margin-top:34px">כל השאלות וההסברים</h2>${details(log)}<div class="row" style="margin-top:24px"><a class="btn pri" href="#home">למפת השליטה</a><a class="btn" href="#exams">לכל הבגרויות</a></div></div>`;
  bindDetails(app,log);
  bindDrills(); scrollTo(0,0); return true; }; }
const diag = ()=>quiz({title:'אבחון',refs:shuf([...morph,'num','oti'].map(refFor)),silent:1,onEnd:report('זה מה שהאבחון מצא','diag')});
// בגרויות שהתקיימו: קודם טבלת שורש ובניין, ואחריה שאר הסעיפים לפי הסדר
const TBL={}; words.forEach(w=>{ if(w.src) TBL[w.src]=(TBL[w.src]||0)+1; });
const MAIN={s26:12,w26:11,s25:12,w25:12,s24:12,w24:13,s23:11,w23:12,s22:13,w22:13,l21:11,w21:12,w20:13};
const paperRefs = k=>[...Object.keys(TBL).map(i=>({k:'t',i})),...Object.keys(EQ).map(i=>({k:'e',i}))].filter(r=>r.i.startsWith(k+'.')).map((r,j)=>[r,parseInt(r.i.split('.')[1]),r.k==='t'?0:1,j]).sort((a,b)=>a[1]-b[1]||a[2]-b[2]||a[3]-b[3]).map(x=>x[0]);
const paper = k=>quiz({title:MOED[k].n,refs:paperRefs(k),nav:'exams',onEnd:report(MOED[k].n,k)});
const examRefs = ()=>{ const ks=Object.keys(MAIN), k=ks[rnd(ks.length)]; return [{k:'t',i:k+'.'+MAIN[k]},...['conj','bin','mean','ben','ben','msh','msh','tez','tez','hid','ntg','dyk','shm','root'].map(sk=>{const a=shuf(Object.keys(EQ).filter(i=>EQ[i].sk===sk)); return {k:'e',i:a.find(i=>!recent.includes(i))||a[0]}}).filter((r,i,a)=>a.findIndex(x=>x.i===r.i)===i)]; };
const exam = ()=>quiz({title:'סימולציה: צורות',refs:examRefs(),silent:1,onEnd:report('תוצאות הסימולציה')});
function exams(){ app.innerHTML=`<div class="wrap"><h1>בגרויות שהיו</h1><p class="read">המילים והשאלות לקוחות מבחינות אמיתיות, והתשובות לפי הפתרונות הרשמיים של משרד החינוך. במילים בודדות הפתרון לא מציין שורש, ושם הוספנו אותו. כותבים שורש ובניין, ומקבלים הסבר אחרי כל שאלה. המשפטים קוצרו ונכתבו מחדש, והבחינה המלאה פתוחה בקישור.</p><ul class="papers">${Object.keys(MOED).map(k=>{const n=paperRefs(k).map(makeQ).reduce((a,q)=>a+q.rows.reduce((b,r)=>b+r.f.length,0),0), p=S.papers[k]; return `<li><div><b>${MOED[k].n}</b><span class="no">${n} תשובות${p?`. השיא שלכם: ${p.r} מתוך ${p.n}`:''}</span></div><button data-paper="${k}"${k==='s26'?' class="pri"':''}>${p?'שוב':'להתחיל'}</button><p><a href="${MOED[k].q}" target="_blank" rel="noopener">השאלון הרשמי</a> <a href="${MOED[k].s}" target="_blank" rel="noopener">הפתרון הרשמי</a></p></li>`}).join('')}</ul></div>`;
  app.querySelectorAll('[data-paper]').forEach(b=>b.onclick=()=>paper(b.dataset.paper)); }
function bindDrills(){ app.querySelectorAll('[data-drill]').forEach(b=>b.onclick=()=>drill(b.dataset.drill)); }

// ---------- עמודים ----------
const EXAM=new Date(2027,0,4), DAYS=[
 [29,11,'יסודות השורש',['root','conj','bin','giz'],'w22'],[30,11,'האות החסרה',['hpn','hpy','npv','nav'],'w23'],[31,11,'סוף השורש ומקרים מיוחדים',['nly','nla','mrb','hag','shm'],'s23'],
 [1,0,'משמעות, בינוני ומשקלים',['mean','ben','msh'],'w25'],[2,0,'תצורה וחידושים',['tez','hid','ntg','dyk'],'s25'],[3,0,'מספר, שימוש וסימולציה',['num','oti','ans','hav'],'s26']];
const WD=['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'], ttl=k=>LESSONS.find(l=>l.id===k).t;
function skillList(ks){ return `<ul class="skills">${ks.map(k=>{const [c,t]=lvl(k),x=m(k);return `<li><a href="#lesson-${k}" class="${c}"><b>${SKILLS[k][0]}</b><span>${t}</span><i style="--v:${x.n?Math.max(6,Math.round(x.m*100)):0}%"></i></a></li>`}).join('')}</ul>`; }
function home(){
  const now=new Date(), days=Math.round((EXAM-new Date(now.getFullYear(),now.getMonth(),now.getDate()))/864e5), weak=[...morph,...other].filter(k=>m(k).n&&m(k).m<.55).sort((a,b)=>m(a).m-m(b).m);
  const conf=Object.entries(S.conf).filter(x=>x[1]>=2&&x[0].split('>').every(k=>LETTER[k])&&new Set(x[0].split('>').map(k=>LETTER[k])).size===2).sort((a,b)=>b[1]-a[1])[0];
  app.innerHTML=`<div class="hero"><div class="wrap"><div><h1>לשון עד יום שני</h1><p>${days>1?`נשארו ${days} ימים לבגרות. `:days===1?'הבגרות מחר. ':days===0?'הבגרות היום. בהצלחה! ':''}${S.diag?'ממשיכים מהמקום החלש ביותר.':'מתחילים באבחון קצר, והאתר יראה לכם איך למצוא כל שורש ומה לתקן.'}</p><div class="row">${S.diag?`<button class="pri" id="go">תרגול של מה שחלש</button><a class="btn" href="#exams">לבגרויות שהיו</a>`:`<button class="pri" id="dg">לאבחון: ${morph.length+2} שאלות</button><a class="btn" href="#lesson-root">לשיעור הראשון</a>`}</div></div><div id="demo"></div></div></div>
  <div class="wrap">${weak.length||conf?`<h2>לתקן עכשיו</h2>${conf?(([a,b])=>`<div class="fix"><h3>כשחסרה ${LETTER[a]}, אתם משלימים ${LETTER[b]}</h3><p>${SEE[a]}.<br>${SEE[b]}.</p><button data-drill="${GIZ[a].sk}">לתרגל את ההבדל</button></div>`)(conf[0].split('>')):''}${fixes(weak.slice(0,2))}`:''}
  <h2>מציאת שורש</h2>${skillList(find)}<h2 style="margin-top:38px">שאר פרק הצורות</h2>${skillList(rest)}<h2 style="margin-top:38px">שאר הבחינה</h2>${skillList(other)}</div>
  <div class="band2"><div class="wrap"><h2>תוכנית עד הבחינה</h2><ul class="plan">${DAYS.map(([d,mo,t,ls,pk])=>{const dt=new Date(mo===11?2026:2027,mo,d),on=dt.toDateString()===now.toDateString();return `<li class="${on?'now':''}"><b>${on?'היום':'יום '+WD[dt.getDay()]}<br>${d}.${mo+1}</b><div><b>${t}</b><br>${ls.map(k=>`<a href="#lesson-${k}">${ttl(k)}</a>${S.done[k]?' ✓':''}`).join(' · ')}<br>ולסיום בגרות: <a href="#exams">${MOED[pk].n}</a>${S.papers[pk]?' ✓':''}</div></li>`}).join('')}</ul></div></div>
  <div class="wrap read"><h2>איך בנויה הבחינה</h2><p><b>בחורף תשפ״ו</b> פרק הלשון היה 50 נקודות: שם המספר חובה (10 נקודות), ואז תחביר <b>או</b> צורות, 4 שאלות מתוך 5.</p><p><b>בקיץ תשפ״ו</b> המבנה השתנה: 56 נקודות ללשון. בוחרים תחביר או צורות, ועונים על 4 שאלות, 14 נקודות לכל אחת. שאלת המספר היא אחת האפשרויות. לכן קראו היטב את ההוראות בשאלון שתקבלו.</p><p>האתר מסודר לפי <b>המיקוד הרשמי של תשפ״ז</b>. כתוב בו שלא תידרשו לציין שמות של גזרות. צריך למצוא <b>שורש, בניין ומשקל</b>, ולכן כאן הגזרה היא רק הדרך לשורש.</p><p><b>לא במיקוד:</b> פעלים כמו הִצִּיג, יֹאכַל והֵקֵל, איך נוצר שורש מרובע, שברים, מילות יחס, משפט סתמי וייחוד. אם המורה אמר/ה אחרת, לכו לפי המורה.</p><p class="no">ההתקדמות נשמרת לבד.</p></div>`;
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
  app.innerHTML=`<div class="wrap"><h1>תרגול</h1><p>כותבים את התשובות, כמו בבחינה.</p><div class="modes"><button class="pri" id="m1"><b>תרגול חכם</b><span>12 שאלות, בעיקר על מה שחלש אצלכם</span></button><button id="m2"><b>שורש צעד־צעד</b><span>מסמנים אותיות, משלימים את האות החסרה וכותבים שורש ובניין</span></button><button id="m3"${n?'':' disabled'}><b>הטעויות שלי</b><span>${n?`${n} שאלות. תשובה נכונה פעמיים מוחקת אותן`:'אין כרגע טעויות לתיקון'}</span></button><button id="m4"><b>סימולציה: צורות</b><span>טבלת שורשים מבגרות ועוד 14 שאלות. ההסברים בסוף</span></button><button id="m5"><b>אבחון</b><span>${morph.length+2} שאלות שמוצאות מה חלש</span></button></div>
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
  ({home,learn,practice,exams,lab,terms}[h]||(h.startsWith('lesson-')?()=>lesson(h.slice(7)):home))();
  mark(h.startsWith('lesson-')?'learn':h==='quiz'?'home':h); scrollTo(0,0); }
addEventListener('hashchange',route);
document.querySelectorAll('header a').forEach(a=>a.addEventListener('click',()=>{if(a.hash===location.hash)route()}));
route(); sync();
}
