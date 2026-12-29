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
      const lab={r:'שורש',b:'בניין',p:'גוף וזמן',h:'לא נשמעת',s:'במקום '+T.root[T.g==='npv'?0:2]+'׳'}[k];
      o.push({c:k,t:c,l:lab&&!seen[k]?lab:''}); if(lab)seen[k]=1;
      if(fill) A.miss.forEach(ri=>{ let nx=ri+1; while(nx<A.map.length&&A.map[nx]<0)nx++; let pv=ri-1; while(pv>=0&&A.map[pv]<0)pv--; if(nx>=A.map.length&&A.map[pv]===i) o.push(slotTile(ri,fill)); });
    }); return o; };
  const slotTile=(ri,f)=>f===1?{c:'m',t:'?',l:'חסרה'}:{c:'m',t:T.root[ri],l:'חסרה'};
  F.push({cap:`המילה: <b>${A.w}</b>. מפרקים אותה לחלקים.`, t:tiles('')});
  const hasP=A.role.includes('p'), [tt]=slot.split('.');
  F.push({cap:`${hasP?'הסימן מגלה את הזמן והגוף':(tt==='p'||tt==='r'||tt==='i')?'אין סימן גוף, ולכן':'זהו'}: <b>${SLOTS[slot]}</b>.`, t:tiles('p')});
  F.push({cap:`הבניין: <b>${BIN[T.bin].n}</b>. ${BIN[T.bin].sign}.`, t:tiles('pb')});
  if(A.miss.length){
    F.push({cap:`נשארו רק ${T.root.length-A.miss.length===2?'שתי אותיות':'אות אחת'} מהשורש. <b>איזו אות חסרה?</b>`, t:tiles('pbr',1)});
    F.push({cap:`אילו השורש היה שלם היינו אומרים <b>${as}</b>. בפועל אומרים <b>${A.w}</b>.`, t:tiles('pbr',2)});
  } else if(A.role.includes('h')||A.role.includes('s')){
    const s=A.role.includes('s');
    F.push({cap:s?`אחת מאותיות השורש <b>התחלפה</b>. אילו הייתה נשמעת רגיל: <b>${as}</b>.`:`כל אותיות השורש כתובות, אבל <b>אחת מהן לא נשמעת</b> כעיצור.`, t:tiles('pbr')});
  } else F.push({cap:'כל אותיות השורש נמצאות ונשמעות.', t:tiles('pbr')});
  F.push({cap:`השורש: <b>${rootStr(T.root)}</b>${T.why?' ('+T.why+')':''}. הגזרה: <b>${GIZ[T.g].n}</b>.`, t:T.root.map((x,i)=>({c:'r',t:x,l:['פ׳ הפועל','ע׳ הפועל','ל׳ הפועל'][i]&&T.root.length===3?['פ׳','ע׳','ל׳'][i]:''}))});
  return F;
}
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
