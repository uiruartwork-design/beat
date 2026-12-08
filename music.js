// 曲「血流」の再生と、音→絵の数値。時計は音の再生位置だけを使う
(function(){
'use strict';
const AN=window.LAYOUT.an, H6=AN.L6.tops.map(v=>1-v), H7=AN.L7.tops.map(v=>1-v), m6=Math.max(...H6), m7=Math.max(...H7), mod=(a,b)=>((a%b)+b)%b;
const PCG=window.BEATS_PCG||'A';                       // 心音の波形の音：A コツコツ / B しずく / C 鼓動だけ
const FILES=['heart','tracker','abp','ecg','meter','specB'].concat(PCG==='C'?[]:['pcg'+PCG]);
const kind=p=>p.startsWith('spec')?'spec':p.startsWith('pcg')?'pcg':p;
const ZONE=[['tracker',830,0,1276,610],['abp',0,150,424,460],['ecg',880,880,1276,1195],['meter',860,1195,1276,1620],['pcg',0,1090,400,1400],['spec',0,1400,700,1760]];
let D=null,ctx=null,bufs=null,N=null,t0=0,shift=0,T=0,TB={},ROWS=[],focus=null,vol=0,job=null,raw={};
const u8=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)), live=()=>!!ctx&&ctx.state==='running', hx=n=>(n&255).toString(16).toUpperCase().padStart(2,'0');
const tab=(a,row,t)=>{ const x=mod(t,D.L)*60, i=Math.floor(x), f=x-i, o=row*D.F; return (a[o+i]*(1-f)+a[o+Math.min(D.F-1,i+1)]*f)/255; };
function part(p,t){ if(t<0) return 0; if(focus===p||(p==='heart'&&focus==='pcg')) return 1; const a=D.arr[p], x=mod(t,D.L)/D.L*16, b=Math.floor(x)%16, w=(p==='spec'||p==='meter')?.75:1/32, k=Math.max(0,(x%1-(1-w))/w); return a[b]+(a[(b+1)%16]-a[b])*k; }
// 鳴っている鼓動とコツコツの波形。a〜b秒の最小と最大を、出てきた順に返す
function range(a,b){ if(!bufs||a<0) return [0,0]; const H=bufs.heart.getChannelData(0), G=bufs['pcg'+PCG]&&bufs['pcg'+PCG].getChannelData(0), sr=bufs.heart.sampleRate, gh=D.sc.heart*part('heart',a), gg=G?D.sc['pcg'+PCG]*part('pcg',a):0; let i=Math.floor((mod(a,D.L)+D.pad+shift)*sr), lo=9, hi=-9, il=0, ih=0; const n=Math.ceil((b-a)*sr)+1;
  for(let k=0;k<n;k++,i++){ const v=(H[i]||0)*gh+(G?(G[i]||0)*gg:0); if(v<lo){ lo=v; il=k; } if(v>hi){ hi=v; ih=k; } } return il<ih?[lo,hi]:[hi,lo]; }
const wave=()=>0; wave.range=range; const gs=(x,w)=>Math.exp(-(x/w)*(x/w));
function ecgV(t){ const p=D.per, r=mod(t+.012+.45,p)-.45; let y=0; for(const q of [r,r-p,r+p]) y+=gs(q,.017)+.09*gs(q+.2,.042)-.13*gs(q+.047,.016)-.11*gs(q-.041,.013)+.05*gs(q-.29,.07); return y; }
const LINK={abp:t=>tab(TB.abp,0,t)*part('abp',t), ecg:t=>ecgV(t)*part('ecg',t), wave,
  row(r){ const q=mod(r,256), e=ROWS[q], a=e[0], b=e[1]; return hx(q%64)+' '+(a?a.n+' 01 '+hx(a.v)+' '+(a.s%2?'SD3 ':q%4===0?'ZT3E':'....'):'--- .. .. '+(q%4===0?'ZT3E':'....'))+' '+(b?b.n+' 02 '+hx(b.v):'--- .. ..'); },
  lit(r,ci){ const e=ROWS[mod(r,256)], c=ci>=3&&ci<12?0:ci>=18?1:-1; if(c<0||!e[c]) return 0; const age=T-(Math.floor(r/256)*512+e[c].s)*D.per/8; return age<0||age>1.6?0:.75*Math.exp(-age/.35)*part(c?'abp':'tracker',T); },
  met:k=>{ const g=part('meter',T); return g<.01?0:Math.max(0,(tab(TB.meter,k,T)+20*Math.log10(g)/40)/(H6[k]/m6)); },
  spc:k=>{ const g=part('spec',T); return g<.01?0:Math.max(0,(tab(TB.specB,k,T)+20*Math.log10(g)/66)/(H7[k]/m7)); } };
const get=f=>raw[f]||(raw[f]=fetch('a/'+f+'.mp3').then(r=>{ if(!r.ok) throw new Error(f+' '+r.status); return r.arrayBuffer(); }).catch(e=>{ delete raw[f]; throw e; }));
async function load(){ if(!D){ const d=await (await fetch('data.json')).json(); for(const k of ['meter','specB','abp']) TB[k]=u8(d[k]); ROWS=Array.from({length:256},()=>[null,null]); for(const [s,c,n,v] of d.ev){ const r=ROWS[s>>1]; if(!r[c-1]||r[c-1].v<v) r[c-1]={s,n,v}; } D=d; }
  const o={}; for(const f of FILES){ const a=await get(f); delete raw[f]; o[f]=await new Promise((y,x)=>{ const r=ctx.decodeAudioData(a,y,x); if(r&&r.catch) r.catch(()=>{}); }); }
  const h=o.heart.getChannelData(0), sr=o.heart.sampleRate, i0=Math.floor(.2*sr), i1=Math.floor(.46*sr); let mx=0; for(let i=i0;i<i1;i++) mx=Math.max(mx,Math.abs(h[i])); let i=i0; while(i<i1&&Math.abs(h[i])<=.5*mx) i++; shift=Math.max(0,Math.min(.08,i/sr-D.sync)); return o; }
function gains(p,pos){ const q=kind(p), g=part(q,pos); if(focus) return q===focus||(q==='heart'&&focus==='pcg')?[D.boost[p]*D.sc[p],18000]:[(q==='heart'?.5:Math.max(g,.8)*.28)*D.sc[p],q==='heart'?18000:1400]; return [g*D.sc[p],18000]; }
function begin(){ const out=ctx.createGain(), c=ctx.createDynamicsCompressor(); c.threshold.value=-7; c.ratio.value=8; c.attack.value=.003; c.release.value=.12; out.gain.value=0; out.connect(c).connect(ctx.destination); const t=ctx.currentTime+.1; t0=t; N={out,g:{},f:{},last:{},v:-1};
  for(const p of FILES){ const s=ctx.createBufferSource(), f=ctx.createBiquadFilter(), g=ctx.createGain(); s.buffer=bufs[p]; s.loop=true; s.loopStart=D.pad+shift; s.loopEnd=D.pad+shift+D.L; f.type='lowpass'; f.Q.value=.3; f.frequency.value=18000; g.gain.value=gains(p,0)[0]; s.connect(f).connect(g).connect(out); s.start(t,D.pad+shift); N.g[p]=g; N.f[p]=f; } Panels.reset(); }
const IDLE={idle:true,met:()=>.0,spc:()=>.0,abp:()=>0,ecg:()=>0,wave:()=>0,still:Array.from({length:474},()=>[0,0])};
window.Music={ LINK, IDLE,
  prefetch(){ FILES.forEach(f=>get(f).catch(()=>{})); },
  // 指の操作の中で必ず呼ぶ（iPhoneはそのときしか音の許可をくれない）
  unlock(){ if(!ctx){ ctx=new (window.AudioContext||window.webkitAudioContext)(); try{ if(navigator.audioSession) navigator.audioSession.type='playback'; }catch(e){} }
    if(!live()){ try{ const r=ctx.resume(); if(r&&r.catch) r.catch(()=>{}); const b=ctx.createBufferSource(); b.buffer=ctx.createBuffer(1,1,22050); b.connect(ctx.destination); b.start(0); }catch(e){} }
    if(!bufs&&!job) job=load().then(b=>{ bufs=b; job=null; },e=>{ console.error(e); job=null; setTimeout(()=>Music.unlock(),3000); }); },
  get ready(){ return !!bufs; }, get playing(){ return !!N; }, get locked(){ return !!ctx&&!live(); }, get per(){ return D.per; }, get focus(){ return focus; }, get state(){ return {T,t0,vol,focus,shift,ctx:ctx&&ctx.state,g:N&&Object.fromEntries(Object.entries(N.g).map(([k,g])=>[k,+g.gain.value.toFixed(2)]))}; },
  start(){ if(bufs&&!N) begin(); },
  zoneAt(x,y){ if(!(x>=0&&y>=0&&x<=1276&&y<=1801)) return null; const z=ZONE.find(z=>x>=z[1]&&x<z[3]&&y>=z[2]&&y<z[4]); return z?z[0]:'heart'; },
  // 毎フレーム。v=全体の音量、f=前に出すパート（なければnull）
  tick(v,f){ if(!N) return 0; focus=f; const now=ctx.currentTime, l=ctx.outputLatency||ctx.baseLatency||0; T=now-t0-(l>0&&l<.4?l:0); if(Music.fixed!=null) T=Music.fixed; if(Math.abs(v-N.v)>.004){ N.out.gain.setTargetAtTime(v*.95,now,.08); N.v=vol=v; }
    for(const p in N.g){ const [g,c]=gains(p,mod(now-t0,D.L)+.015), q=N.last[p]||[-1,-1]; if(Math.abs(g-q[0])>.004||c!==q[1]){ N.g[p].gain.setTargetAtTime(g,now,focus?.12:.02); if(c!==q[1]) N.f[p].frequency.setTargetAtTime(c,now,.12); N.last[p]=[g,c]; } } return T; },
  vel:n=>D.vel[mod(n,8)]
};
})();
