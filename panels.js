// まわりのパラメーター部分：実測の波形をもとに、ディザの点で描くモニター群
(function(){
'use strict';
// ------------------------------------------------------------ ディザ（参考映像のドット感）
const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v=>(v+.5)/16);
const NOISE=new Float32Array(65536); for(let i=0;i<NOISE.length;i++) NOISE[i]=Math.random()-.5;
let nOff=0;
function Surface(x,y,w,h,dot,doty){
  const nx=Math.max(4,Math.round(w/dot)), ny=Math.max(4,Math.round(h/(doty||dot)));
  const cv=document.createElement('canvas'); cv.width=nx; cv.height=ny; const c=cv.getContext('2d');
  return {x,y,w,h,nx,ny,dot:w/nx,buf:new Float32Array(nx*ny),cv,c,img:c.createImageData(nx,ny),shift:new Int8Array(ny)};
}
function add(S,x,y,v){ x=x|0; y=y|0; if(x<0||y<0||x>=S.nx||y>=S.ny) return; const i=y*S.nx+x, b=S.buf[i]+v; S.buf[i]=b>2.2?2.2:b; }
// 縦の区間を塗る（波形の1列分）。haloで周りに点描のにじみ
function seg(S,x,y0,y1,v,halo){
  if(y0>y1){const q=y0;y0=y1;y1=q;} const a=Math.round(y0), b=Math.round(y1);
  const cw=S.core||0, hw=S.hw||0;
  for(let y=a-cw;y<=b+cw;y++){ const e=(y<a||y>b)?.75:1; add(S,x,y,v*e);
    if(halo){ add(S,x-1,y,v*halo*(.2+.3*hw)); add(S,x+1,y,v*halo*(.2+.3*hw)); add(S,x-2,y,v*halo*(.08+.14*hw)); add(S,x+2,y,v*halo*(.08+.14*hw)); if(hw){ add(S,x-3,y,v*halo*.07); add(S,x+3,y,v*halo*.07);} } }
  if(halo){ const R=S.glow||4; for(let k=1;k<=R;k++){ const f=v*halo*.45*Math.exp(-k*k/(R*R*.35)); add(S,x,a-k,f); add(S,x,b+k,f); } }
}
const sstep=(a,b,x)=>{ const f=Math.min(1,Math.max(0,(x-a)/(b-a))); return f*f*(3-2*f); };
function blob(S,x,y,v,r){ for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++){ const d=Math.hypot(dx,dy)/r; if(d<=1) add(S,x+dx,y+dy,v*(1-d*d)); } }
function present(S,ctx,sc,o){
  const d=S.img.data,b=S.buf,nx=S.nx,ny=S.ny, ox=(Math.random()*4)|0, oy=(Math.random()*4)|0;
  nOff=(nOff+7919)&65535; const gain=o.gain??1, nz=o.noise??.18, solid=o.solid||0;
  for(let y=0;y<ny;y++){ const sh=S.shift[y], row=y*nx, by=((y+oy)&3)*4;
    for(let x=0;x<nx;x++){ const sx=x-sh, k=(row+x)*4; const v=(sx>=0&&sx<nx)?b[row+sx]*gain:0;
      if(v<.025){ d[k+3]=0; continue; }
      if(solid&&v>=solid){ const q=Math.min(1,v);
        if(v>.97){ d[k]=255; d[k+1]=255; d[k+2]=255; } else { d[k]=190+40*q; d[k+1]=204+36*q; d[k+2]=248; }
        d[k+3]=Math.min(255,255*Math.pow(q,.8)); continue; }
      const th=BAYER[by+((x+ox)&3)]+NOISE[(row+x+nOff)&65535]*nz;
      if(v>th){
        if(v>1.3&&NOISE[(row*3+x*7+nOff)&65535]>.42){ d[k]=255; d[k+1]=212; d[k+2]=150; }      // ところどころ暖色の粒（ポスターの煙と同じ）
        else if(v>.92){ d[k]=255; d[k+1]=255; d[k+2]=255; }
        else { d[k]=190; d[k+1]=206; d[k+2]=255; }
        d[k+3]=255;
      } else d[k+3]=0; } }
  S.c.putImageData(S.img,0,0);
  const a=o.alpha??1;
  ctx.globalCompositeOperation='source-over'; ctx.imageSmoothingEnabled=false; ctx.globalAlpha=a;
  ctx.drawImage(S.cv,S.x*sc,S.y*sc,S.w*sc,S.h*sc);
  ctx.imageSmoothingEnabled=true; ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=(o.bloom??.32)*a;   // 点のまわりの淡い光
  ctx.drawImage(S.cv,S.x*sc,S.y*sc,S.w*sc,S.h*sc);
  ctx.globalCompositeOperation='source-over'; ctx.globalAlpha=1;
}
// 横方向の行ずれ（参考映像の荒れ）
function glitch(S,amt){ S.shift.fill(0); if(amt<=0) return; const n=1+((Math.random()*3*amt)|0);
  for(let i=0;i<n;i++){ const y0=(Math.random()*S.ny)|0, h=1+((Math.random()*S.ny*.07)|0), s=Math.round((Math.random()-.5)*10*amt);
    for(let y=y0;y<Math.min(S.ny,y0+h);y++) S.shift[y]=s; } }

// ------------------------------------------------------------ 実測テンプレートから信号を作る
let TM=null;
const R_S1=.035;            // R波 → S1（心音の1音）
function tAt(arr,fs,t0,t){ const f=(t-t0)*fs; if(f<0||f>=arr.length-1) return 0; const i=f|0, a=f-i; return arr[i]*(1-a)+arr[i+1]*a; }
const gs=(x,w)=>Math.exp(-(x/w)*(x/w));
function ecgAt(B,t){ let v=0;
  for(const b of B){ const s=t-(b.t-R_S1); if(s<-.45||s>.2) continue;
    v+=.075*gs(s+.29,.055)-.16*sstep(-.19,-.035,s)*(1-sstep(-.022,-.002,s))+gs(s,.016)-.12*gs(s-.04,.013); }
  return v; }
function abpAt(B,t){ const V=TM.abpPSD, foot=TM.timing.R_to_foot;
  let k=-1; for(let i=B.length-1;i>=0;i--){ if(B[i].t-R_S1+foot<=t){k=i;break;} }
  if(k<0) return 0;
  const u=(t-(B[k].t-R_S1+foot))/B[k].p; if(u>=1) return V[V.length-1]*Math.exp(-(u-1)*6);
  const f=u*(V.length-1), i=f|0, a=f-i; return V[i]*(1-a)+V[Math.min(V.length-1,i+1)]*a; }
function abpAtReal(B,t){ const A=TM.abp, L=A.v.length/250, foot=TM.timing.R_to_foot;
  let k=-1; for(let i=B.length-1;i>=0;i--){ if(B[i].t-R_S1+foot<=t){k=i;break;} }
  if(k<0) return 0;
  const u=t-(B[k].t-R_S1+foot), P=B[k].p, Ns=A.notch*Math.pow(P/A.RR,.3);
  const m=u<Ns? u/Ns*A.notch : A.notch+(u-Ns)/Math.max(.05,P-Ns)*(L-A.notch);   // 収縮期はほぼそのまま、拡張期を伸ばす
  return m>=L? tAt(A.v,250,0,L-.005)*Math.exp(-(m-L)*4) : tAt(A.v,250,0,m); }
function bRand(b,k){ const x=Math.sin(b.t*127.1+k*311.7)*43758.5453; return x-Math.floor(x); }
function pcgAt(B,t,S2r){ let v=0;
  for(const b of B){ const g1=.85+.3*bRand(b,1), g2=.8+.4*bRand(b,2), st=1+(bRand(b,3)-.5)*.08;
    let s=(t-b.t)*st+TM.pcg.pre; if(s>=0&&s<.17) v+=tAt(TM.pcg.s1,1000,0,s)*g1;
    s=(t-(b.t+S2r*b.p))*st+TM.pcg.pre; if(s>=0&&s<.12) v+=tAt(TM.pcg.s2,1000,0,s)*1.2*g2; }
  return v; }
// マイクの音（1kHzに間引いたリング）
const MIC={buf:new Float32Array(4096),w:0,tEnd:0,on:false,peak:.05};
function micAt(t){ const back=Math.round((MIC.tEnd-t)*1000); if(back<0||back>=4000) return 0; return MIC.buf[(MIC.w-1-back+4096*4)%4096]/MIC.peak; }

// ------------------------------------------------------------ スイープ表示（左から右へ書き込み、先に消去ギャップ）
function Sweep(S,cfg){ return {S,cfg,val:new Float32Array(S.nx),lo:new Float32Array(S.nx),hi:new Float32Array(S.nx),tw:new Float64Array(S.nx).fill(-1e9),lastA:null}; }
function sample(o,c,t0,t1,fn){ const cfg=o.cfg;
  if(cfg.minmax&&fn.range){ const r=fn.range(t0,t1); o.lo[c]=r[0]; o.hi[c]=r[1]; o.val[c]=(r[0]+r[1])/2; }
  else if(cfg.minmax){ let lo=1e9,hi=-1e9; const n=Math.max(2,Math.ceil((t1-t0)*1000)+1);
    for(let i=0;i<n;i++){ const v=fn(t0+(t1-t0)*i/(n-1)); if(v<lo)lo=v; if(v>hi)hi=v; } o.lo[c]=lo; o.hi[c]=hi; o.val[c]=(lo+hi)/2; }
  else o.val[c]=fn((t0+t1)/2); o.tw[c]=t1; }
function sweepUpdate(o,t,fn){ const nx=o.S.nx, sec=o.cfg.sec, A=Math.floor(t/sec*nx);
  if(o.lastA===null){ o.lastA=A-Math.floor(nx*.85); }        // 最初は少し前から描いておく
  for(let a=Math.max(o.lastA+1,A-nx+1);a<=A;a++) sample(o,((a%nx)+nx)%nx,a/nx*sec,(a+1)/nx*sec,fn);
  o.lastA=A; return ((A%nx)+nx)%nx; }
// トリガー式（オシロスコープ）：拍ごとに左端から描き直す
function scopeUpdate(o,t,trig,fn){ const nx=o.S.nx, W=o.cfg.sec;
  if(trig!==o.trig){ o.trig=trig; o.lastC=-1; }
  const head=Math.min(nx-1,Math.floor((t-trig)/W*nx));
  for(let c=o.lastC+1;c<=head;c++) sample(o,c,trig+c/nx*W,trig+(c+1)/nx*W,fn);
  o.lastC=Math.max(o.lastC,head); return head; }
let SMOKE=null;
function smokeMul(S,amt){ if(!SMOKE||!amt) return; const nx=S.nx, ny=S.ny, b=S.buf, k=Math.max(1,Math.round(S.dot/2*2));
  for(let y=0;y<ny;y++){ const row=((y*k)&255)*256, r=y*nx; for(let x=0;x<nx;x++){ const i=r+x; if(b[i]>0) b[i]*=1+(SMOKE[row+((x*k)&255)]-1)*amt; } } }
function traceDraw(o,t,head,opt){ const S=o.S, cfg=o.cfg, nx=S.nx, ny=S.ny, gap=opt.gap||0;
  S.buf.fill(0); let py=null, hy=null;
  for(let c=0;c<nx;c++){
    const ahead=(c-head+nx)%nx; if(gap&&ahead>0&&ahead<=gap){ py=null; continue; }
    if(o.tw[c]<-1e8||(opt.clean&&c>head)){ py=null; continue; }
    const age=Math.max(0,t-o.tw[c]); let a=cfg.floor+(1-cfg.floor)*Math.exp(-age/cfg.decay);
    if(opt.taper){ const bh=(head-c+nx)%nx; if(bh<opt.taper) a*=.12+.88*sstep(0,opt.taper,bh); }   // 描いている先端は控えめに
    if(opt.endFade) a*=1-sstep(.88,1,c/nx);                                   // 右端は消えるように
    if(opt.scope&&c>head) a*=.5;                                              // 前の拍の残りはさらに薄く
    if(!opt.scope){ const x=age/cfg.sec, f=Math.min(1,Math.max(0,(x-.62)/.32)); a*=1-f*f*(3-2*f); }
    if(opt.scope&&c>head) { if(age>cfg.decay*4){py=null;continue;} }
    if(cfg.minmax){ const y0=(cfg.base-cfg.amp*o.hi[c])*ny, y1=(cfg.base-cfg.amp*o.lo[c])*ny, ym=(y0+y1)/2;
      seg(S,c,y0,y1,a,cfg.halo); if(py!==null&&c!==head+1) seg(S,c,py,ym,a*.7,0); py=ym; if(c===head) hy=ym; }
    else { const y=(cfg.base-cfg.amp*o.val[c])*ny;
      seg(S,c,py===null||c===head+1?y:py,y,a,cfg.halo);
      if(cfg.fill){ const yb=cfg.fillTo*ny; for(let yy=Math.round(y)+2;yy<yb;yy++){ const f=(yy-y)/(yb-y); add(S,c,yy,a*cfg.fill*Math.pow(1-f,1.3)*(.55+.45*(1-f))); } }
      py=y; if(c===head) hy=y; } }
  if(hy!==null&&opt.spot) blob(S,head,Math.round(hy),opt.spot,2);   // 書き込みヘッドの光
  smokeMul(S,cfg.smoke||0);
}

// ------------------------------------------------------------ 5x7のドットフォント（トラッカー用）
const G={
'0':['.###.','#...#','#..##','#.#.#','##..#','#...#','.###.'],'1':['..#..','.##..','..#..','..#..','..#..','..#..','.###.'],
'2':['.###.','#...#','....#','...#.','..#..','.#...','#####'],'3':['#####','...#.','..#..','...#.','....#','#...#','.###.'],
'4':['...#.','..##.','.#.#.','#..#.','#####','...#.','...#.'],'5':['#####','#....','####.','....#','....#','#...#','.###.'],
'6':['..##.','.#...','#....','####.','#...#','#...#','.###.'],'7':['#####','....#','...#.','..#..','.#...','.#...','.#...'],
'8':['.###.','#...#','#...#','.###.','#...#','#...#','.###.'],'9':['.###.','#...#','#...#','.####','....#','...#.','.##..'],
'A':['.###.','#...#','#...#','#####','#...#','#...#','#...#'],'B':['####.','#...#','#...#','####.','#...#','#...#','####.'],
'C':['.###.','#...#','#....','#....','#....','#...#','.###.'],'D':['###..','#..#.','#...#','#...#','#...#','#..#.','###..'],
'E':['#####','#....','#....','####.','#....','#....','#####'],'F':['#####','#....','#....','####.','#....','#....','#....'],
'G':['.###.','#...#','#....','#.###','#...#','#...#','.####'],'N':['#...#','#...#','##..#','#.#.#','#..##','#...#','#...#'],
'O':['.###.','#...#','#...#','#...#','#...#','#...#','.###.'],'Q':['.###.','#...#','#...#','#...#','#.#.#','#..#.','.##.#'],
'T':['#####','..#..','..#..','..#..','..#..','..#..','..#..'],'#':['.#.#.','.#.#.','#####','.#.#.','#####','.#.#.','.#.#.'],'S':['.####','#....','#....','.###.','....#','....#','####.'],
'Z':['#####','....#','...#.','..#..','.#...','#....','#####'],
'-':['.....','.....','.....','#####','.....','.....','.....'],'.':['.....','.....','.....','.....','.....','.....','..#..'],
' ':['.....','.....','.....','.....','.....','.....','.....']};
const GB={}; for(const k in G){ const p=[]; G[k].forEach((r,y)=>{ for(let x=0;x<5;x++) if(r[x]==='#') p.push(x,y); }); GB[k]=p; }
function text(S,x,y,str,v,vf){ for(let i=0;i<str.length;i++){ const p=GB[str[i]]; if(!p) continue; const vv=vf?vf(i,str[i]):v; if(vv<=0) continue;
  for(let j=0;j<p.length;j+=2) add(S,x+i*6+p[j],y+p[j+1],vv); } }
const hex2=n=>(n&255).toString(16).toUpperCase().padStart(2,'0');
const VOL1=[0x62,0x65,0x6D,0x76,0x5E,0x4B,0x5A,0x70], VOL2=[0x2D,0x2D,0x26,0x12,0x17,0x26,0x35,0x1F], FX=['ZT48','ZT48','ZT48','ZT4B','ZT49','ZT4B','ZT45','ZT48'];
function rowText(pr){ const beat=Math.floor(pr/4), r=pr%4, n=hex2(pr%64)+' ';
  if(r===0) return n+'C-4 01 '+hex2(VOL1[beat%8])+' '+FX[beat%8]+' E-2 02 D8';
  if(r===1) return n+'G-4 01 '+hex2(VOL2[beat%8])+' 0Q1D B-2 03 8C';
  if(r===2) return n+'--- .. .. .... OFF .. ..';
  return n+'--- .. .. .... --- .. ..'; }

// ------------------------------------------------------------ PSDの画像をテクスチャにしたパネル（メーター、スペクトル）
function TexPanel(img,m,an,dot,doty,grid,thr){ const S=Surface(m.x,m.y,m.w,m.h,dot,doty);
  const c=document.createElement('canvas'); c.width=S.nx; c.height=S.ny; const cx=c.getContext('2d'); cx.drawImage(img,0,0,S.nx,S.ny);
  const id=cx.getImageData(0,0,S.nx,S.ny).data, T=new Float32Array(S.nx*S.ny); let mx=0;
  for(let i=0;i<T.length;i++){ T[i]=(.3*id[i*4]+.59*id[i*4+1]+.11*id[i*4+2])/255*(id[i*4+3]/255); if(T[i]>mx) mx=T[i]; }
  for(let i=0;i<T.length;i++){ let v=T[i]/mx; if(thr) v=Math.max(0,v-thr)/(1-thr); T[i]=Math.min(1.25,v*1.25); }   // thr：薄い煙の点がばらつかないように
  if(grid){ // セルの溝（PSDの格子：横16px・縦9px）を残す
    const dx=m.w/S.nx, dy=m.h/S.ny;
    for(let y=0;y<S.ny;y++){ const gy=((y*dy+dy/2-grid.oy)%grid.py+grid.py)%grid.py<dy; for(let x=0;x<S.nx;x++){ const gx=((x*dx+dx/2-grid.ox)%grid.px+grid.px)%grid.px<dx; if(gx||gy) T[y*S.nx+x]*=.15; } } }
  return {S,T,an,lv:new Float32Array(an.cols.length).fill(.3),pk:new Float32Array(an.cols.length).fill(.3)}; }
function texDraw(o,lvF,pkF){ const S=o.S, T=o.T, nx=S.nx, ny=S.ny, soft=Math.max(2,ny*.035);
  for(let i=0;i<T.length;i++) S.buf[i]=T[i]*.05;            // 鳴っていない所は暗闇に沈む
  o.an.cols.forEach((c,k)=>{ const x0=Math.floor(c[0]*nx), x1=Math.min(nx,Math.ceil(c[1]*nx)), top=o.an.tops[k];
    const cut=ny*(top+(1-lvF(k))*(1-top)), pc=ny*(top+(1-pkF(k))*(1-top));
    for(let y=0;y<ny;y++){ const m=sstep(-soft,soft,y-cut), p=Math.exp(-Math.pow((y-pc)/1.6,2))*.75*(y<cut-2?1:0);
      const g=.05+.95*m+p; if(g<=.05) continue; const row=y*nx; for(let x=x0;x<x1;x++) S.buf[row+x]=T[row+x]*g; } }); }

// ------------------------------------------------------------ PSDの波形を、拍に合わせて左から右へ描き出す
// （印刷された波形と同じ位置を光がなぞるので、ARで重ねてもずれない）
const PK3=[.1527,.3912,.6192,.8577];          // PSDの動脈圧の山の位置
const R4=.7277;                              // PSDの心電図のR波の位置
function abpX(F){ const phip=Math.min(.6,(TM.timing.R_to_foot+TM.abp.peak-R_S1)/F.period);
  const u=((F.beatN%4)+4)%4+F.ph, v=u-phip, k=Math.floor(v), f=v-k;
  const p=i=>PK3[((i%4)+4)%4]+Math.floor(i/4);
  const x=p(k)+f*(p(k+1)-p(k)); return ((x%1)+1)%1; }
function ecgX(F){ const phR=1-R_S1/F.period; return (((R4+F.ph-phR)%1)+1)%1; }
function revealDraw(o,x01){ const S=o.S,T=o.T,nx=S.nx,ny=S.ny,c0=o.cfg, hc=Math.floor(x01*nx)%nx;
  for(let c=0;c<nx;c++){ const behind=((hc-c+nx)%nx)/nx;                 // 0=いま描いた所
    let b=c0.floor+(1-c0.floor)*Math.exp(-behind*c0.k);
    b*=1-sstep(c0.fade0,c0.fade1,behind);                                  // 古い所は先の消去部分へ向かって消える
    b*=c0.lead+(1-c0.lead)*sstep(0,c0.taper,behind);                       // 描いている先端は控えめに馴染ませる
    for(let y=0;y<ny;y++){ const i=y*nx+c; S.buf[i]=T[i]*b; } } }

// ------------------------------------------------------------ 音と連動する線：左から右へ書いていく。質感（にじみ、芯の明るさ、粒、色）だけ完成版に似せる
const LN={};
const lnS=(nx,cfg)=>Sweep({nx},cfg);
function off(w,h){ const c=document.createElement('canvas'); return {c,x:c.getContext('2d'),w,h,r:0}; }
// 下描きの細かさは、画面に出る大きさに合わせる（スマホで重くならないように）
function lnRes(sc){ const r=Math.round(Math.min(2,Math.max(.75,sc*1.2))*20)/20; if(LN.r===r) return; LN.r=r; for(const k of ['abp','ecg','pcg']) for(const q of [LN[k].a,LN[k].b]){ q.c.width=Math.ceil(q.w*r); q.c.height=Math.ceil(q.h*r); } }
function lnInit(im){ LN.img=im; const bc=document.createElement('canvas'); bc.width=128; bc.height=96; LN.bl={c:bc,x:bc.getContext('2d')};
  LN.abp={x:0,y:158,w:424,h:292,base:271,amp:226,sec:2.9,bloom:.45,k:lnS(424,{sec:2.9}),a:off(424,292),b:off(424,292)};
  LN.ecg={x:896,y:900,w:380,h:290,base:219,amp:170,sec:1.25,bloom:.95,k:lnS(380,{sec:1.25}),a:off(380,290),b:off(380,290)};
  LN.pcg={x:0,y:1108,w:440,h:340,base:173,amp:128,sec:.742*440/474,bloom:.9,k:lnS(440,{sec:.742*440/474,minmax:true}),a:off(440,340),b:off(440,340)}; }
function lnReset(){ for(const k of ['abp','ecg','pcg']) if(LN[k]){ const o=LN[k].k; o.lastA=null; o.trig=undefined; o.lastC=-1; o.tw.fill(-1e9); } }
// 列ごとの濃さを横のグラデにして掛ける。書いている先端で切れるように、境目に点を2つ打つ
function lnMask(q,al,cuts){ const X=q.x, g=X.createLinearGradient(0,0,q.w,0), ps=[]; for(let i=0;i<=40;i++) ps.push(i/40*q.w); for(const c of cuts) ps.push(c-.6,c+.6); ps.sort((a,b)=>a-b);
  for(const c of ps) if(c>=0&&c<=q.w) g.addColorStop(c/q.w,'rgba(0,0,0,'+Math.min(1,Math.max(0,al(c))).toFixed(3)+')'); X.globalCompositeOperation='destination-in'; X.globalAlpha=1; X.fillStyle=g; X.fillRect(0,0,q.w,q.h); X.globalCompositeOperation='source-over'; }
function lnBegin(q){ const X=q.x; X.setTransform(1,0,0,1,0,0); X.globalCompositeOperation='source-over'; X.globalAlpha=1; X.clearRect(0,0,q.c.width,q.c.height); X.setTransform(LN.r,0,0,LN.r,0,0); X.lineJoin=X.lineCap='round'; X.strokeStyle=X.fillStyle='#fff'; return X; }
function lnTint(X,im,q){ X.globalAlpha=1; X.globalCompositeOperation='source-in'; X.drawImage(im,0,0,480,360); X.globalCompositeOperation='source-over'; }
function lnPath(X,segs){ X.beginPath(); for(const s of segs) s.forEach(([x,y],i)=>i?X.lineTo(x,y):X.moveTo(x,y)); }
function lnStroke(X,ws){ for(const [w,a] of ws){ X.lineWidth=w; X.globalAlpha=a; X.stroke(); } }
const GLOW=[[20,.04],[14,.07],[9.5,.13],[6.5,.22]], CORE=[[4.2,.16],[2.8,.32],[1.5,.5]];
function lnShow(ctx,sc,L,hx,hy,hot){ const d=(q,a,m)=>{ ctx.globalCompositeOperation=m||'source-over'; ctx.globalAlpha=a; ctx.drawImage(q.c,L.x*sc,L.y*sc,L.w*sc,L.h*sc); }; d(L.a,1); d(L.b,1);
  if(L.bloom){ const q=LN.bl; q.x.clearRect(0,0,128,96); q.x.drawImage(L.b.c,0,0,128,96); d(q,L.bloom,'lighter'); } ctx.globalCompositeOperation='source-over';   // 縮めて戻したぼけを足して、線を光らせる
  if(hy!==null&&hot>0){ const r=13, x=(L.x+hx)*sc, y=(L.y+hy)*sc, g=ctx.createRadialGradient(x,y,0,x,y,r*sc); g.addColorStop(0,'rgba(255,250,232,'+(.95*hot).toFixed(3)+')'); g.addColorStop(.2,'rgba(214,224,250,'+(.5*hot).toFixed(3)+')'); g.addColorStop(1,'rgba(120,150,220,0)'); ctx.globalAlpha=1; ctx.fillStyle=g; ctx.fillRect(x-r*sc,y-r*sc,2*r*sc,2*r*sc); }   // 書いている先端の光
  ctx.globalAlpha=1; }
function lnSweep(ctx,sc,L,t,fn,opt){ const o=L.k, n=L.w, hd=sweepUpdate(o,t,fn), gap=Math.round(n*.055), fx=(t/L.sec*n%n+n)%n, segs=[[],[]];
  for(let c=0;c<n;c++){ const ah=(c-hd+n)%n; if((ah>0&&ah<=gap)||o.tw[c]<-1e8) continue; segs[c<=hd?0:1].push([c+.5,L.base-L.amp*o.val[c]]); }
  const al=c=>{ const b=((fx-c)%n+n)%n/n; return b>1-.055?0:(.55+.45*Math.exp(-b*2.4))*(1-sstep(.66,.95,b))*(opt.fill?.25+.75*sstep(0,.04,b):1)*(opt.edge?opt.edge(c):1); }, cuts=[fx,fx+gap,fx+gap-n];
  let X=lnBegin(L.a); if(opt.fill){ X.globalAlpha=opt.fill; for(const s of segs) if(s.length>1){ X.beginPath(); X.moveTo(s[0][0],L.base+9); for(const p of s) X.lineTo(p[0],p[1]); X.lineTo(s[s.length-1][0],L.base+9); X.closePath(); X.fill(); } lnTint(X,LN.img.fill,L.a);
      const g=X.createLinearGradient(0,L.base-L.amp,0,L.base+9); g.addColorStop(0,'rgba(0,0,0,1)'); g.addColorStop(.93,'rgba(0,0,0,.86)'); g.addColorStop(1,'rgba(0,0,0,0)'); X.globalCompositeOperation='destination-in'; X.fillStyle=g; X.fillRect(0,0,L.w,L.h); X.globalCompositeOperation='source-over'; }
  else { lnPath(X,segs); lnStroke(X,GLOW); lnTint(X,LN.img.glow,L.a); } lnMask(L.a,al,cuts);
  X=lnBegin(L.b); lnPath(X,segs); lnStroke(X,opt.core||CORE); lnTint(X,opt.fill?LN.img.fill:LN.img.core,L.b); if(opt.fill){ X.globalCompositeOperation='source-atop'; X.globalAlpha=.3; X.fillStyle='#f4e6da'; X.fillRect(0,0,L.w,L.h); X.globalAlpha=1; X.globalCompositeOperation='source-over'; } lnMask(L.b,al,cuts);
  lnShow(ctx,sc,L,fx,L.base-L.amp*o.val[hd],(opt.hot??.75)*(opt.edge?opt.edge(fx):1)); }
// 左上：ブラウン管の残光。光の点が線を書き、塗りは線を追いかけて下から立ち上がり、古い所から暗くなって消える。先端の前には何も残さない
function lnBeam(ctx,sc,L,t,per,fn,idle){ const n=L.w, sec=2*per, lead=.11, o=L.k, T=t+lead; o.cfg.sec=sec; const hd=idle?n-1:sweepUpdate(o,T,x=>fn(x-lead)), fx=idle?n:(T/sec%1)*n, W=sec/n, runs=[];
  const age=c=>(((fx-c)%n+n)%n)*W, val=c=>idle?fn(16*per-lead+c*W):o.tw[c]<-1e8?null:o.val[c], LIFE=sec*.8; let run=null;
  for(let c=0;c<n;c++){ const a=idle?.3:age(c), v=val(c); if(v===null||a>LIFE){ run=null; continue; } if(!run||(c===hd+1&&!idle)){ run=[]; runs.push(run); } const e=1-Math.pow(1-Math.min(1,a/.17),3); run.push([c+.5,L.base-L.amp*v,L.base-L.amp*v*e]); }
  const edge=c=>1-.88*sstep(310,422,c), life=a=>1-sstep(LIFE*.5,LIFE,a), k=(hold,tau,hot)=>c=>{ const a=idle?.25:age(c); return edge(c)*(idle?.85:(hold+(1-hold)*Math.exp(-a/tau)*hot)*life(a)); }, cuts=idle?[]:[fx];
  let X=lnBegin(L.a); X.globalAlpha=.97; for(const r of runs) if(r.length>1){ X.beginPath(); X.moveTo(r[0][0],L.base+8); for(const p of r) X.lineTo(p[0],p[2]); X.lineTo(r[r.length-1][0],L.base+8); X.closePath(); X.fill(); } lnTint(X,LN.img.fill,L.a);
  const g=X.createLinearGradient(0,L.base-L.amp,0,L.base+8); g.addColorStop(0,'rgba(0,0,0,1)'); g.addColorStop(.94,'rgba(0,0,0,.85)'); g.addColorStop(1,'rgba(0,0,0,0)'); X.globalCompositeOperation='destination-in'; X.fillStyle=g; X.fillRect(0,0,L.w,L.h); X.globalCompositeOperation='source-over'; lnMask(L.a,k(.62,.5,1),cuts);
  X=lnBegin(L.b); lnPath(X,runs); lnStroke(X,[[9,.1],[6,.2],[3.6,.34],[1.9,.4]]); lnTint(X,LN.img.fill,L.b); X.globalCompositeOperation='source-atop'; X.globalAlpha=.36; X.fillStyle='#fbeee2'; X.fillRect(0,0,L.w,L.h);
  if(!idle){ const h=X.createLinearGradient(fx-110,0,fx,0); h.addColorStop(0,'rgba(255,246,232,0)'); h.addColorStop(1,'rgba(255,248,238,1)'); X.globalAlpha=.9; X.fillStyle=h; X.fillRect(fx-110,0,110,L.h); } X.globalAlpha=1; X.globalCompositeOperation='source-over'; lnMask(L.b,k(.6,.45,1),cuts);   // 書いたばかりの線ほど白く光る
  lnShow(ctx,sc,L,fx,idle?null:L.base-L.amp*(o.val[hd]||0),.95*edge(Math.min(n,fx))); }
// 心音：1拍ごとに左端から書く。縦は鳴っている音の波形そのまま（細かい揺れは淡く、大きい波は明るく）
function lnPulse(ctx,sc,L,t,per,fn,still){ const o=L.k, n=L.w, pre=.0645, trig=Math.floor((t+pre)/per)*per-pre, hd=still?n-1:scopeUpdate(o,t,trig,fn), el=still?0:t-trig, fx=still?n:Math.min(n,el/L.sec*n), pt=[];
  for(let c=0;c<=hd;c++) pt.push(still?still[c]:[o.lo[c],o.hi[c]]);
  const md=pt.map(p=>(p[0]+p[1])/2), y=v=>L.base-L.amp*v, cr=md.map((m,c)=>{ const p=md[c-1]??m, q=md[c+1]??m, s=.5*m+.25*(p+q), e=Math.abs(pt[c][0])>Math.abs(pt[c][1])?pt[c][0]:pt[c][1], w=e*s>0&&Math.abs(m)>=Math.abs(p)&&Math.abs(m)>=Math.abs(q)?sstep(.1,.3,Math.abs(s)):0; return s*(1-w)+e*w; });
  const out=still?1:1-sstep(per*.8,per*.985,el), al=c=>c>fx?0:out*(1-sstep(n*.86,n,c))*(still?.9:.55+.45*Math.exp(-(fx-c)/n*L.sec/.28));
  let X=lnBegin(L.a); lnPath(X,[pt.flatMap((p,c)=>[[c+.25,y(p[0])],[c+.75,y(p[1])]])]); lnStroke(X,[[11,.06],[7,.1],[4.4,.15],[2.6,.22],[1.2,.2]]); lnTint(X,LN.img.glow,L.a); lnMask(L.a,al,[fx]);
  X=lnBegin(L.b); lnPath(X,[cr.map((m,c)=>[c+.5,y(m)])]); lnStroke(X,CORE); lnTint(X,LN.img.core,L.b); lnMask(L.b,al,[fx]);
  lnShow(ctx,sc,L,fx,still||fx>=n*.93?null:y(cr[hd]||0),.85); }
function lnDraw(ctx,sc,F){ const L=F.link; lnRes(sc); lnBeam(ctx,sc,LN.abp,F.t,F.period,L.abp,L.idle); lnSweep(ctx,sc,LN.ecg,F.t,L.ecg,{core:[[7,.16],[5,.3],[3.2,.42],[1.6,.3]],edge:c=>sstep(8,60,c)}); lnPulse(ctx,sc,LN.pcg,F.t,F.period,L.wave,L.still); }

// ------------------------------------------------------------ 組み立て
const P={}; let DOT=4;
window.Panels={
  _dbg:{ecgAt:(B,t)=>ecgAt(B,t),abpAt:(B,t)=>abpAt(B,t),P},
  init(tmpl,imgs,dot){ TM=tmpl; if(dot) DOT=dot;
    // 位置はPSDの枠と元のレイヤーから
    const LL=window.LAYOUT;
    if(imgs.smoke){ const c=document.createElement('canvas'); c.width=c.height=256; const x=c.getContext('2d'); x.drawImage(imgs.smoke,0,0);
      const d=x.getImageData(0,0,256,256).data; SMOKE=new Float32Array(65536); for(let i=0;i<65536;i++) SMOKE[i]=d[i*4]/255*2; }
    P.abp=Sweep(Object.assign(Surface(0,190,385,250,2),{glow:5,core:1,hw:1}),{sec:2.6,base:.88,amp:.80,floor:.3,decay:1.6,halo:.6,fill:.75,fillTo:.96,smoke:.55});
    P.ecg=Sweep(Object.assign(Surface(900,900,376,290,2),{glow:6,core:1,hw:2}),{sec:1.25,base:.755,amp:.634,floor:.3,decay:.9,halo:.6,smoke:.45});
    P.pcg=Sweep(Surface(0,1108,474,340,DOT),{sec:.46,base:.51,amp:.4,floor:0,decay:.32,halo:.45,minmax:true});
    P.pcgL=Sweep(Object.assign(Surface(0,1108,474,340,2),{glow:5,core:1,hw:1}),{sec:.46,base:.51,amp:.4,floor:.5,decay:1.1,halo:.55,smoke:.45});   // 音と連動するとき：他の線と同じ一本線
    P.trk={S:Surface(915,0,361,580,2.315,2.283)};
    const L=window.LAYOUT;
    P.met=TexPanel(imgs[6],L.meta['6'],L.an.L6,2);
    P.spc=TexPanel(imgs[7],L.meta['7'],L.an.L7,2,1.5,{px:16,py:9,ox:5,oy:5});
    P.g=0; if(imgs.ln) lnInit(imgs.ln);
  },
  reset(){ lnReset(); for(const k of ['abp','ecg','pcg','pcgL']){ const o=P[k]; o.lastA=null; o.trig=undefined; o.lastC=-1; o.tw.fill(-1e9); } },
  feedMic(td,sr,dt,t){ // マイクの生の波形を1kHzに間引いてためる
    const n=Math.min(td.length,Math.round(dt*sr)), step=sr/1000; let pk=MIC.peak*.995;
    for(let i=td.length-n;i<td.length;i+=step){ let s=0,c=0; for(let j=0;j<step&&i+j<td.length;j++){ s+=td[(i+j)|0]; c++; } const v=s/c; MIC.buf[MIC.w]=v; MIC.w=(MIC.w+1)%4096; if(Math.abs(v)>pk) pk=Math.abs(v); }
    MIC.peak=Math.max(.02,pk); MIC.tEnd=t; MIC.on=true; },
  draw(ctx,sc,F){
    // F: {t, ph, period, env, beatN, spec, beats:[{t,p}], next:{t,p}, mode, S2, mic}
    const B=F.beats.concat(F.next?[F.next]:[]), t=F.t;
    // 拍の瞬間に少しだけ荒れる
    P.g=Math.max(P.g*.8, F.ph<.04?1:0); const gl=(S,k)=>glitch(S,(P.g>.5&&Math.random()<k)?P.g:(Math.random()<.015?.4:0));
    // --- 左上：動脈圧／右：心電図（スイープ。形と質感はポスターに合わせる）
    const ln=F.link&&LN.img; if(ln) lnDraw(ctx,sc,F);
    if(!ln){ const o=P.abp, h=sweepUpdate(o,t,F.link?F.link.abp:(x=>abpAt(B,x))); traceDraw(o,t,h,{gap:Math.round(o.S.nx*.05),taper:Math.round(o.S.nx*.07)}); gl(o.S,.4); present(o.S,ctx,sc,{alpha:.62,solid:.05,gain:1.1,bloom:.22,noise:.2}); }
    if(!ln){ const o=P.ecg, h=sweepUpdate(o,t,F.link?(x=>ecgAt(B,x)*F.link.ecgGain(x)):(x=>ecgAt(B,x))); traceDraw(o,t,h,{gap:Math.round(o.S.nx*.06),taper:Math.round(o.S.nx*.08)}); gl(o.S,.4); present(o.S,ctx,sc,{alpha:.72,solid:.05,gain:1.1,bloom:.22,noise:.2}); }
    // --- 左下：心音（拍でトリガーするオシロ）。マイクのときは実際の音
    if(!ln){ const o=F.link?P.pcgL:P.pcg; o.cfg.sec=F.S2*F.period/.483; const pre=.087*o.cfg.sec; let trig=-1e9;
      for(const b of B){ if(b.t-pre<=t) trig=b.t-pre; }
      if(trig>-1e8){ const fn=F.link?F.link.wave:F.mode==='mic'&&MIC.on? (x=>micAt(x)*.9) : (x=>pcgAt(B,x,F.S2)+NOISE[(Math.floor(x*1000))&65535]*.035);
        const h=scopeUpdate(o,t,trig,fn); traceDraw(o,t,h,{scope:true,clean:!!F.link,spot:0,taper:Math.round(o.S.nx*(F.link?.05:.12)),endFade:true}); gl(o.S,F.link?.3:.6); present(o.S,ctx,sc,F.link?{alpha:.72,solid:.05,gain:1.1,bloom:.22,noise:.2}:{alpha:.72,solid:.14,bloom:.2}); } }
    // --- 右上：トラッカー（再生行を真ん中に固定し、1行ずつ送る）
    { const S=P.trk.S; S.buf.fill(0); const pitch=9, CR=13, rp=F.beatN*4+Math.floor(F.ph*4)+CR, fr=(F.ph*4)%1, top=0;   // 最初は印刷と同じ00〜1Bの並び
      for(let i=-CR;i<=27-CR;i++){ const pr=rp+i; if(pr<0) continue; const y=top+(CR+i)*pitch, r=pr%4, s=F.link&&!F.link.idle?F.link.row(pr-CR):rowText(pr);
        let base=i===0&&!(F.link&&F.link.idle)?1.15:((i<0?.42:.5)*(1-Math.min(.55,Math.abs(i)/22)));
        text(S,3,y,s,base,(ci,ch)=>{ let v=base; if(ci<2) v=base+(r===0?.22:0)-(i===0?0:.06);
          if(F.link){ if(!F.link.idle) v+=F.link.lit(pr-CR,ci); } else if(i===0&&ci>=3&&ci<6&&r<2) v+=.55*(1-fr);                // 鳴った音符が一瞬強く光る
          return v; }); }
      const yb=top+CR*pitch-1; if(!(F.link&&F.link.idle)) for(let y=yb;y<yb+pitch;y++) for(let x=0;x<S.nx;x++) add(S,x,y,.17);   // 再生行のバー（文字とぴったり重なる）
      gl(S,.35); for(let y=yb-1;y<yb+pitch+1;y++) if(y>=0&&y<S.ny) S.shift[y]=0;   // 再生行は絶対にずらさない
      present(S,ctx,sc,{alpha:.64,bloom:.18,solid:.26}); }
    // --- 右下：レベルメーター／左下：スペクトル（PSDの画像を細かいドットで）
    { const o=P.met, n=o.an.cols.length;
      for(let k=0;k<n;k++){ let v=.2+.8*F.env*(.7+.3*Math.sin(k*2.3+F.beatN*1.1));
        if(F.spec){ const b=Math.floor(2+k*3); v=Math.max(v*.6,F.spec[b]/255*1.05); }
        if(F.link) o.lv[k]=F.link.met(k); else o.lv[k]+= v>o.lv[k]? (v-o.lv[k])*.7 : (v-o.lv[k])*.12; o.pk[k]=Math.max(o.pk[k]-.006,o.lv[k]); }
      texDraw(o,k=>F.link?Math.min(1,o.lv[k]):Math.min(1,.1+o.lv[k]*.9),k=>F.link?Math.min(1,o.pk[k]):Math.min(1,.1+o.pk[k]*.9)); gl(o.S,.3); present(o.S,ctx,sc,{alpha:.46,solid:.2,bloom:.16,noise:.22}); }
    { const o=P.spc, n=o.an.cols.length;
      for(let k=0;k<n;k++){ let v=.25+.75*F.env*Math.exp(-k/n*1.1)*(.75+.25*Math.sin(k*1.7+F.beatN));
        if(F.spec){ const b=Math.floor(1+Math.pow(k/n,1.6)*60); v=Math.max(v*.7,F.spec[b]/255*1.1); }
        if(F.link) o.lv[k]=F.link.spc(k); else o.lv[k]+= v>o.lv[k]? (v-o.lv[k])*.6 : (v-o.lv[k])*.08; o.pk[k]=Math.max(o.pk[k]-.005,o.lv[k]); }
      texDraw(o,k=>F.link?Math.min(1,o.lv[k]):Math.min(1,.12+o.lv[k]*.88),k=>F.link?Math.min(1,o.pk[k]):Math.min(1,.12+o.pk[k]*.88)); gl(o.S,.3); present(o.S,ctx,sc,{alpha:.64,solid:.2,bloom:.16,noise:.22}); }
  }
};
})();
