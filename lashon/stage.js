// שולחן הפירוק: מציג סדרת שלבים, ומזיז את האותיות משלב לשלב
const esc = s => String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function parseFrames(list){
  return list.map(s=>{ const i=s.indexOf('|'); return {cap:s.slice(0,i), t:s.slice(i+1).trim().split(/\s+/).map(x=>{
    const c=x[0], [t,l]=x.slice(2).split('~'); return {c, t:t.replace(/_/g,' '), l:l&&l.replace(/_/g,' ')}; })}; });
}
function verbFrames(v, slot){
  const A=analyze(v,slot), T=A.v, F=[], as=asIf(T.root,T.bin,slot,LIKE[T.id]);
  const tiles=(on,fill)=>{ const o=[];
    const seen={};
    A.cs.forEach((c,i)=>{ const r=A.role[i];
      if(fill) A.miss.forEach(ri=>{ let nx=ri+1; while(nx<A.map.length&&A.map[nx]<0)nx++; if(A.map[nx]===i) o.push(slotTile(ri,fill)); });
      const show=on.includes(r)||('hs'.includes(r)&&on.includes('r')), k=show?r:'n';
      const lab={r:'שורש',b:'בניין',p:'גוף וזמן',h:T.g==='nly'?'במקום י׳':'לא נשמעת',s:T.g==='nly'?'הי׳ חזרה':T.g==='npv'?'במקום י׳':'שורש'}[k];
      o.push({c:k,t:c,l:lab&&!seen[k]?lab:''}); if(lab)seen[k]=1;
      if(fill) A.miss.forEach(ri=>{ let nx=ri+1; while(nx<A.map.length&&A.map[nx]<0)nx++; let pv=ri-1; while(pv>=0&&A.map[pv]<0)pv--; if(nx>=A.map.length&&A.map[pv]===i) o.push(slotTile(ri,fill)); });
    }); return o; };
  const slotTile=(ri,f)=>f===1?{c:'m',t:'?',l:'חסרה'}:{c:'m',t:disp(T.root)[ri],l:'חסרה'};
  F.push({cap:`המילה: <b>${A.w}</b>. מפרקים אותה לחלקים.`, t:tiles('')});
  const hasP=A.role.includes('p'), [tt]=slot.split('.');
  F.push({cap:`${hasP?'הסימן מגלה את הזמן והגוף':(tt==='p'||tt==='r'||tt==='i')?'אין סימן גוף, ולכן':'זהו'}: <b>${SLOTS[slot]}</b>.`, t:tiles('p')});
  F.push({cap:`הבניין: <b>${BIN[T.bin].n}</b>. ${BIN[T.bin].sign}.`, t:tiles('pb')});
  const H=how(T,slot);
  if(A.miss.length){
    F.push({cap:`נשארו רק ${T.root.length-A.miss.length===2?'שתי אותיות':'אות אחת'} מהשורש. <b>איזו אות חסרה?</b>`, t:tiles('pbr',1)});
    F.push({cap:`<b>הסימן:</b> ${H}.`, t:tiles('pbr',2)});
  } else F.push({cap:A.role.includes('h')||A.role.includes('s')?`<b>הסימן:</b> ${H}.`:`${H}.`, t:tiles('pbr')});
  F.push({cap:`השורש: <b>${rootAlt(T.root)}</b>. בודקים במילים קרובות: ${T.why}.`, t:rootTiles(T.root)});
  return F;
}
const rootTiles = r => alts(r).map((x,i)=>({c:'r',t:x.join('/'),l:i?'':'שורש'}));
function wordFrames(w){ // פירוק מילה מתוך words.js
  const lab={r:'שורש',b:'תוספת',p:'גוף, זמן או רבים',m:'חסרה',h:'לא נשמעת',s:w.g==='nla'?'במקום א׳':w.g==='nav'?'במקום ו׳':'במקום י׳'};
  const mk=(k,miss)=>{const seen={};return w.f.filter(x=>x.c!=='m'||miss).map(x=>{const c=k(x.c), l=c==='n'||seen[c]?'':lab[c]; seen[c]=1; return {c,t:c==='m'&&miss===1?'?':x.t,l}})};
  const F=[{cap:`המילה: <b>${w.word}</b>. מה כאן שורש, ומה תוספת?`,t:mk(()=>'n')},{cap:'מסמנים את התוספות.',t:mk(c=>'bp'.includes(c)?c:'n')}];
  if(w.f.some(x=>x.c==='m')) F.push({cap:'מהשורש נשארו פחות משלוש אותיות. <b>מה חסר?</b>',t:mk(c=>c,1)});
  if(w.bin) F.splice(2,0,{cap:`הבניין: <b>${BIN[w.bin].n}</b>. ${BIN[w.bin].sign}.`,t:mk(c=>'bp'.includes(c)?c:'n')});
  F.push({cap:`<b>הסימן:</b> ${howW(w)}.`,t:mk(c=>c,2)},{cap:`השורש: <b>${rootAlt(w.root)}</b>. בודקים במילים קרובות: ${w.why}.`,t:rootTiles(w.root)}); return F; }
let live=[]; // במות פעילות, לעצירה במעבר עמוד
function stopStages(){ live.forEach(s=>s.stop()); live=[]; }
function mountStage(el, frames, opt={}){
  el.className='stage'; el.innerHTML=`<div class="tiles" aria-hidden="true"></div><p class="cap" aria-live="polite"></p><div class="ctl"><button type="button" data-a="prev">הקודם</button><button type="button" data-a="play">הפעלה</button><button type="button" data-a="next">הבא</button><span></span></div>`;
  const box=el.querySelector('.tiles'), cap=el.querySelector('.cap'), n=el.querySelector('span'), play=el.querySelector('[data-a=play]');
  let i=0, tm=0, on=false;
  const draw=()=>{
    const old={}; box.querySelectorAll('.tile').forEach(t=>old[t.dataset.k]=t.getBoundingClientRect());
    const first=!Object.keys(old).length, seen={}, f=frames[i];
    box.innerHTML=f.t.map(t=>{ let k=t.c==='w'?t.t:(t.c==='m'&&t.t==='?'?'?':bs(t.t)); seen[k]=(seen[k]||0)+1; k+=seen[k];
      return `<span class="tile ${t.c}" data-k="${esc(k)}"${t.l?` data-l="${esc(t.l)}"`:''}>${esc(t.c==='w'?t.t:fix(t.t))}</span>`; }).join('');
    cap.innerHTML=f.cap; n.textContent=`${i+1} / ${frames.length}`;
    if(!first&&!calm.matches) box.querySelectorAll('.tile').forEach(t=>{ const o=old[t.dataset.k], r=t.getBoundingClientRect();
      if(!o) t.classList.add('in'); else if(t.animate&&(o.left-r.left||o.top-r.top)) t.animate([{transform:`translate(${o.left-r.left}px,${o.top-r.top}px)`},{transform:'none'}],{duration:520,easing:'cubic-bezier(.3,1.2,.4,1)'}); });
  };
  const fix=t=>t;
  const lab=()=>play.textContent=on?'עצירה':i===frames.length-1?'מההתחלה':'הפעלה';
  const stop=()=>{on=false;clearTimeout(tm);lab()};
  const tick=()=>{ clearTimeout(tm); if(!on) return; const len=frames[i].cap.replace(/<[^>]+>/g,'').length;
    tm=setTimeout(()=>{ if(!el.isConnected) return stop(); if(i<frames.length-1){i++;draw();tick();lab()} else if(opt.loop){i=0;box.innerHTML='';draw();tick()} else stop(); }, 1500+len*42); };
  const start=()=>{ if(i===frames.length-1){i=0;box.innerHTML='';draw()} on=true;lab();tick(); };
  el.onclick=e=>{ const a=e.target.dataset&&e.target.dataset.a; if(!a) return;
    if(a==='play') return on?stop():start(); stop(); i=Math.max(0,Math.min(frames.length-1,i+(a==='next'?1:-1))); draw(); lab(); };
  draw(); lab(); live.push({stop});
  if(!calm.matches){ if(opt.now) start(); else { const seenIO=new IntersectionObserver(es=>{ if(es[0].isIntersecting){seenIO.disconnect();start();} },{threshold:.6}); seenIO.observe(el); } }
}
