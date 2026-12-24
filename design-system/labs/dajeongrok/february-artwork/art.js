/* 다정록 2월 작품 연구 엔진 v2 — 모든 표시는 일기 글자다. 운영 앱에 연결되지 않은 실험. */
{
/* ───────── 가상 일기 (실제 이용자 기록 아님) ───────── */
const DIARY=[
'이월의 첫날. 창문을 열었더니 찬 공기 사이로 햇볕이 조금 길어져 있었다. 겨울 내내 미뤄 둔 화분 분갈이를 드디어 했다. 손톱 밑에 흙이 꼈지만 작은 것을 돌본 하루가 마음에 들었다.',
'퇴근길에 할머니께 전화를 드렸다. 별일 없다고 하시면서도 목소리가 금세 밝아지셨다. 바쁘다는 말 대신 먼저 안부를 물은 나를 칭찬한다.',
'회의에서 모르는 것을 모른다고 말했다. 부끄러울 줄 알았는데 옆자리 동료도 사실은 궁금했다고 웃었다. 솔직하게 물어본 용기 덕분에 모두가 편해졌다.',
'점심을 천천히 먹었다. 늘 화면을 보며 먹다가 오늘은 창가에 앉아 국이 식는 소리까지 들을 만큼 여유를 부렸다. 나를 위해 시간을 떼어 둔 일이 좋았다.',
'친구가 보낸 오래된 사진 한 장에 한참 웃었다. 잊은 줄 알았던 여름 바다가 그대로 떠올랐다. 고맙다는 말을 미루지 않고 바로 답장했다.',
'가족들과 만두를 빚었다. 내 만두는 자꾸 옆구리가 터졌지만 동생이 그게 제일 맛있다고 했다. 서툴러도 끝까지 앉아 함께 빚은 저녁이 따뜻했다.',
'연휴 마지막 날이라 마음이 가라앉았는데 억지로 기운 내지 않고 이불 속에서 책을 읽었다. 쉬고 싶은 만큼 쉬어 준 것도 잘한 일이다.',
'지하철에서 자리를 양보했다. 내리실 때 사탕 하나를 쥐여 주셨다. 주머니 속 사탕을 만질 때마다 하루가 조금씩 달콤해졌다.',
'어려운 메일에 답을 보냈다. 세 번 고쳐 쓰고 나서야 하고 싶은 말이 또렷해졌다. 피하지 않고 내 생각을 다정하게 전한 내가 자랑스럽다.',
'비가 와서 산책 대신 집에서 스트레칭을 했다. 계획이 틀어졌다고 하루를 포기하지 않았다. 작게라도 이어 간 것이 오늘의 칭찬이다.',
'동생이 시험을 망쳤다고 울먹였다. 조언하고 싶은 말을 꾹 참고 옆에서 귤을 까 주었다. 듣기만 한 저녁이었는데 고맙다는 말을 들었다.',
'초콜릿을 사다가 나에게도 하나 골라 주었다. 카드에 올해도 잘 부탁한다고 적었다. 남에게 하듯 나에게도 다정했다.',
'오래 미룬 병원 검진을 다녀왔다. 겁이 났지만 예약하고 가고 기다리는 일을 모두 혼자 해냈다. 돌아오는 길에 꽃집 앞에서 한참 서 있었다.',
'동료의 실수를 조용히 도와 고쳤다. 나도 누군가의 배려로 여기까지 왔다는 생각이 들었다. 받은 마음을 잊지 않고 건넨 하루였다.',
'보름의 기록을 처음부터 다시 읽었다. 작은 날들이 모여 이렇게 많은 다정함이 되었다. 잊지 않으려고 적은 문장이 오히려 나를 기억해 주고 있었다. 오늘의 나에게 고맙다.',
'새벽에 눈이 떠져 따뜻한 물을 마셨다. 고요가 좋았다.','버스를 놓쳤지만 걸으며 노래를 들었다. 괜찮은 아침이었다.','서랍을 정리하다 옛 편지를 찾았다. 소중히 다시 접어 두었다.',
'거절을 잘했다. 미안해하지 않고 부드럽게 말했다.','엄마가 좋아하는 노래를 같이 들었다. 오래 기억하고 싶다.','실수한 나를 다그치지 않았다. 다시 하면 된다고 말해 주었다.',
'매화가 핀 것을 보았다. 봄이 가까이 왔다.','도시락을 쌌다. 계란말이가 예쁘게 말렸다.','먼저 사과했다. 마음이 한결 가벼웠다.',
'모르는 길로 퇴근했다. 새로운 빵집을 찾았다.','운동을 십 분만 했다. 십 분이라도 한 내가 좋다.','친구의 좋은 소식을 진심으로 축하했다.','이월의 마지막 날. 한 달 동안 피운 꽃을 오래 바라보았다.'];
const GOAL=15,W=720,TAU=Math.PI*2,rad=d=>d*Math.PI/180;
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t,smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const hash=(a,b=0)=>{const n=Math.sin(a*127.1+b*311.7+19.3)*43758.5453;return n-Math.floor(n)};
const seg=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter('ko',{granularity:'grapheme'}):null;
function letters(body){const out=[];let o=0;for(const g of seg?Array.from(seg.segment(body),s=>s.segment):Array.from(body)){if(/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(g))out.push({g,o});o+=g.length}return out}

/* ───────── 구성: 숫자는 720 좌표. st = 열리는 날 ───────── */
const COMPS={
 /* optical: 작품 전체를 옮기는 착시 보정(720 좌표). 외곽 상자의 중심과 밝기 무게중심의 중간이 화면 가운데에 오게 한다. */
 F:{name:'물망초',optical:[-29,0],
  stems:[{st:1,p:[478,712,496,632,484,566,450,500],w:3},{st:3,p:[450,500,424,448,400,410,372,372],w:3},{st:1,p:[484,602,520,570,556,556,590,540],w:1},
   {st:3,p:[456,512,486,484,504,456,512,410],w:2},{st:5,p:[424,452,446,400,456,340,452,268],w:2},{st:7,p:[384,390,372,320,352,250,338,170],w:2},{st:8,p:[372,374,310,330,250,290,206,232],w:2},{st:10,p:[400,412,320,420,240,420,176,384],w:2},
   {st:6,p:[440,470,520,360,556,250,590,190],w:2},{st:6,p:[590,190,622,136,676,150,668,206],w:1},{st:4,p:[404,420,330,470,280,490,236,500],w:1},{st:11,p:[402,414,388,384,362,352,332,322],w:2}],
  leaves:[{st:2,p:[484,660,556,640,636,600,690,520],w:40},{st:4,p:[484,662,394,664,292,622,206,536],w:44},{st:7,p:[470,548,440,556,400,552,366,530],w:15}],
  buds:[{st:1,x:606,y:533,a:-24,r:21,open:.5},{st:4,x:222,y:503,a:172,r:17,open:.25},
   {st:6,x:572,y:182,a:-150,r:19,open:.7},{st:6,x:607,y:205,a:38,r:17,open:.45},{st:6,x:601,y:146,a:-122,r:15,open:.3},{st:9,x:642,y:136,a:-82,r:14,open:.15},{st:9,x:679,y:152,a:-30,r:12,open:0},{st:9,x:683,y:188,a:22,r:11,open:0},{st:9,x:664,y:218,a:100,r:10,open:0}],
  flowers:[{x:176,y:352,R:80,st:10,az:190,ti:40,sp:14},{x:334,y:142,R:90,st:7,az:-95,ti:36,sp:-14},{x:204,y:214,R:88,st:8,az:215,ti:30,sp:34},{x:520,y:382,R:84,st:3,az:25,ti:40,sp:-22},{x:462,y:238,R:102,st:5,az:-35,ti:26,sp:8},{x:326,y:312,R:134,st:11,az:150,ti:12,sp:-92,
   /* 11~15일째: 다섯 장이 함께 벌어진다. R 크기 · z 글자 · off 꽃잎이 중심에서 나온 정도(작을수록 오므림) · ti 기울기 · eye 노란 눈이 보이는 단계 */
   bloom:{R:[66,86,105,121,134],z:[9.4,10,10.6,11.2,11.6],off:[.36,.45,.53,.575,.595],ti:[46,36,26,18,12],eye:2}}]},
 };
/* 달토끼 시안: 같은 달, 다른 토끼 */
for(const [k,name] of [['1','서서 찧는 토끼'],['2','앉아서 찧는 토끼']])COMPS['M'+k]={name,rab:k,moon:{x:360,y:322,R:252},stems:[],leaves:[],buds:[],flowers:[]};
const PALS={
 sky:{name:'맑은 하늘',edge:'#D3E9FF',mid:'#8ABFFF',deep:'#4C82F2',rim:'#D9ECFF',throat:'#FFFFFF',eye:'#FFD93D',core:'#E8932A',bud:'#E3A5DC',young:'#EDB8E0',stem:'#A3D07F',leaf:'#4F9A66',vein:'#B9DE97',wash:.5},
 paper:{name:'옅은 수채',edge:'#EAF3FF',mid:'#BCD8FB',deep:'#7FA6E6',rim:'#8DB9F6',throat:'#FFFFFF',eye:'#FFE27A',core:'#D9A048',bud:'#EBC6E8',young:'#F3D3E9',stem:'#C2DCA8',leaf:'#82B58A',vein:'#D8E9C4',wash:.85},
 moon:{name:'달빛',edge:'#FFF3D2',mid:'#FFD98F',deep:'#D79A5B',rim:'#FFF8E6',throat:'#FFFFFF',eye:'#FFFFFF',core:'#FFFFFF',bud:'#C9BFE6',young:'#E9DDFF',stem:'#B9B0DA',leaf:'#8E84B8',vein:'#D9D2F2',wash:.6}
};
for(const p of Object.values(PALS))for(const k in p)if(typeof p[k]==='string'&&p[k][0]==='#'){const h=parseInt(p[k].slice(1),16);p[k]=[h>>16,h>>8&255,h&255].map(v=>v/255)}

/* ───────── 형태 → 글자 자리 ───────── */
const bez=(p,t)=>{const m=1-t,a=m*m*m,b=3*m*m*t,c=3*m*t*t,d=t*t*t;return[a*p[0]+b*p[2]+c*p[4]+d*p[6],a*p[1]+b*p[3]+c*p[5]+d*p[7]]};
/** 점열을 일정 간격으로 걸으며 자리를 놓는다. 글자는 늘 바로 서고, 뒤집히는 곳에서 줄을 끊어 읽는 방향을 맞춘다. */
function walk(pts,closed,size,space,make){
 if(closed)pts=[...pts,pts[0]];const L=[0];for(let i=1;i<pts.length;i++)L.push(L[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
 const len=L[L.length-1],n=closed?Math.max(3,Math.round(len/(size*space))):Math.max(1,Math.floor(len/(size*space))),out=[];let k=1;
 for(let i=0;i<n;i++){const d=(i+.5)*len/n;while(L[k]<d)k++;const u=(d-L[k-1])/(L[k]-L[k-1]||1),a=pts[k-1],b=pts[k];
  const j=Math.max(0,k-2),m=Math.min(pts.length-1,k+1);let r=Math.atan2(pts[m][1]-pts[j][1],pts[m][0]-pts[j][0]),flip=Math.cos(r)<-.02;if(flip)r+=Math.PI;
  out.push(make({x:mix(a[0],b[0],u),y:mix(a[1],b[1],u),rot:r,flip,t:(i+.5)/n,size}))}
 const runs=[];let run=[];for(const s of out){if(run.length&&s.flip!==run[0].flip){runs.push(run);run=[]}run.push(s)}runs.push(run);
 return runs.flatMap(r=>r[0]?.flip?r.reverse():r)}
const jit=(F,k,j)=>hash(F.x+k*7,F.y+j)*2-1;
/** 꽃잎 하나의 윤곽: 넓고 둥글며 끝이 살짝 파인다. 장마다 폭과 길이가 조금씩 다르다. */
function petal(F,k){const th=F.sr+k*TAU/5+.05*jit(F,k,1),L=1+.045*jit(F,k,2),B=.475*(1+.05*jit(F,k,3)),c=Math.cos(th),s=Math.sin(th);
 return{th,B,at:(f,q=1)=>{const r=(F.off??.595)+(.395*L*Math.cos(f)-.035*Math.exp(-(((f>Math.PI?f-TAU:f)/.3)**2)))*q,t=B*q*Math.sin(f)*(1+.36*Math.cos(f));return[(r*c-t*s)*F.R,(r*s+t*c)*F.R]}}}
const ring=(P,q,n=48)=>Array.from({length:n},(_,i)=>P.at(i/n*TAU,q));
const inside=(p,x,y)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){if(p[i][1]>y!==p[j][1]>y&&x<(p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c}return c};
const near=(p,x,y)=>{let d=1e9;for(const q of p)d=Math.min(d,Math.hypot(q[0]-x,q[1]-y));return d};
const noise=(x,y)=>.5*Math.sin(x*.05+1.3*Math.sin(y*.031))+.5*Math.sin(y*.043+1.7*Math.sin(x*.027+2));
/** 꽃 평면 → 화면. 기울기(ti)와 바라보는 쪽(az)에 따라 눌리고, 꽃잎 끝은 앞으로 말린다. */
function project(F,u,v,ti,az,cup){const c=Math.cos(az),s=Math.sin(az),a=u*c+v*s,b=-u*s+v*c,w=cup*(u*u+v*v)/F.R,A=a*Math.cos(ti)+w*Math.sin(ti);return[A*c-b*s,A*s+b*c]}

/** 가장 싼 짝짓기(헝가리안): 행 n ≤ 열 m, 행마다 고른 열을 돌려준다 */
function pair(n,m,cost){const u=Array(n+1).fill(0),v=Array(m+1).fill(0),p=Array(m+1).fill(0),way=Array(m+1).fill(0);
 for(let i=1;i<=n;i++){p[0]=i;let j0=0;const lo=Array(m+1).fill(1e18),used=Array(m+1).fill(false);
  do{used[j0]=true;const i0=p[j0];let d=1e18,j1=0;for(let j=1;j<=m;j++)if(!used[j]){const c=cost(i0-1,j-1)-u[i0]-v[j];if(c<lo[j]){lo[j]=c;way[j]=j0}if(lo[j]<d){d=lo[j];j1=j}}
   for(let j=0;j<=m;j++)if(used[j]){u[p[j]]+=d;v[j]-=d}else lo[j]-=d;j0=j1}while(p[j0]);
  do{const j1=way[j0];p[j0]=p[j1];j0=j1}while(j0)}
 const out=Array(n);for(let j=1;j<=m;j++)if(p[j])out[p[j]-1]=j-1;return out}
/** 오므린 봉오리에서 활짝 핀 꽃까지, 단계마다 온전한 꽃을 그린다. 앞 단계의 글자는 다음 단계의 가장 가까운 자리로 옮겨 가고, 그날의 새 글자가 사이를 채운다.
    out: 마지막 단계의 글자들. st = 그 글자를 쓰는 날, way = 단계별 자리(쓰기 전 단계는 null) */
function bloom(F,letter){const B=F.bloom,last=B.R.length-1,lays=B.R.map((R,d)=>{const G={...F,R,off:B.off[d],z:B.z[d]};G.P=[0,1,2,3,4].map(k=>petal(G,k));G.poly=G.P.map(P=>ring(P,1));F.days[d]=G;return[0,1,2,3,4].map(k=>letter(G,k).filter(s=>!s.ucov))});
 return[0,1,2,3,4].flatMap(k=>{const L=lays.map(l=>l[k]);let on=L[last].map(s=>Object.assign(s,{way:Array(last+1).fill(null)}));for(const s of on)s.way[last]=[s.x,s.y,s.rot,s.size];
  for(let d=last-1;d>=0;d--){const a=L[d],q=B.R[d],w=B.R[d+1];if(a.length>on.length)throw Error('bloom: stage '+d+' has more letters than the next');
   const to=pair(a.length,on.length,(i,j)=>{const s=a[i],t=on[j],p=t.way[d+1],tu=Math.abs(Math.sin((s.rot-p[2])/2));return Math.hypot(s.x/q-p[0]/w,s.y/q-p[1]/w)**2+(!s.lv===!t.lv?0:.12)+.10*tu*tu});
   to.forEach((j,i)=>{const s=a[i];on[j].way[d]=[s.x,s.y,s.rot,s.size]});on=to.map(j=>on[j])}
  for(const s of L[last])s.st=F.st+s.way.findIndex(Boolean);return L[last]})}

function build(id){
 const C=COMPS[id],S=[],add=(list,x)=>{for(const s of list)S.push(Object.assign(s,x))};let line=0;
 const offs=(pts,o)=>pts.map((p,i)=>{const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return[p[0]-(b[1]-a[1])/l*o,p[1]+(b[0]-a[0])/l*o]});
 for(const e of C.stems){const pts=Array.from({length:41},(_,i)=>bez(e.p,i/40)),z=e.w>2?11:e.w>1?9.2:7.6;
  add(walk(pts,0,z,.92,s=>s),{k:'stem',st:e.st,a:.95,line:++line,bold:1,main:1});
  if(e.w>1)for(const o of e.w>2?[-8.8,8.8]:[7])add(walk(offs(pts,o),0,z*.72,1.04,s=>s),{k:'stem',st:e.st,a:.62,line:++line,path:offs(pts,o),lit:o<0?1:0})}
 // 잎: 윤곽 + 가운데 잎맥 + 양쪽으로 갈라지는 곁맥. 빛을 받는 위쪽 반이 밝다.
 for(const e of C.leaves){const h=t=>e.w*Math.pow(Math.sin(Math.PI*Math.pow(t,.82)),.9),fr=t=>{const p=bez(e.p,t),b=bez(e.p,Math.min(1,t+.01)),a=bez(e.p,Math.max(0,t-.01)),l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return{p,t:[(b[0]-a[0])/l,(b[1]-a[1])/l]}};
  const side=(g,q=1,n=34)=>Array.from({length:n},(_,i)=>{const t=.03+i/(n-1)*.96,{p,t:d}=fr(t);return[p[0]-d[1]*g*h(t)*q,p[1]+d[0]*g*h(t)*q]}),x={k:'leaf',st:e.st},big=e.w>25,z=big?9.8:7.2;
  const up=fr(.5).t[0]>0?-1:1;
  for(const g of[-1,1])add(walk(side(g),0,z,.92,s=>s),{...x,a:1,line:++line,bold:1,lit:g===up?1:0});
  add(walk(side(0).slice(0,big?31:26),0,z*.84,.96,s=>s),{...x,a:.95,line:++line,vein:1});
  if(big)for(const g of[-1,1])for(let i=0;i<13;i++){const t0=.1+i*.062,t1=Math.min(.985,t0+.11),A=fr(t0),B=fr(t1),q=h(t1)*.80,a=[A.p[0]-A.t[1]*g*8,A.p[1]+A.t[0]*g*8],b=[B.p[0]-B.t[1]*g*q,B.p[1]+B.t[0]*g*q];
   if(q<13)continue;const m=[(a[0]+b[0])/2+A.t[0]*4,(a[1]+b[1])/2+A.t[1]*4];add(walk([a,m,b],0,z*.7,1.02,s=>s),{...x,a:.72,line:++line,rib:1,lit:g===up?1:0})}}
 // 꽃봉오리: 초록 받침에서 분홍 꽃잎이 말려 나온다. open이 클수록 벌어져 푸른빛이 돈다.
 for(const e of C.buds){const a=rad(e.a),lens=(ang,len,w,o)=>Array.from({length:26},(_,i)=>{const f=i/26*TAU,u=o+len*(.5+.5*Math.cos(f)),v=w*Math.sin(f)*(1-.18*Math.cos(f)),c=Math.cos(a+ang),s=Math.sin(a+ang);return[e.x+u*c-v*s,e.y+u*s+v*c]});
  const r=e.r,o=-r*.9,parts=[];if(e.open>.2)parts.push([lens(-.42*e.open-.18,r*2.05,r*.55,o),0],[lens(.42*e.open+.18,r*2.05,r*.55,o),0]);parts.push([lens(0,r*2.15,r*.62,o),1],[lens(0,r*1.0,r*.60,o-r*.12),2]);
  const base={k:'bud',st:e.st,bx:e.x,by:e.y,open:e.open},z=clamp(r*.42,4.6,7.8);
  parts.forEach(([p,ly],i)=>{const g=walk(p,1,z*(ly===2?.92:1),.92,s=>s).filter(s=>!parts.slice(i+1).some(([q])=>inside(q,s.x,s.y)));add(g,{...base,a:1,line:++line,bold:1,ly});
   if(ly===2&&r>8)S.push({...base,x:e.x+(o+r*.38)*Math.cos(a),y:e.y+(o+r*.38)*Math.sin(a),rot:0,size:z*1.05,t:.5,a:.9,line:++line,ly});
   if(ly===1&&r>12){const m=Array.from({length:8},(_,j)=>{const u=o+r*(1.02+j/7*.85);return[e.x+u*Math.cos(a),e.y+u*Math.sin(a)]});add(walk(m,0,z*.86,1,s=>s),{...base,a:.85,line:++line,ly})}})}
 C.flowers.forEach((F,fi)=>{F.i=fi;F.sr=rad(F.sp);F.tr=rad(F.ti);F.ar=rad(F.az);F.P=[0,1,2,3,4].map(k=>petal(F,k));F.poly=F.P.map(P=>ring(P,1));const z=clamp(F.R*.095,7,11.6);
  const letter=(F,k)=>{const P=F.P[k],over=F.poly[(k+1)%5],half=P.B*F.R,part=[],z=F.z;
   part.push(...walk(ring(P,1-z*.5/half),1,z,.9,s=>s).map(s=>Object.assign(s,{lv:0,bold:1,a:1,line:line+1})));line++;
   const sz=z*.86,poly=ring(P,1-z*1.36/half),c=Math.cos(P.th),n=Math.sin(P.th);let lv=1;
   for(let ro=.985-z*1.5/F.R;ro>(F.bloom?.12:.25);ro-=sz*1.02/F.R,lv++){const pt=a=>[ro*F.R*Math.cos(P.th+a),ro*F.R*Math.sin(P.th+a)];let lo=0,hi=0;while(lo>-.75&&inside(poly,...pt(lo-.012)))lo-=.012;while(hi<.75&&inside(poly,...pt(hi+.012)))hi+=.012;
    if((hi-lo)*ro*F.R<sz*.8)continue;part.push(...walk(Array.from({length:17},(_,i)=>pt(lo+(hi-lo)*i/16)),0,sz,.98,s=>s).map(s=>Object.assign(s,{lv,bold:1,a:.94,line:line+1})));line++}
   for(const s of part){if(s.lv>=0&&inside(over,s.x,s.y))s.ucov=F.st;
    const along=(s.x*c+s.y*n)/F.R,acr=(-s.x*n+s.y*c)/half,d=near(over,s.x,s.y);
    s.sh=s.ucov?0:.55*(1-smooth(d/(F.R*.17)));const u=clamp((along-.58)/.4,-1,1)*.75;s.nx=u*c-acr*.85*n;s.ny=u*n+acr*.85*c;s.ns=noise(s.x+F.x,s.y+F.y);Object.assign(s,{k:'petal',st:F.st,f:fi,pe:k})}
   return part};
  F.z=z;F.days=[F];S.push(...(F.bloom?bloom(F,letter):[0,1,2,3,4].flatMap(k=>letter(F,k))));for(const[d,G]of F.days.entries())G.tr=rad(F.bloom?F.bloom.ti[d]:F.ti);
  const st=F.st+(F.bloom?F.bloom.eye:0),r=.15*F.R,ez=F.R*.086;
  add(walk(Array.from({length:50},(_,i)=>{const f=i/50*TAU,q=r*(1+.10*Math.cos(5*(f-F.sr)));return[q*Math.cos(f),q*Math.sin(f)]}),1,ez,.88,s=>s),{k:'eye',st,a:1,line:++line,f:fi,bold:1});
  S.push({x:0,y:0,rot:0,size:F.R*.125,t:0,k:'core',st,a:1,line:++line,f:fi,bold:1})});
 if(C.moon)moon(C.moon,S,RABS[C.rab]);
 // 앞 꽃이 피면 그 뒤의 글자는 물러난다: 겹쳐서 읽히지 않는 글자를 남기지 않는다.
 S.forEach((s,i)=>{s.id=i;const F=s.f==null?null:C.flowers[s.f],p=F?project(F,s.x,s.y,F.tr,F.ar,.16):[s.x,s.y];s.wx=(F?F.x:0)+p[0];s.wy=(F?F.y:0)+p[1];s.cov=s.ucov||99;s.shade=0;
  for(const Z of C.flowers){if(F&&Z.i<=F.i)continue;Z.days.forEach((G,day)=>{const dx=s.wx-Z.x,dy=s.wy-Z.y;if(dx*dx+dy*dy>G.R*G.R*1.9)return;const c=Math.cos(Z.ar),n=Math.sin(Z.ar),a=(dx*c+dy*n)/Math.cos(G.tr),b=-dx*n+dy*c,u=a*c-b*n,v=a*n+b*c,pad=1+(s.size*.4+1.5)/G.R;
   if(G.poly.some(p=>inside(p,u/pad,v/pad))||Math.hypot(u,v)<G.R*(s.k==='stem'&&!Z.bloom?1.02:.4))s.cov=Math.min(s.cov,Z.st+day);
   if(F&&s.cov===99&&day===Z.days.length-1){const d=Math.min(...G.poly.map(p=>near(p,u,v)));const q=.5*(1-smooth(d/(G.R*.2)));if(q>s.shade){s.shade=q;s.shs=Z.st+(Z.bloom?3:0)}}})}});
 const stem=S.filter(s=>s.k==='stem'),edge=S.filter(s=>s.k==='leaf'&&s.bold);
 const keep=S.filter(s=>!(s.k==='leaf'&&stem.some(q=>Math.hypot(q.x-s.x,q.y-s.y)<(q.size+s.size)*.5))&&!(s.rib&&edge.some(q=>Math.hypot(q.x-s.x,q.y-s.y)<(q.size+s.size)*.5))&&!(s.k==='stem'&&C.buds.some(b=>Math.hypot(b.x-Math.cos(rad(b.a))*b.r*.2-s.x,b.y-Math.sin(rad(b.a))*b.r*.2-s.y)<b.r*.98)));
 const done=[],S1=keep.filter(s=>{if(s.k!=='stem')return true;if(done.some(q=>q.line!==s.line&&Math.hypot(q.wx-s.wx,q.wy-s.wy)<(q.size+s.size)*.42))return false;done.push(s);return true});
 // 다른 글자에 가려 두세 자만 남는 줄기 토막은 보이지 않게 한다
 const S2=[],by=new Map();for(const s of S1){if(s.k!=='stem'){S2.push(s);continue}by.has(s.line)||by.set(s.line,[]);by.get(s.line).push(s)}
 for(const O of by.values()){const L=[...O].sort((a,b)=>a.t-b.t),gap=L.length>1?Math.min(...L.slice(1).map((s,i)=>s.t-L[i].t)):1;
  /* 벌어지는 꽃 옆에 줄기 글자가 서너 개만 남지 않게, 단계마다 짧은 토막을 함께 숨긴다 */
  for(const Z of C.flowers)if(Z.bloom)Z.days.forEach((_,d)=>{const day=Z.st+d;let run=[],hid=false;const end=n=>{if(run.length<4&&(hid||n))for(const s of run){s.cov=day;s.hide=Math.min(s.hide||99,day)}run=[];hid=n};
   L.forEach((s,i)=>{if(s.cov<=day){end(true);return}if(i&&s.t-L[i-1].t>gap*1.6)end(false);run.push(s)});end(false)});
  let run=[];const end=()=>{if(run.length<4)for(const s of run){s.cov=Math.min(s.cov,run.next||GOAL);s.hide=Math.min(s.hide||99,s.cov)}run=[]};
  L.forEach((s,i)=>{if(s.cov<99){run.next=s.cov;end();return}if(i&&s.t-L[i-1].t>gap*1.6)end();run.push(s)});end();S2.push(...O)}
 return{id,C,S:S2}}
/** 달: 하루에 한 폭씩 오른쪽부터 차오른다. 글줄은 달의 경선이고, 어두운 얼룩이 방아 찧는 토끼가 된다. */
/* 달토끼: 부위마다 닫힌 윤곽을 두고, 윤곽을 따라 한 줄 + 안쪽을 둥근 글줄로 채운다. 뒤에서 앞 순서. grp = 함께 움직이는 묶음 */
const ell=(cx,cy,rx,ry,a=0,sq=0)=>Array.from({length:56},(_,i)=>{const f=i/56*TAU,u=rx*Math.cos(f)*(1+sq*Math.sin(f)),v=ry*Math.sin(f),c=Math.cos(a),s=Math.sin(a);return[cx+u*c-v*s,cy+u*s+v*c]});
const curve=(...p)=>{const o=[];for(let i=0;i+7<=p.length+1&&i+6<p.length+0;i+=6)for(let k=0;k<14;k++)o.push(bez([p[i],p[i+1],p[i+2],p[i+3],p[i+4],p[i+5],p[i+6],p[i+7]],k/14));return o};
/* 토끼 그림자: 타원(e)과 굵기가 변하는 막대(c)를 부드럽게 이어 붙인 거리장(sdf)이다. 음수 = 안쪽.
   이음새가 자연스럽게 녹아들고, 윤곽선·안쪽 글줄·달 글자가 비켜서는 폭을 모두 이 거리로 정한다. */
const dE=(q,x,y)=>{const c=Math.cos(q[5]||0),n=Math.sin(q[5]||0),dx=x-q[1],dy=y-q[2],a=dx*c+dy*n,b=-dx*n+dy*c,k0=Math.hypot(a/q[3],b/q[4]),k1=Math.hypot(a/q[3]**2,b/q[4]**2);return k1<1e-6?-Math.min(q[3],q[4]):k0*(k0-1)/k1};
const dC=(q,x,y)=>{const vx=q[4]-q[1],vy=q[5]-q[2],h=clamp(((x-q[1])*vx+(y-q[2])*vy)/(vx*vx+vy*vy));return Math.hypot(x-q[1]-vx*h,y-q[2]-vy*h)-mix(q[3],q[6],h)};
const dP=(p,x,y)=>{let d=1e9;for(let i=0,j=p.length-1;i<p.length;j=i++){const vx=p[i][0]-p[j][0],vy=p[i][1]-p[j][1],h=clamp(((x-p[j][0])*vx+(y-p[j][1])*vy)/(vx*vx+vy*vy||1));d=Math.min(d,Math.hypot(x-p[j][0]-vx*h,y-p[j][1]-vy*h))}return inside(p,x,y)?-d:d};
const smin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k/4};
const sdf=L=>(x,y)=>{let d=1e3;for(const q of L.q){const v=q[0]==='e'?dE(q,x,y):q[0]==='c'?dC(q,x,y):dP(q[1],x,y);d=d>999?v:smin(d,v,L.k||16)}return d};
/** 거리장의 같은 높이선을 따라 닫힌 선을 뽑는다 */
function contour(f,[x0,y0,x1,y1],iso){const h=3,nx=Math.ceil((x1-x0)/h)+1,ny=Math.ceil((y1-y0)/h)+1,V=new Float32Array(nx*ny),seg=new Map(),pt=new Map();
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)V[j*nx+i]=f(x0+i*h,y0+j*h)-iso;
 const key=(i,j,e)=>(j*nx+i)*2+e,P=(i,j,e)=>{const k=key(i,j,e);if(!pt.has(k)){const a=V[j*nx+i],b=e?V[(j+1)*nx+i]:V[j*nx+i+1],t=a/(a-b);pt.set(k,e?[x0+i*h,y0+(j+t)*h]:[x0+(i+t)*h,y0+j*h])}return k},add=(a,b)=>{for(const[p,q]of[[a,b],[b,a]]){seg.has(p)||seg.set(p,[]);seg.get(p).push(q)}};
 for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const a=V[j*nx+i]<0,b=V[j*nx+i+1]<0,c=V[(j+1)*nx+i+1]<0,d=V[(j+1)*nx+i]<0,E=[];if(a!==b)E.push(P(i,j,0));if(b!==c)E.push(P(i+1,j,1));if(c!==d)E.push(P(i,j+1,0));if(d!==a)E.push(P(i,j,1));for(let k=0;k+1<E.length;k+=2)add(E[k],E[k+1])}
 const seen=new Set(),out=[];for(const st of seg.keys()){if(seen.has(st))continue;const L=[];let c=st;while(c!=null&&!seen.has(c)){seen.add(c);L.push(pt.get(c));c=seg.get(c).find(n=>!seen.has(n))}if(L.length>12)out.push(L)}return out}
const mir=L=>({...L,q:L.q.map(q=>q[0]==='e'?['e',720-q[1],q[2],q[3],q[4],-(q[5]||0)]:q[0]==='c'?['c',720-q[1],q[2],q[3],720-q[4],q[5],q[6]]:['p',q[1].map(([x,y])=>[720-x,y])]),ln:(L.ln||[]).map(l=>[720-l[0],l[1],720-l[2],l[3],720-l[4],l[5],720-l[6],l[7]])});
const bowl=dx=>['p',curve(396,424,420,436,504,436,528,424,528,462,512,474,488,482,482,490,486,498,512,512,480,520,444,520,412,512,438,498,442,490,436,482,412,474,396,462,396,424).map(([x,y])=>[x+dx,y])];
const pestle=(x0,y0,x1,y1,w=1)=>{const p=t=>[mix(x0,x1,t),mix(y0,y1,t)],a=p(0),b=p(.24),c=p(.72),d=p(1);return[['c',...a,17*w,...b,15*w],['c',...b,8.5*w,...c,8.5*w],['c',...c,14*w,...d,18*w]]};
const RABS={
 // fine: 테두리 없이 명암으로 그린다. 뒤에서 앞 순서, r = 덩어리의 둥글기, tone = 밝기 보정
 1:[{pts:[[452,340],[468,342],[475,353],[470,366],[456,370],[446,356]],r:9,tone:-.1},
  {q:[['c',474,176,13.5,468,240,12],['c',468,240,7.5,456,372,7],['c',456,372,11,449,446,14]],k:9,r:12,mv:'pound',tone:0},
  {q:[bowl(-14)],k:1,r:26,tone:0},
  {pts:[[330,250],[326,214],[330,172],[341,136],[351,126],[359,140],[361,174],[357,212],[349,252]],r:13,tone:-.12},
  {pts:[[207,436],[226,444],[233,462],[222,481],[202,486],[184,477],[178,458],[188,442]],r:20,tone:.04},
  {pts:[[290,300],[262,334],[236,378],[217,424],[214,462],[238,490],[290,494],[334,484],[350,446],[357,404],[358,366],[348,334],[320,308]],r:58,tone:0},
  {pts:[[309,256],[292,222],[279,184],[276,148],[285,127],[302,135],[321,166],[335,206],[341,248]],r:14,tone:.05,ear:[[311,236],[303,206],[294,176],[289,150]]},
  {pts:[[281,287],[289,256],[316,235],[349,234],[374,250],[391,271],[398,292],[397,307],[388,319],[354,330],[315,330],[289,313]],r:40,tone:.03,soft:1},
  {pts:[[242,484],[288,480],[330,482],[350,489],[350,499],[330,506],[284,507],[240,503],[233,494]],r:13,tone:0},
  {pts:[[222,442],[240,412],[274,398],[308,412],[325,444],[317,476],[286,494],[246,490],[225,470]],r:44,tone:.02,soft:1},
  {pts:[[304,372],[320,353],[345,357],[364,374],[384,384],[411,373],[433,358],[449,349],[463,357],[464,373],[450,382],[431,384],[407,397],[381,410],[352,410],[324,405],[307,391]],fade:[322,380,34],r:19,tone:.03,soft:1}],
 2:[{pts:[[448,356],[466,356],[475,367],[470,380],[454,384],[444,370]],r:9,tone:-.1},
  {q:[['c',470,204,13.5,466,264,12],['c',466,264,7.5,458,384,7],['c',458,384,11,453,448,14]],k:9,r:12,mv:'pound',tone:0},
  {q:[bowl(-8)],k:1,r:26,tone:0},
  {pts:[[336,268],[338,232],[348,192],[363,160],[374,154],[379,170],[375,206],[366,242],[356,272]],r:13,tone:-.12},
  {pts:[[191,448],[210,456],[217,474],[206,493],[186,498],[168,489],[162,470],[172,454]],r:20,tone:.04},
  {pts:[[298,330],[262,346],[226,378],[202,424],[200,466],[226,494],[290,500],[342,494],[360,456],[366,414],[364,376],[350,342]],r:66,tone:0},
  {pts:[[312,278],[295,244],[282,206],[279,170],[288,149],[305,157],[324,188],[338,228],[344,270]],r:14,tone:.05,ear:[[314,258],[306,228],[297,198],[292,172]]},
  {pts:[[290,309],[298,278],[325,257],[358,256],[383,272],[400,293],[407,314],[406,329],[397,341],[363,352],[324,352],[298,335]],r:42,tone:.03,soft:1},
  {pts:[[246,490],[296,486],[344,488],[366,495],[366,505],[344,512],[290,513],[244,509],[236,500]],r:13,tone:0},
  {pts:[[208,456],[226,420],[266,402],[306,416],[328,450],[322,482],[288,500],[240,498],[214,482]],r:50,tone:.02,soft:1},
  {pts:[[309,392],[325,373],[350,377],[369,394],[389,404],[416,393],[438,378],[454,369],[468,377],[469,393],[455,402],[436,404],[412,417],[386,430],[357,430],[329,425],[312,411]],fade:[328,402,36],r:19,tone:.03,soft:1}],
 0:[{q:[...pestle(462,238,462,440),['c',352,390,16,452,372,15]],k:10,mv:'pound'},{q:[bowl(0)],k:1},
  {q:[['e',280,428,74,62,-.08],['e',318,404,58,60,-.2],['e',342,310,68,57,.06],['e',392,324,24,21],['e',306,206,20,58,-.20],['e',362,202,20,58,.08],['e',200,444,27,25],['e',300,484,62,15]],k:6}]};
const spline=p=>{const n=p.length,o=[];for(let i=0;i<n;i++){const a=p[(i+n-1)%n],b=p[i],c=p[(i+1)%n],d=p[(i+2)%n];for(let k=0;k<7;k++){const t=k/7,t2=t*t,t3=t2*t;o.push([0,1].map(e=>.5*(2*b[e]+(c[e]-a[e])*t+(2*a[e]-5*b[e]+4*c[e]-d[e])*t2+(3*b[e]-a[e]-3*c[e]+d[e])*t3)))}}return o};
/** 거리장을 격자에 한 번만 계산해 두고 읽는다 */
function field(L){const f=sdf(L),[x0,y0,x1,y1]=L.b,h=2.5,nx=Math.ceil((x1-x0)/h)+2,ny=Math.ceil((y1-y0)/h)+2,V=new Float32Array(nx*ny);for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)V[j*nx+i]=f(x0+i*h,y0+j*h);
 return(x,y)=>{const X=(x-x0)/h,Y=(y-y0)/h;if(X<0||Y<0||X>=nx-1||Y>=ny-1)return 99;const i=X|0,j=Y|0,u=X-i,v=Y-j,k=j*nx+i;return(V[k]*(1-u)+V[k+1]*u)*(1-v)+(V[k+nx]*(1-u)+V[k+nx+1]*u)*v}}
/** 그림 전체를 감싸는 원을 구해, 그 원이 달 안쪽 여백에 들어가게 줄이고 가운데에 놓는다 */
function fit(R,cx,cy,rad){for(const L of R)if(L.pts)L.q=[['p',spline(L.pts)]];
 const P=[];for(const L of R)for(const q of L.q)if(q[0]==='p')P.push(...q[1]);else for(let a=0;a<TAU;a+=.4)P.push([q[1]+q[3]*Math.cos(a),q[2]+q[3]*Math.sin(a)],[q[4]+q[6]*Math.cos(a),q[5]+q[6]*Math.sin(a)]);
 let x=360,y=330,far;for(let i=1;i<4000;i++){far=P.reduce((m,p)=>Math.hypot(p[0]-x,p[1]-y)>Math.hypot(m[0]-x,m[1]-y)?p:m);x+=(far[0]-x)/(i+1);y+=(far[1]-y)/(i+1)}
 const k=rad/Math.max(...P.map(p=>Math.hypot(p[0]-x,p[1]-y))),X=v=>cx+(v-x)*k,Y=v=>cy+(v-y)*k;
 for(const L of R){L.q=L.q.map(q=>q[0]==='p'?['p',q[1].map(p=>[X(p[0]),Y(p[1])])]:['c',X(q[1]),Y(q[2]),q[3]*k,X(q[4]),Y(q[5]),q[6]*k]);if(L.ear)L.ear=L.ear.map(p=>[X(p[0]),Y(p[1])]);delete L.pts}}
for(const k of [1,2])fit(RABS[k],360,325,205);
for(const k in RABS)for(const L of RABS[k]){if(L.pts)L.q=[['p',spline(L.pts)]];L.f=sdf(L);let b=[1e9,1e9,-1e9,-1e9];const g=(x,y,a)=>{b=[Math.min(b[0],x-a),Math.min(b[1],y-a),Math.max(b[2],x+a),Math.max(b[3],y+a)]};for(const q of L.q)q[0]==='e'?g(q[1],q[2],Math.max(q[3],q[4])+8):q[0]==='c'?(g(q[1],q[2],q[3]+8),g(q[4],q[5],q[6]+8)):q[1].forEach(p=>g(p[0],p[1],8));L.b=b;if(L.r)L.f=field(L)}
const nearRab=(R,x,y,a)=>R[0].r?R.some(L=>x>L.b[0]&&x<L.b[2]&&y>L.b[1]&&y<L.b[3]&&L.f(x,y)<a-2.2):R.some(L=>x>L.b[0]-9&&x<L.b[2]+9&&y>L.b[1]-9&&y<L.b[3]+9&&L.f(x,y)<a);
/** 달 속 그림자 토끼. 온몸이 한 덩어리이고, 글줄은 달의 결(세로 경선)을 그대로 이어받아 색만 짙어진다.
    윤곽선도 부위별 명암도 없다. 앞팔과 허벅지는 아래쪽 가장자리의 옅은 그늘로만 구분한다. */
function drawFine(M,S,R,when){const z=6.7,all=(x,y)=>{let d=99;for(const L of R)d=Math.min(d,L.f(x,y));return d},B=[Math.min(...R.map(L=>L.b[0])),Math.min(...R.map(L=>L.b[1])),Math.max(...R.map(L=>L.b[2])),Math.max(...R.map(L=>L.b[3]))];
 const taken=new Map(),busy=(x,y,m)=>{const a=x/7|0,b=y/7|0;for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const p of taken.get((a+i)*999+b+j)||[])if(Math.hypot(p[0]-x,p[1]-y)<m)return true;const k=a*999+b;taken.has(k)||taken.set(k,[]);taken.get(k).push([x,y]);return false},out=[];
 // 가장자리를 매끈하게: 윤곽 바로 안쪽에 같은 색 글자를 한 줄 두른다
 for(const c of contour(all,B,-z*.46))for(const s of walk(c,1,z,.9,s=>s))if(!busy(s.x,s.y,5.4))out.push(s);
 for(let n=-40;n<=40;n++){const u=n*z*1.0/M.R;for(let y=B[1];y<B[3];y+=1.1){const v=(y-M.y)/M.R,x=M.x+M.R*u*Math.sqrt(Math.max(0,1-v*v))/Math.sqrt(1-.05);if(all(x,y)>-z*.5||busy(x,y,z*.93))continue;out.push({x,y,rot:Math.atan2(-u*v,Math.sqrt(Math.max(.05,1-v*v))),flip:false,size:z,t:.5})}}
 for(const s of out){let li=0,top=0;R.forEach((L,i)=>{if(L.f(s.x,s.y)<1)top=i});let sh=0;
  // 앞에 있는 부위가 그 아래에 드리우는 옅은 그늘
  for(let i=top+1;i<R.length;i++){const L=R[i];if(!L.soft)continue;const d=L.f(s.x,s.y);if(d<9){const below=L.f(s.x-2,s.y-5)<d?1:.25;sh=Math.max(sh,below*(1-smooth(d/9)))}}
  li=clamp(.56+(R[top].tone||0)-.0011*(s.x-330)-.0015*(s.y-330)-.44*sh);
  if(R[top].ear){const q=R[top].ear;let m=99;for(let i=1;i<q.length;i++){const a=q[i-1],vx=q[i][0]-a[0],vy=q[i][1]-a[1],h=clamp(((s.x-a[0])*vx+(s.y-a[1])*vy)/(vx*vx+vy*vy));m=Math.min(m,Math.hypot(s.x-a[0]-vx*h,s.y-a[1]-vy*h))}li-=.14*(1-smooth((m-2)/5))}
  S.push({...s,k:'rab',fine:1,mv:R[top].mv,li:clamp(li),st:when(s.x,s.y),a:.96,bold:1,line:7000+top})}}
function drawRabbit(M,S,R){const when=(x,y)=>{const h=Math.sqrt(Math.max(.05,1-((y-M.y)/M.R)**2));return clamp(1+Math.floor((1-clamp((x-M.x)/(M.R*h),-1,1))/2*15),1,15)},z=7.8;if(R[0].r)return drawFine(M,S,R,when);
 R.forEach((L,li)=>{const out=[],taken=[],[x0,y0,x1,y1]=L.b,cx=(x0+x1)/2,cy=(y0+y1)/2;
  for(const c of contour(L.f,L.b,-z*.5))for(const s of walk(c,1,z,.88,s=>s)){if(taken.some(t=>Math.hypot(t[0]-s.x,t[1]-s.y)<6))continue;taken.push([s.x,s.y]);out.push(Object.assign(s,{rim:1}))}
  // 안쪽 선(귓속, 허벅지): 밝은 작은 글자 한 줄
  const lines=[];for(const l of L.ln||[])for(const s of walk(Array.from({length:25},(_,i)=>bez(l,i/24)),0,6.4,.98,s=>s)){lines.push([s.x,s.y]);out.push(Object.assign(s,{lin:1}))}
  for(let y=y0+4;y<y1;y+=z*.98){let run=[];const flush=()=>{if(run.length>2)out.push(...walk(run,0,z*.96,.96,s=>s));run=[]};
   for(let x=x0;x<=x1;x+=2){if(L.f(x,y)<-z*1.02&&!lines.some(t=>Math.hypot(t[0]-x,t[1]-y)<8))run.push([x,y]);else flush()}flush()}
  for(const s of out){if(R.slice(li+1).some(o=>o.f(s.x,s.y)<4.2))continue;
   S.push({...s,k:'rab',mv:L.mv,mat:L.mat,lin:s.lin,li:s.lin?1:clamp(.52-.55*(s.x-cx)/(x1-x0)-.55*(s.y-cy)/(y1-y0)+(s.rim?.2:0)),st:when(s.x,s.y),a:s.lin?.8:.94,bold:s.rim||s.lin?1:0,line:7000+li})}})}
function moon(M,S,R){drawRabbit(M,S,R);const N=45,per=3,cells=new Map(),placed=(x,y,lim)=>{const a=x/9|0,b=y/9|0;for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const p of cells.get((a+i)*999+b+j)||[])if(Math.hypot(p[0]-x,p[1]-y)<lim)return true;const k=a*999+b;cells.has(k)||cells.set(k,[]);cells.get(k).push([x,y]);return false};const order=Array.from({length:N},(_,i)=>i).sort((a,b)=>Math.abs(b-(N-1)/2)-Math.abs(a-(N-1)/2));for(const i of order){const u=1-2*(i+.5)/N,lim=6.7+1.7*hash(i,3),st=1+Math.floor(i/per),pts=[];
  for(let j=0;j<=90;j++){const a=-Math.PI/2+Math.PI*j/90;pts.push([M.x+M.R*u*Math.cos(a)*.985,M.y+M.R*Math.sin(a)*.985])}
  const L=[0];for(let j=1;j<pts.length;j++)L.push(L[j-1]+Math.hypot(pts[j][0]-pts[j-1][0],pts[j][1]-pts[j-1][1]));
  // 가장자리 줄부터 놓고, 이미 놓인 글자와 겹치는 자리는 비운다: 극으로 갈수록 경선이 모여도 글자가 포개지지 않는다
  for(let k=1,pos=4;pos<L[90]-3;pos+=9.4){while(L[k]<pos)k++;const q=(pos-L[k-1])/(L[k]-L[k-1]),x=mix(pts[k-1][0],pts[k][0],q),y=mix(pts[k-1][1],pts[k][1],q);
   if(placed(x,y,lim))continue;if(nearRab(R,x,y,6.4))continue;const w=2*M.R/N*Math.sqrt(Math.max(0,1-((y-M.y)/M.R)**2)),rot=Math.atan2(pts[k][1]-pts[k-1][1],pts[k][0]-pts[k-1][0])-Math.PI/2;
   S.push({x,y,rot,flip:false,t:pos/L[90],size:clamp(w*.92,7.6,10),k:'moon',st,a:1,line:5000+i,bold:1,mu:u,ns:noise(x*1.1+40,y*1.1)+.5*noise(x*2.3,y*2.1)})}}
 // 달 아래를 지나는 구름 두 줄
 [[3,196,624,330,1],[8,392,656,250,2],[12,92,668,250,3]].forEach(([st,x,y,w,q])=>{const top=[],bot=[];for(let i=0;i<=40;i++){const t=i/40,b=Math.sin(Math.PI*t);top.push([x+w*t,y-b*(10+17*Math.abs(Math.sin(t*Math.PI*3+q*.35)))]);bot.push([x+w*t,y+6+3*b])}
  const L=900+q;for(const[p,z,a]of[[top,9.4,.95],[bot,7.6,.6]])for(const s of walk(p,0,z,.95,s=>s))S.push(Object.assign(s,{k:'cloud',st,a:a*Math.min(1,.25+3*Math.min(s.t,1-s.t)),line:L*10+z,bold:a>.8,q}))})}
const SHAPE={};const shape=id=>SHAPE[id]||(SHAPE[id]=build(id));

/* ───────── 일기 → 자리 ───────── */
const round=g=>{if(/^[0oO]$/.test(g))return 5;const c=g.codePointAt(0)-0xac00;if(c<0||c>11171)return 0;return(Math.floor(c/588)===11?2:0)+(c%28===21?2:0)+([8,13,18].includes(Math.floor(c%588/28))?1:0)};
function fill(sh,days,mine){
 const text=d=>(mine&&d===days?mine:DIARY[d-1]),out=[],at={};
 const chars=Array.from({length:days+1},(_,d)=>d?letters(text(d)):[]);
 for(const s of sh.S){if(s.st>days)continue;const c=chars[s.st];if(!c.length)continue;let i;
  if(s.k==='core'){i=0;c.forEach((q,j)=>{if(round(q.g)>round(c[i].g))i=j})}else{i=at[s.st]||0;at[s.st]=i+1;i%=c.length}
  out.push({...s,g:c[i].g,o:c[i].o,d:s.st})}
 // 바람에 떠다니는 글자: 하루 두 자. 16일부터는 그날 글자 여섯 개가 작은 물망초가 되어 떠다닌다.
 for(let d=1;d<=Math.min(days,GOAL);d++)for(let j=0;j<2;j++){const c=chars[d];if(c.length)out.push({k:'dust',st:d,d,...c[(j*7+3)%c.length],g:c[(j*7+3)%c.length].g,size:7+2*hash(d,j),a:.55,id:9000+d*8+j,x:0,y:0,rot:0,t:hash(d,j+5),line:0,cov:99})}
 for(let d=GOAL+1;d<=days;d++)for(let m=0;m<2;m++){const c=chars[d];if(!c.length)continue;for(let j=0;j<6;j++){const q=c[(m*6+j)%c.length];out.push({k:'mini',st:d,d,g:q.g,o:q.o,size:j<5?9:7,a:.95,id:20000+d*2+m,j,x:0,y:0,rot:0,t:j/6,line:0,cov:99,bold:1})}}
 return{sh,days,G:out,text}}

const FUR=[[.24,.21,.38],[.38,.35,.56],[.53,.49,.72]];
const LINE=[.74,.69,.93],PUFF=[[.66,.61,.86],[.82,.78,.96],[.96,.94,1]];
const SHADE=[[.32,.29,.48],[.41,.38,.59],[.55,.51,.74]];
/* ───────── 한 시점의 그림 ───────── */
const FR={x:new Float32Array(9000),y:new Float32Array(9000),m:new Float32Array(36000),c:new Float32Array(36000),g:[],n:0};
const wind=(t,x,y)=>Math.sin(.62*t-x*.006+y*.002)+.45*Math.sin(1.13*t-x*.011+1.7);
function compose(M,t,o){
 const P=PALS[o.pal],amp=o.still?0:o.wind,{C}=M.sh,born=o.born||(()=>-99),f=FR;let n=0;
 const age=d=>o.still?99:t-born(d),open=d=>{const q=clamp(age(d)/1.5);return 1-(1-q)**3};
 const bend=(x,y)=>{const h=clamp((706-y)/600),w=amp*wind(t,x,y);if(!!M.sh.C.moon)return[0,0];return[w*11*h*h,Math.abs(w)*1.6*h]};
 const fl=C.flowers.map((F,i)=>{const[bx,by]=bend(F.x,F.y),w=amp*wind(t+.35,F.x,F.y);return{F,x:F.x+bx,y:F.y+by,ti:F.tr+.10*w+.03*amp*Math.sin(.9*t+i),az:F.ar+.10*amp*Math.sin(.37*t+i*1.7),sp:.035*amp*Math.sin(.5*t+i*2.1)}});
 for(const s of M.G){
  const A=age(s.st);if(A<0)continue;let x=s.x,y=s.y,r=s.rot,a=s.a,sz=s.size,ax,ay,bx,by,col;
  const wr=smooth((A-(s.f==null?(s.k==='moon'?s.t*1.1:s.t*.9):.15+.5*s.t*(s.lv?1:.6)))/.7);if(wr<=0)continue;a*=wr;
  if(s.cov<=M.days)a*=1-smooth(age(s.cov)/.8);if(a<.01)continue;
  if(s.f!=null){
   const q=fl[s.f],F=q.F,e=mix(.3,1,open(s.st)),c=Math.cos(q.sp),d=Math.sin(q.sp);let u=(x*c-y*d)*e,v=(x*d+y*c)*e;
   const flap=s.pe==null?0:.05*amp*Math.sin(1.25*t+s.pe*1.9+s.f*2.3),cup=.16+flap+(1-e)*.7,[X,Y]=project(F,u,v,q.ti,q.az,cup);
   const cs=Math.cos(q.az),sn=Math.sin(q.az),k=1-Math.cos(q.ti),R=r+q.sp,ux=Math.cos(R),uy=Math.sin(R),vx=-uy,vy=ux,p1=(ux*cs+uy*sn)*k,p2=(vx*cs+vy*sn)*k;
   ax=ux-p1*cs;ay=uy-p1*sn;bx=vx-p2*cs;by=vy-p2*sn;x=q.x+X;y=q.y+Y;sz*=mix(.6,1,e);
   const rho=Math.hypot(s.x,s.y)/F.R,lx=(u*.62+v*.78)/F.R; // 빛은 왼쪽 위
   if(s.k==='eye')col=P.eye.map((v,i)=>mix(v,P.core[i],clamp(.25+lx*1.6)*.5));
   else if(s.k==='core')col=P.core;
   else{const e1=smooth((rho-.27)/.17),c1=Math.cos(q.sp),s1=Math.sin(q.sp),Nx=s.nx*c1-s.ny*s1+Math.sin(q.ti)*cs*.7,Ny=s.nx*s1+s.ny*c1+Math.sin(q.ti)*sn*.7;
    const li=clamp(.52-.40*(Nx*.6+Ny*.8)+.10*s.ns),dk=clamp(s.sh+(s.shade&&s.shs<=M.days?s.shade:0),0,.8),gl=o.still?0:.09*amp*Math.sin(1.1*t-rho*5+s.pe*1.3+s.f),young=o.still?0:1-smooth((A-1.1)/2.6),far=M.sh.C.flowers.length-1?.84+.16*s.f/(M.sh.C.flowers.length-1):1;
    col=[0,1,2].map(i=>{let v=li<.5?mix(P.deep[i],P.mid[i],li*2):mix(P.mid[i],P.edge[i],li*2-1);if(!s.lv)v=mix(v,P.rim[i],.45);v=mix(v,P.deep[i],dk);v=mix(P.throat[i],v,e1);v=mix(v,P.young[i],young*.8*e1);return clamp(v*(1+gl)*far*(1-.18*dk))});
    if(s.lv)a*=mix(.86,1,li)}
  }else{
   if(s.k==='dust'){const v=10+8*hash(s.id,1),sp=o.still?0:t*v,X0=((hash(s.id,2)*820+sp)%820)-50;x=X0;y=70+hash(s.id,3)*520+18*Math.sin(.5*t*amp+hash(s.id,4)*9)-(o.still?0:0);a*=smooth((x+40)/90)*smooth((760-x)/90);r=.8*Math.sin((o.still?0:t*.4)+s.id);
    for(const q of fl)if(q.F.st<=M.days){const d=Math.hypot(x-q.x,y-q.y)/q.F.R;a*=smooth((d-.95)/.25)}if(M.sh.C.moon)a*=smooth((Math.hypot(x-360,y-322)/252-1.02)/.12);col=hash(s.id,6)<.3?P.young:P.edge}
   else if(s.k==='moon'){const M0=M.sh.C.moon,br=o.still||!amp?0:.05*Math.sin(.5*t+s.mu*4),v=(s.y-M0.y)/M0.R,lim=Math.sqrt(s.mu*s.mu*(1-v*v)+v*v),halo=0,L=clamp(.72-.18*(s.mu*-.5+v*.6)+.16*s.ns-.38*smooth((lim-.62)/.38)+br);
    col=[0,1,2].map(i=>L<.5?mix(P.deep[i],P.mid[i],L*2):mix(P.mid[i],P.edge[i],L*2-1))}
   else if(s.k==='rab'){ // 방아 찧기: 천천히 들었다가 콩 내려놓는다. 귀는 반 박자 늦게 따라온다
    if(!o.still&&amp&&s.mv){const pd=q=>{const p=((t*.36+q)%1+1)%1;return p<.62?smooth(p/.62):p<.72?1:1-smooth((p-.72)/.12)};
     if(s.mv==='pound')y-=(s.fine?4:8)*amp*pd(0);else if(s.mv==='poundB')y-=8*amp*pd(.5);else if(s.mv==='breathe')y=500+(y-500)*(1+.014*amp*Math.sin(1.1*t));else if(s.mv==='hop')y-=4*amp*Math.sin(.9*t);else if(s.mv==='tail')x+=1.6*amp*Math.sin(2.4*t)*smooth(Math.sin(.5*t))}
    if(s.fine){col=[0,1,2].map(i=>s.li<.5?mix(FUR[0][i],FUR[1][i],s.li*2):mix(FUR[1][i],FUR[2][i],s.li*2-1))}else{const T=s.mat==='puff'?PUFF:SHADE;col=s.lin?LINE:[0,1,2].map(i=>s.li<.5?mix(T[0][i],T[1][i],s.li*2):mix(T[1][i],T[2][i],s.li*2-1))}}
   else if(s.k==='cloud'){x+=o.still?0:9*amp*Math.sin(.16*t+s.q*2);y+=o.still?0:2*amp*Math.sin(.3*t+x*.01+s.q);col=P.vein}
   else if(s.k==='mini'){const u=((s.id-20000-32)*.618034)%1,T=o.still?0:t*amp,mo=!!M.sh.C.moon,ph=mo?u*TAU+T*.02:rad(150)+u*rad(141)+.05*Math.sin(T*.23+s.id),rr=mo?300+34*(s.id%2):316+28*(s.id%2);
    const cx=360+rr*Math.cos(ph)+6*Math.sin(T*.7+s.id),cy=(mo?322:356)+rr*Math.sin(ph)+8*Math.sin(T*.5+s.id*2),turn=T*.22+s.id,tilt=.86+.14*Math.sin(T*.6+s.id);
    x=cx;y=cy;if(s.j<5){const f=turn+s.j*TAU/5;x+=11*Math.cos(f);y+=11*Math.sin(f)*tilt}r=0;
    for(const q of fl){const d=Math.hypot(cx-q.x,cy-q.y)/q.F.R;a*=smooth((d-1.02)/.25)}col=s.j<5?P.edge:P.eye}
   else{
    if(s.path&&amp&&!o.still){const L=s.path.length-1,u=(s.t+t*.012*amp)%1,p=u*L,i=Math.min(L-1,p|0),q=p-i;x=mix(s.path[i][0],s.path[i+1][0],q);y=mix(s.path[i][1],s.path[i+1][1],q);r=Math.atan2(s.path[i+1][1]-s.path[i][1],s.path[i+1][0]-s.path[i][0]);if(s.flip)r+=Math.PI;a*=smooth(u/.08)*smooth((1-u)/.08)}
    if(s.k==='bud'){const b=mix(.4,1,open(s.st));x=s.bx+(x-s.bx)*b;y=s.by+(y-s.by)*b;const li=clamp(.5-((s.x-s.bx)*.6+(s.y-s.by)*.8)/34);col=[0,1,2].map(i=>s.ly===2?mix(P.leaf[i],P.vein[i],.25+.6*li):mix(mix(P.bud[i],P.mid[i],clamp(s.open*(s.ly?.35:1)*(.4+.6*s.t))),s.ly?1:P.deep[i],s.ly?.28*li:.12+.25*(1-li)))}
    else if(s.k==='leaf'){const w=.5+.5*Math.sin(s.x*.02+s.y*.013-(o.still?0:t*.8*amp));col=s.vein?P.vein:P.leaf.map((v,i)=>mix(v,P.vein[i],(s.lit?.48:.06)+.22*w));if(s.rib&&!s.lit)a*=.8}
    else col=P.stem.map((v,i)=>mix(s.main?v:mix(v,s.lit?P.vein[i]:P.leaf[i],.8),P.leaf[i],clamp((s.y-430)/520)));
    const[dx,dy]=bend(x,y);x+=dx;y+=dy;if(s.k==='leaf')y+=amp*2.2*Math.sin(.8*t+s.st)*clamp(Math.abs(x-460)/200)}
   ax=Math.cos(r);ay=Math.sin(r);bx=-ay;by=ax}
  if(!o.still&&A<2.2){const g=.5*wr*(1-smooth(A/2.2));col=col.map(v=>mix(v,1,g))}
  f.x[n]=x;f.y[n]=y;const k=n*4;f.m[k]=ax*sz;f.m[k+1]=ay*sz;f.m[k+2]=bx*sz;f.m[k+3]=by*sz;f.c[k]=col[0];f.c[k+1]=col[1];f.c[k+2]=col[2];f.c[k+3]=clamp(a);f.g[n]=s;n++}
 const O=C.optical;if(O)for(let i=0;i<n;i++){f.x[i]+=O[0];f.y[i]+=O[1]}
 f.n=n;return f}

/* ───────── 그리기: WebGL 글자 지도, 안 되면 Canvas ───────── */
const FONT="'Pretendard Variable',Pretendard,'Apple SD Gothic Neo','Noto Sans KR','Noto Sans CJK KR',sans-serif",CELL=64,EM=46,AT=2048,COLS=AT/CELL;
class Painter{
 constructor(px){this.cv=document.createElement('canvas');this.cv.width=this.cv.height=px;const gl=this.gl=this.cv.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,preserveDrawingBuffer:true});this.map=new Map();
  this.at=document.createElement('canvas');this.at.width=this.at.height=AT;this.ag=this.at.getContext('2d',{willReadFrequently:true});this.reset();if(!gl)return;
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);return o},p=gl.createProgram();
  gl.attachShader(p,sh(gl.VERTEX_SHADER,'attribute vec2 p,u;attribute vec4 c;varying vec2 q;varying vec4 k;void main(){q=u;k=c;gl_Position=vec4(p.x/360.-1.,1.-p.y/360.,0,1);}'));
  gl.attachShader(p,sh(gl.FRAGMENT_SHADER,'precision mediump float;uniform sampler2D s;varying vec2 q;varying vec4 k;void main(){float a=pow(texture2D(s,q,-.6).a,.6)*k.a;gl_FragColor=vec4(k.rgb*a,a);}'));
  gl.linkProgram(p);gl.useProgram(p);this.buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);this.v=new Float32Array(9000*48);
  [['p',2,0],['u',2,8],['c',4,16]].forEach(([n,s,o])=>{const l=gl.getAttribLocation(p,n);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,s,gl.FLOAT,false,32,o)});
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)}
 reset(){this.map.clear();this.ag.clearRect(0,0,AT,AT);this.dirty=true}
 cell(g,b){const k=(b?'b':'r')+g;let i=this.map.get(k);if(i==null){if(this.map.size>=COLS*COLS)return 0;i=this.map.size;this.map.set(k,i);const a=this.ag;a.font=`${b?700:500} ${EM}px ${FONT}`;a.textAlign='center';a.textBaseline='middle';a.fillStyle='#fff';a.fillText(g,(i%COLS+.5)*CELL,((i/COLS|0)+.53)*CELL,EM*1.2);this.dirty=true}return i}
 draw(f,view=[0,0,1]){const gl=this.gl;if(!gl)return this.flat(f);const v=this.v;let j=0;const h=CELL/EM/2;
  for(let i=0;i<f.n;i++){const s=f.g[i],c=this.cell(s.g,s.bold),u=(c%COLS)/COLS,w=(c/COLS|0)/COLS,d=1/COLS,k=i*4,ax=f.m[k]*h,ay=f.m[k+1]*h,bx=f.m[k+2]*h,by=f.m[k+3]*h;
   for(const[p,q]of[[-1,-1],[1,-1],[-1,1],[-1,1],[1,-1],[1,1]]){v[j++]=(f.x[i]+p*ax+q*bx-view[0])*view[2];v[j++]=(f.y[i]+p*ay+q*by-view[1])*view[2];v[j++]=u+(p+1)/2*d;v[j++]=w+(q+1)/2*d;v[j++]=f.c[k];v[j++]=f.c[k+1];v[j++]=f.c[k+2];v[j++]=f.c[k+3]}}
  if(this.dirty){gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,this.at);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);this.dirty=false}
  gl.viewport(0,0,this.cv.width,this.cv.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.bufferData(gl.ARRAY_BUFFER,v.subarray(0,j),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,j/8)}
 flat(f){const g=this.g2||(this.g2=(this.cv=document.createElement('canvas'),this.cv.width=this.cv.height=900,this.cv.getContext('2d'))),z=this.cv.width/W;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,1e4,1e4);g.textAlign='center';g.textBaseline='middle';
  for(let i=0;i<f.n;i++){const k=i*4,s=f.g[i];g.setTransform(f.m[k]*z/20,f.m[k+1]*z/20,f.m[k+2]*z/20,f.m[k+3]*z/20,f.x[i]*z,f.y[i]*z);g.font=`${s.bold?700:500} 20px ${FONT}`;g.globalAlpha=f.c[k+3];g.fillStyle=`rgb(${[0,1,2].map(q=>f.c[k+q]*255|0)})`;g.fillText(s.g,0,0)}}
}


/** 2D 캔버스에 한 장면을 그린다. 글자 빛을 번지게 해 밑색으로 깐다(윤곽선·도형은 그리지 않는다). */
const soft=[180,60].map(n=>{const c=document.createElement('canvas');c.width=c.height=n;return c});
function present(paint,g,f,pal,days,view){const w=g.canvas.width;if(paint.gl&&paint.cv.width!==w)paint.cv.width=paint.cv.height=w;paint.draw(f,view);g.clearRect(0,0,w,w);
 let src=paint.cv;for(const c of soft){const q=c.getContext('2d');q.clearRect(0,0,c.width,c.width);q.imageSmoothingQuality='high';q.drawImage(src,0,0,c.width,c.width);src=c}
 g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.globalAlpha=PALS[pal].wash*.55;g.drawImage(soft[1],0,0,w,w);g.globalAlpha=PALS[pal].wash*.6;g.drawImage(soft[0],0,0,w,w);g.globalAlpha=1;g.drawImage(paint.cv,0,0,w,w)}
const allGlyphs=[...new Set(DIARY.join('').replace(/\s/g,''))].join('');
const fonts=()=>Promise.all([500,700].map(w=>document.fonts.load(`${w} 46px 'Pretendard Variable'`,allGlyphs)));
window.DJ={COMPS,PALS,GOAL,shape,fill,compose,Painter,present,FR,fonts,clamp,W};
}
