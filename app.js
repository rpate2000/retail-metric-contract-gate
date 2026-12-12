"use strict";
const fmt = new Intl.NumberFormat("en-US");
const $ = id => document.getElementById(id);
const data = window.RELEASE;
const meta = {
 approved: ["00 / CONTROL", "Control build", "Matches the approved fixture; this control is not a deployment approval."],
 eventjoin: ["01 / GRAIN", "POS event fan-out", "Count each eligible order once, not each observed event; replays overweight fast handovers."],
 livefeed: ["02 / CLOCK", "Latest evidence", "Freeze by the observation timestamp; later evidence must not rewrite the historic report."],
 scope: ["03 / SCOPE", "Widen eligibility", "Remove cancelled and ship-to-home orders from this pickup KPI."],
 candidate: ["04 / RELEASE", "Combined candidate", "Three contract violations overlap. Compare isolated builds; their percentage-point effects are not additive."]
};
let mode = "candidate";
const p = ([n,d]) => d === 0 ? null : 100*n/d;
const pct = (rate,dp=2) => rate === null ? "N/A" : rate.toFixed(dp)+"%";
const signed = n => (n > 0 ? "+" : "")+n.toFixed(2);
const sum = rows => rows.reduce(([nn,dd],[n,d])=>[nn+n,dd+d],[0,0]);
const regions = ["North","East","South","West"];
const chart = $("chart");
const ns = "http://www.w3.org/2000/svg";
function add(name,attrs,parent=chart,content=null){
 const el=document.createElementNS(ns,name);
 Object.entries(attrs).forEach(([key,val])=>el.setAttribute(key,val));
 if(content!==null) el.textContent=content;
 parent.append(el);return el;
}
function series(which,scope){
 return scope === "all"
  ? Array.from({length:16},(_,w)=>sum(data.modes[which].map(r=>r[w])))
  : data.modes[which][Number(scope)];
}
function renderChart(base,next,w){
 chart.replaceChildren();
 chart.setAttribute("viewBox","0 0 520 190");
 const vals=[...base,...next].map(p).filter(x=>x!==null);
 const bottom=Math.max(0,Math.floor((Math.min(...vals)-2)/5)*5), top=Math.min(100,Math.ceil((Math.max(...vals)+2)/5)*5);
 const x=i=>47+(i/15)*452,y=n=>151-((n-bottom)/Math.max(5,top-bottom))*128;
 for(let i=0;i<=4;i++){
  const v=bottom+(top-bottom)*i/4;
  add("line",{x1:47,x2:499,y1:y(v),y2:y(v),stroke:"#c9dbcd"});
  add("text",{x:38,y:y(v)+4,"text-anchor":"end",fill:"#294e3d","font-family":"monospace","font-size":"13"},chart,pct(v,1));
 }
 [1,4,8,12,16].forEach(i=>add("text",{x:x(i-1),y:176,"text-anchor":"middle",fill:"#294e3d","font-family":"monospace","font-size":"14"},chart,"W"+i));
 add("line",{x1:x(w),x2:x(w),y1:20,y2:152,stroke:"#9eb9a8","stroke-width":"2"});
 for(const [rows,color,dash] of [[base,"#235540",""],[next,"#866217","7 5"]]){
   const path = rows.map(p).reduce(([s,prev],v,i)=>v===null?[s,false]:[s+(prev?" L":" M")+x(i)+" "+y(v),true],["",false])[0];
   add("path",{d:path,fill:"none",stroke:color,"stroke-width":3,"stroke-dasharray":dash,"stroke-linecap":"round"});
   if(p(rows[w])!==null) add("circle",{cx:x(w),cy:y(p(rows[w])),r:4.5,fill:color,stroke:"#fff","stroke-width":1.5});
 }
}
function relative(time,week){
 if(time===null)return "No evidence";
 const m=time-((week-1)*10080); const day=Math.floor(m/1440)+1;
 const hm=((m%1440)+1440)%1440;
 return "Day "+day+", "+String(Math.floor(hm/60)).padStart(2,"0")+":"+String(hm%60).padStart(2,"0");
}
function renderEvidence(scope){
 const target=$("evidence");target.replaceChildren();
 if(mode==="approved"){$("evidence-intro").textContent="Choose a mutation or the combined build to see an order contribution that differs from the approved contract.";return}
 const key = scope==="all" ? Object.keys(data.evidence[mode])[0] : scope;
 const sample=data.evidence[mode][key];
 if(!sample){$("evidence-intro").textContent="No changed example in this scope.";return}
 const [id,store,week,status,channel,due,cut,frozen,latest,replays,gold,changed]=sample;
 $("evidence-intro").textContent="Each order contributes a numerator unit if on time and a denominator unit if eligible. The selected build changes this contribution.";
 const head=document.createElement("div");head.className="evidence-head";head.textContent=id+" · "+store+" · W"+week+" · "+regions[Number(key)];target.append(head);
 const table=document.createElement("table");table.className="diff";
 const header=table.createTHead().insertRow();
 for(const x of ["Contract field","Approved","Selected build"]){const th=document.createElement("th");th.textContent=x;th.scope="col";header.append(th)}
 const wide = mode==="scope" || mode==="candidate";
 const live = mode==="livefeed" || mode==="candidate";
 const fan = mode==="eventjoin" || mode==="candidate";
 const eligible=status==="active"&&channel==="pickup";
 const rows=[
   ["Order status / channel",status+" / "+channel,status+" / "+channel],
   ["In KPI scope",eligible?"Yes":"No",wide||eligible?"Yes":"No"],
   ["Promise by",relative(due,week),relative(due,week)],
   ["Snapshot cut",relative(cut,week),live?"Unbounded":relative(cut,week)],
   ["First handover used",relative(frozen,week),relative(live?latest:frozen,week)],
   ["Join weight before eligibility","1",String(fan?replays:1)],
   ["Contribution: on time / eligible",gold.join(" / "),changed.join(" / ")]
 ];
 const tbody=table.createTBody();
 rows.forEach(([name,a,b])=>{const row=tbody.insertRow();const th=document.createElement("th");th.textContent=name;th.scope="row";row.append(th);row.insertCell().textContent=a;const c=row.insertCell();c.textContent=b;if(a!==b)c.className="different";});
 target.append(table);
}
function render(){
 const scope=$("region").value;
 for (const button of $("rail").querySelectorAll("button")) button.setAttribute("aria-pressed",button.dataset.mode===mode);
 const base=series("approved",scope), next=series(mode,scope);
 const w=Number($("week").value)-1,wp=p(base[w]),wn=p(next[w]);
 const windowKey=$("report-window").value;
 const [lo,hi]=windowKey==="early"?[0,8]:windowKey==="late"?[8,16]:windowKey==="selected"?[w,w+1]:[0,16];
 const a=sum(base.slice(lo,hi)),b=sum(next.slice(lo,hi)),ap=p(a),bp=p(b);
 const delta=ap===null||bp===null ? null : bp-ap;
 $("gold-rate").textContent=pct(ap);$("new-rate").textContent=pct(bp);
 $("gold-count").textContent=fmt.format(a[0])+" / "+fmt.format(a[1])+" order units";
 $("new-count").textContent=fmt.format(b[0])+" / "+fmt.format(b[1])+" counted units";
 $("build-name").textContent=meta[mode][1];
 $("decision").textContent=mode==="approved"?"PASS · control":"BLOCK · contract";
 $("decision").parentElement.dataset.state=mode==="approved"?"pass":"block";
 $("verdict").textContent=(delta===null?"":signed(delta)+" pp. ")+meta[mode][2];
 const material=$("review-threshold").valueAsNumber;
 const summary=hi-lo===1?"Week "+(lo+1):"Weeks "+(lo+1)+"–"+hi;
 $("materiality").textContent=summary+" · "+(!Number.isFinite(material)||material<0||material>100?"Enter a threshold from 0 to 100 percentage points.":delta===null?"No comparable observations in this window.":Math.abs(delta)>material?"Prioritize review: absolute KPI difference exceeds the selected threshold.":"Below the selected review threshold. This does not clear contract violations.");
 $("week-val").textContent="W"+(w+1);
 $("week-result").textContent=pct(wp)+" approved · "+pct(wn)+" selected"+(wp===null||wn===null?"":" · "+signed(wn-wp)+" pp");
 renderChart(base,next,w);
 const shifts=data.storeDeltas[mode].map((v,i)=>[v,i+1]).filter(([,i])=>scope==="all"||Math.floor((i-1)/30)===Number(scope));
 const [maxShift,store]=shifts.reduce((max,it)=>Math.abs(it[0])>Math.abs(max[0])?it:max,[0,0]);
 $("store-result").textContent=store?"Largest store shift: STORE-"+String(store).padStart(3,"0")+" ("+signed(maxShift)+" pp across 16 weeks).":"No store shifts in scope.";
 renderEvidence(scope);
}
for (const [k,[code,name]] of Object.entries(meta)){
 const button=document.createElement("button"), badge=document.createElement("b");button.type="button";
 button.dataset.mode=k;badge.textContent=code;button.append(badge,document.createTextNode(name));
 button.addEventListener("click",()=>{mode=k;render()});$("rail").append(button);
}
$("region").addEventListener("change",render);$("week").addEventListener("input",render);
$("report-window").addEventListener("change",render);$("review-threshold").addEventListener("input",render);
$("restore-build").addEventListener("click",()=>{mode="candidate";$("region").value="all";$("week").value="16";$("report-window").value="all";$("review-threshold").value="2";render();});
$("record-count").textContent=fmt.format(Object.values(data.sources).reduce((a,b)=>a+b,0));
render();
