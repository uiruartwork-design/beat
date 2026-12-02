// 心臓の変形シェーダー（ARなし版とAR版で共有）
window.HEART_GLSL={VS:`#version 300 es
precision highp float;
in vec2 aUV;
uniform sampler2D uD,uW,uO;
uniform vec2 uSize,uB,uA,uRA,uLA,uHole,uHoleR,uCam;
uniform float uPh,uAmp,uT,uZMAX,uZOFF,uDesc,uPersp;
out vec2 vUV,vHaze; out float vAct,vLight,vDens,vFace,vSpeed;
const float PI=3.14159265;
// 心室の収縮（0=拡張末期, 1=収縮末期）
float cv(float t){ t=fract(t);
  float x=clamp(t/.4,0.,1.); float sys=.5-.5*cos(PI*x);        // ゆっくり立ち上がる
  float rel=smoothstep(.38,.72,t);                               // ゆっくり戻る
  float c=sys*(1.-rel);
  c-=.05*exp(-pow((t-.9)/.045,2.));                              // 心房収縮でもう一段広がる
  return c; }
// 心房（正=収縮、負=充満して膨らむ）
float ca(float t){ t=fract(t);
  float sys=exp(-pow((t-.915)/.04,2.))+exp(-pow((t+1.-.915)/.04,2.));
  float fill=pow(max(sin(PI*clamp((t-.03)/.5,0.,1.)),0.),1.5);
  return sys-.55*fill; }
// 動脈の脈（拍出で膨らみ、S2のあたりで小さく跳ね返る）
float gp(float x){ return (1.-exp(-x/.035))*exp(-x/.22)/.63+.15*exp(-pow((x-.37)/.03,2.)); }
vec3 disp(vec2 P,float z,vec3 W,float ven,vec2 voff,float delay,float ph){
  vec2 ax=uA-uB; float ln=length(ax); vec2 u=ax/ln;
  float s=dot(P-uB,u)/ln, sc=clamp(s,0.,1.);
  vec3 rv=vec3(P-(uB+u*s*ln),z);
  float c=cv(ph-.07*(1.-sc));                     // 心尖から心基部へ遅れて収縮
  vec3 dV=-.085*c*rv;                              // 長軸に向かって縮む
  dV.xy+=u*c*uDesc*pow(1.-sc,1.2);                        // 心基部が心尖側へ下がる
  float th=c*(-.09*(1.-sc)+.14*sc);                // ねじれ（心基部と心尖で逆回り）
  dV+=th*cross(vec3(u,0.),rv);
  dV.z+=c*14.*sc;                                  // 心尖が前に押し出る
  float a=ca(ph), cb=cv(ph);
  vec2 ac=mix(uRA,uLA,smoothstep(560.,760.,P.x));
  vec3 dA=-.08*a*vec3(P-ac,z+10.);
  dA.xy+=u*cb*uDesc*.6;                            // 房室弁輪に引っぱられる
  float gv=gp(fract(ph-.04-delay*.07));
  vec3 dR=vec3(voff*.075*gv,6.*gv);                // 動脈が脈で太る（根元から先へ遅れて）
  dR.xy+=u*cb*uDesc*.55*pow(1.-delay,2.);
  vec3 dN=vec3(voff*.05*max(a,0.),0.);
  dN.xy+=u*cb*uDesc*.4*(1.-delay);
  vec3 d=W.x*dV+W.y*dA+W.z*dR+ven*dN;
  vec2 hq=(P-uHole)/uHoleR; float cav=exp(-1.2*dot(hq,hq));
  d.xy+=-.16*cv(ph-.02)*cav*(P-uHole);             // 空洞（心腔）が縮む
  return d*uAmp; }
vec3 W3; float VEN; vec2 VOFF; float DLY;
float zAt(vec2 uv){ vec3 D=texture(uD,uv).rgb; return (D.r*255.*256.+D.g*255.)/65535.*(uZMAX+uZOFF)-uZOFF; }
void fetchAt(vec2 uv){ vec3 D=texture(uD,uv).rgb, O=texture(uO,uv).rgb; W3=texture(uW,uv).rgb; DLY=D.b; VOFF=(O.rg-.5)*320.; float vl=length(VOFF); if(vl>90.) VOFF*=90./vl; VEN=O.b; }
vec3 defP(vec2 uv,float zs,float ph,out vec3 dd){
  vec2 P=uv*uSize; float z=zAt(uv); fetchAt(uv);
  vec3 d=disp(P,z*zs,W3,VEN,VOFF,DLY,ph);
  float cov=clamp(W3.x+W3.y+W3.z+VEN,0.,1.);
  d.xy+=vec2(.6,2.4)*sin(uT*1.37)*cov;               // 呼吸のゆるい揺れ
  dd=d;
  return vec3(P+d.xy+(P-uCam)*(d.z*uPersp),z+d.z); }
void main(){
  vUV=aUV; vec2 P=aUV*uSize; float z=zAt(aUV);
  vec3 d,dh,t1,t2;
  vec3 p0=defP(aUV,1.,uPh,d);
  defP(aUV,.4,uPh,dh);
  vec3 dp; defP(aUV,1.,uPh-.012,dp); vSpeed=clamp(length(d.xy-dp.xy)/1.5,0.,1.);                                   // 奥の煙は動きが違う（視差）
  vec2 e=vec2(8.)/uSize;
  vec3 px=defP(aUV+vec2(e.x,0.),1.,uPh,t1), py=defP(aUV+vec2(0.,e.y),1.,uPh,t2);
  vec3 r0=vec3(P,z), rx=vec3(P+vec2(8.,0.),zAt(aUV+vec2(e.x,0.))), ry=vec3(P+vec2(0.,8.),zAt(aUV+vec2(0.,e.y)));
  vec3 nD=normalize(cross(px-p0,py-p0)); if(nD.z<0.) nD=-nD;
  vec3 nR=normalize(cross(rx-r0,ry-r0)); if(nR.z<0.) nR=-nR;
  vec3 Ld=normalize(vec3(-.45,-.55,.7));
  vLight=mix(1.,(.3+.7*max(dot(nD,Ld),0.))/(.3+.7*max(dot(nR,Ld),0.)),smoothstep(.25,.6,nR.z));
  vec2 ax_=px.xy-p0.xy, ay_=py.xy-p0.xy;
  vDens=abs(64.)/max(abs(ax_.x*ay_.y-ax_.y*ay_.x),1.);   // 面積が縮むと密になる
  vFace=nD.z;
  vHaze=(P+d.xy-dh.xy)/uSize;
  // 心尖から心基部へ表面を走る興奮の波 ＋ 血管を上っていく脈
  fetchAt(aUV);
  vec2 ax=uA-uB; float s=clamp(dot(P-uB,ax/length(ax))/length(ax),0.,1.);
  float ph=uPh, sf=1.-ph/.26;
  float band=exp(-pow((s-sf)/.12,2.))*smoothstep(0.,.04,ph)*(1.-smoothstep(.2,.32,ph));
  float pw=fract(ph-.04)-DLY*.09-.02; float pulse=exp(-pow(pw/.03,2.));
  vAct=(band*W3.x*.22+pulse*W3.z*.18)*uAmp;
  gl_Position=vec4(p0.x/uSize.x*2.-1.,1.-p0.y/uSize.y*2.,-p0.z/1200.,1.);
}`,
FS:`#version 300 es
precision highp float;
in vec2 vUV,vHaze; in float vAct,vLight,vDens,vFace,vSpeed;
uniform sampler2D uC,uH; uniform float uLight,uT; uniform vec2 uSize;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
out vec4 o;
void main(){
  vec3 img=texture(uC,vUV).rgb, hz0=texture(uH,vUV).rgb, hz=texture(uH,vHaze).rgb;
  vec3 col=max(hz+(img-hz0),0.);                   // 手前の粒と奥の煙を別々に動かして合成
  float lum=dot(col,vec3(.2126,.7152,.0722));
  col*=mix(1.,clamp(vLight,.6,1.5),uLight)*(vDens>1.?pow(min(vDens,1.8),.55):mix(1.,vDens,.3));
  col*=1.+vAct*pow(max(vFace,0.),1.5)*smoothstep(.03,.25,lum)*(1.-.8*smoothstep(.42,.85,lum));
  // エコーのスペックルは組織が動くとちらつく
  float gr=hash(floor(vUV*uSize*.5)+floor(uT*12.))-.5;
  col*=1.+gr*(.02+.06*vSpeed)*smoothstep(.06,.4,lum);
  o=vec4(col,1.);
}`};
