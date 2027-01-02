(() => {
"use strict";
var GOOGLE_CLIENT_ID = 'PASTE_YOUR_GOOGLE_CLIENT_ID_HERE';
var APK_FILE = 'app-debug.apk';
const LEAGUES = [
  {id:"eng.1", name:"Premier League"},
  {id:"esp.1", name:"La Liga"},
  {id:"ita.1", name:"Serie A"},
  {id:"ger.1", name:"Bundesliga"},
  {id:"fra.1", name:"Ligue 1"},
  {id:"eng.2", name:"Championship"},
  {id:"uefa.champions", name:"Champions League"}
];
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const el = id => document.getElementById(id);
const state = {loading:false, showY:false, showC:false};
const cache = {};
const dateKey = date => {
  const y=date.getFullYear(), m=String(date.getMonth()+1).padStart(2,"0"), d=String(date.getDate()).padStart(2,"0");
  return `${y}${m}${d}`;
};
function addDays(date,n){ var d=new Date(date); d.setDate(d.getDate()+n); return d; }
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeImage = url => /^https:\/\/(a\.espncdn\.com|site\.web\.api\.espn\.com)\//i.test(url || "") ? url : "";
async function getJSON(url){
  const r = await fetch(url,{headers:{Accept:"application/json"}});
  if(!r.ok) throw new Error("HTTP "+r.status);
  return r.json();
}
function normalizeEvent(event, leagueName){
  const comp = event.competitions && event.competitions[0];
  const competitors = (comp && comp.competitors) || [];
  const home = competitors.find(c=>c.homeAway==="home") || competitors[0] || {};
  const away = competitors.find(c=>c.homeAway==="away") || competitors[1] || {};
  const status = (comp && comp.status) || event.status || {};
  const stateCode = (status.type && status.type.state) || "pre";
  const completed = Boolean(status.type && status.type.completed) || stateCode==="post";
  const live = stateCode==="in" && !completed;
  const kickoff = event.date || (comp && comp.date) || null;
  const date = kickoff ? new Date(kickoff) : null;
  const validDate = date && !Number.isNaN(date.getTime());
  const statusText = (status.type && (status.type.shortDetail || status.type.detail)) || status.displayClock || (live?"LIVE":completed?"FT":"Scheduled");
  return {
    id: event.id || `${(home.team||{}).id}-${(away.team||{}).id}-${kickoff}`,
    league: leagueName || "Football",
    home: (home.team && (home.team.displayName||home.team.name)) || "Home",
    away: (away.team && (away.team.displayName||away.team.name)) || "Away",
    homeLogo: safeImage(home.team && home.team.logo),
    awayLogo: safeImage(away.team && away.team.logo),
    homeScore: home.score ?? "—",
    awayScore: away.score ?? "—",
    live, completed, stateCode, statusText,
    kickoff: validDate ? date : null,
    dateLabel: validDate ? date.toLocaleString([],{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}) : "Time unavailable"
  };
}
async function fetchDay(date){
  const day = dateKey(date);
  const isToday = day === dateKey(new Date());
  const ttl = isToday ? 15000 : 300000;
  const c = cache[day];
  if(c && Date.now()-c.t < ttl) return c;
  const results = await Promise.allSettled(LEAGUES.map(async league=>{
    const data = await getJSON(`${ESPN}/${league.id}/scoreboard?dates=${day}&limit=100`);
    return (data.events||[]).map(e=>normalizeEvent(e,league.name));
  }));
  const events=[]; let failures=0;
  results.forEach(r=>{ if(r.status==="fulfilled") events.push(...r.value); else failures++; });
  const unique=[...new Map(events.map(e=>[e.id,e])).values()];
  unique.sort((a,b)=>(a.kickoff?.getTime()||0)-(b.kickoff?.getTime()||0));
  const out={events:unique, failures, t:Date.now()};
  cache[day]=out;
  return out;
}
function matchHTML(match, extra){
  const statusClass = match.live ? "status-live" : match.completed ? "status-finished" : "muted";
  const score = (match.live||match.completed)
    ? `<span class="score" style="font-weight:bold;font-size:18px">${escapeHTML(match.homeScore)} - ${escapeHTML(match.awayScore)}</span>`
    : `<span class="score">vs</span>`;
  const homeImg = match.homeLogo ? `<img src="${match.homeLogo}" alt="" loading="lazy" style="width:28px;height:28px;vertical-align:middle" onerror="this.remove()">` : "";
  const awayImg = match.awayLogo ? `<img src="${match.awayLogo}" alt="" loading="lazy" style="width:28px;height:28px;vertical-align:middle" onerror="this.remove()">` : "";
  const head = match.live ? "🔴 "+match.statusText : match.completed ? "FT · "+match.statusText : match.statusText;
  return `<article class="match matchcard" data-search="${escapeHTML((match.home+" "+match.away+" "+match.league).toLowerCase())}">
    <div class="muted" style="font-size:12px;color:#888">${escapeHTML(match.league)}</div>
    <div class="teams">${homeImg}<span><b>${escapeHTML(match.home)}</b></span> ${score} <span><b>${escapeHTML(match.away)}</b></span>${awayImg}</div>
    <div class="match-meta"><span class="${statusClass}" style="color:${match.live?"red":"inherit"};font-weight:bold">${escapeHTML(head)}</span>
    <div class="muted" style="font-size:12px;color:#888">${escapeHTML(match.dateLabel)}</div>${extra||""}</div>
  </article>`;
}
function renderList(id, matches, emptyText, errorText){
  const node = el(id); if(!node) return;
  node.innerHTML = matches.length ? matches.map(m=>matchHTML(m)).join("") : `<div>${escapeHTML(errorText||emptyText)}</div>`;
}
function applySearch(){
  const input = el("matchSearch") || el("searchInput");
  const q = ((input && input.value) || "").trim().toLowerCase();
  document.querySelectorAll("#liveList .match,#upcomingList .match,#yesterdayList .match,#comingList .match,#todayList .match").forEach(node=>{
    node.hidden = Boolean(q) && !(node.dataset.search||"").includes(q);
  });
}
function winningTip(m){
  const hs=parseInt(m.homeScore), as=parseInt(m.awayScore);
  if(isNaN(hs)||isNaN(as)) return null;
  const t=hs+as, b=hs>0&&as>0;
  if(t>=3&&b) return "Over 2.5 + BTTS";
  if(t>=3) return "Over 2.5";
  if(t===2&&b) return "Over 1.5 + BTTS";
  if(t===2) return "Over 1.5";
  return "Under 2.5";
}
function leagueAvg(events, league){
  const done=events.filter(e=>e.completed&&e.league===league);
  if(!done.length) return 2.4;
  const goals=done.reduce((s,e)=>s+(parseInt(e.homeScore)||0)+(parseInt(e.awayScore)||0),0);
  return goals/done.length;
}
function tipFor(m, allDone){
  const avg=leagueAvg(allDone, m.league);
  const tip = avg>=2.9 ? "Over 2.5 Goals" : avg>=2.2 ? "BTTS: Yes / Over 1.5" : avg>=1.6 ? "Over 1.5 Goals" : "Under 2.5 Goals";
  return tip+" (League avg "+avg.toFixed(1)+")";
}
async function refreshScores(){
  if(state.loading) return;
  state.loading=true;
  const btn=el("refreshBtn"); if(btn) btn.disabled=true;
  try{
    const now=new Date();
    const todayData=await fetchDay(now);
    const yesterdayData=await fetchDay(addDays(now,-1));
    const tomorrowData=await fetchDay(addDays(now,1));
    const all=[...todayData.events,...tomorrowData.events];
    const live=all.filter(m=>m.live);
    const upcoming=all.filter(m=>!m.live&&!m.completed&&m.kickoff&&m.kickoff.getTime()>Date.now()&&m.kickoff.getTime()<=Date.now()+86400000).sort((a,b)=>a.kickoff-b.kickoff);
    const yesterdayFinished=yesterdayData.events.filter(m=>m.completed).sort((a,b)=>b.kickoff-a.kickoff);
    renderList("liveList", live, "No live matches at the moment.", todayData.failures===LEAGUES.length ? "Live scores could not be reached. Check connection." : null);
    renderList("upcomingList", upcoming, "No upcoming fixtures in next 24h.", null);
    renderList("yesterdayList", yesterdayFinished.slice(0,state.showY?yesterdayFinished.length:3), "No completed matches yesterday.", yesterdayData.failures===LEAGUES.length ? "Yesterday could not be reached." : null);
    const yBtn=el("showAllYBtn"); if(yBtn) yBtn.textContent=state.showY?"Show Less":"Show All Yesterday ("+yesterdayFinished.length+")";
    if(el("todayList")){
      const today=[...live,...todayData.events.filter(m=>!m.live&&!m.completed)];
      renderList("todayList", today, "No matches today.", null);
    }
    const wonEl=el("wonList");
    if(wonEl){
      const won=yesterdayFinished.map(m=>({m:m,tip:winningTip(m)})).filter(x=>x.tip).slice(0,5);
      wonEl.innerHTML=won.length ? won.map(x=>matchHTML(x.m,'<br><span style="color:green;font-weight:bold">'+escapeHTML(x.tip)+' - WON ✅</span>')).join("") : "No won ticket yesterday";
    }
    const predEl=el("predList");
    if(predEl){
      const allDone=[...yesterdayData.events,...todayData.events].filter(m=>m.completed);
      const preds=upcoming.slice(0,5);
      predEl.innerHTML=preds.length ? preds.map(m=>matchHTML(m,'<br><span style="color:green;font-weight:bold">Prediction: '+escapeHTML(tipFor(m,allDone))+'</span>')).join("") : "No predictions today";
    }
    const upd=el("updatedAt"); if(upd) upd.textContent="Last updated: "+new Date().toLocaleTimeString();
    applySearch();
  }catch(error){
    console.error("Score refresh failed:",error);
  }finally{
    state.loading=false;
    if(btn) btn.disabled=false;
  }
}
async function refreshComing(){
  if(!el("comingList")) return;
  const now=Date.now(); let all=[];
  for(let i=2;i<=7;i++){ const d=await fetchDay(addDays(new Date(),i)); all=all.concat(d.events); }
  const coming=all.filter(m=>m.kickoff&&m.kickoff.getTime()>now+86400000).sort((a,b)=>a.kickoff-b.kickoff);
  renderList("comingList", coming.slice(0,state.showC?coming.length:3), "No coming games found.", null);
  const b=el("showAllCBtn"); if(b) b.textContent=state.showC?"Show Less":"Show All Coming ("+coming.length+")";
}
async function loadNews(){
  const target=el("newsList"); if(!target) return;
  try{
    const data=await getJSON("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?limit=12");
    const articles=data.articles||[];
    if(!articles.length){ target.textContent="No football news available right now."; return; }
    target.innerHTML=articles.map(article=>{
      const headline=escapeHTML(article.headline||"Football news");
      const desc=escapeHTML(article.description||article.story||"");
      const url=article.links && article.links.web && article.links.web.href;
      const image=safeImage(article.images && article.images[0] && article.images[0].url);
      const id=headline.replace(/[^a-zA-Z0-9]/g,"").slice(0,40);
      return `<article class="match card">${image?`<img src="${image}" alt="" loading="lazy" style="width:100%;max-height:190px;object-fit:cover;border-radius:9px">`:""}<h3>${headline}</h3><p>${desc}</p>${url?`<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Read full story ↗</a>`:""} <button onclick="likeNews('${id}')" style="background:#e91e63;color:#fff;border:0;padding:8px 14px;border-radius:20px;margin-top:8px">❤️ Like <span id="lc-${id}"></span></button></article>`;
    }).join("");
    document.querySelectorAll("[id^='lc-']").forEach(s=>{ const L=JSON.parse(localStorage.getItem("newsLikes")||"{}"); s.textContent=L[s.id.slice(3)]||0; });
  }catch(error){
    console.error("News failed:",error);
    target.innerHTML="Football news is temporarily unavailable.";
  }
}
window.likeNews=function(id){
  const L=JSON.parse(localStorage.getItem("newsLikes")||"{}");
  const liked=JSON.parse(localStorage.getItem("newsLiked")||"{}");
  if(liked[id]) return;
  liked[id]=1; L[id]=(L[id]||0)+1;
  localStorage.setItem("newsLikes",JSON.stringify(L));
  localStorage.setItem("newsLiked",JSON.stringify(liked));
  const e=el("lc-"+id); if(e) e.textContent=L[id];
};
window.showPage=function(id,btn){
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===id));
  document.querySelectorAll("nav button").forEach(b=>b.classList.toggle("active",b===btn));
};
window.toggleDark=function(){
  const enabled=document.body.classList.toggle("dark");
  localStorage.setItem("lectlive.dark",enabled?"1":"0");
  localStorage.setItem("darkMode",enabled?"on":"off");
  const btn=el("darkBtn"); if(btn) btn.textContent=enabled?"☀️ Light":"🌙 Dark";
};
window.openPred=function(){
  const codes=["K7B9X2","M4P8L1","Z9Q3W5","R6T2Y8","H5N1K4"];
  const entered=((el("codeInput")||{}).value||"").trim().toUpperCase();
  const msg=el("codeMsg"); const list=el("predList");
  if(codes.includes(entered)){ if(list) list.style.filter="none"; if(msg) msg.innerHTML='<b style="color:green">Correct! Predictions opened</b>'; }
  else if(msg) msg.innerHTML='<b style="color:red">Wrong code. Ask owner on WhatsApp</b>';
};
window.sendContact=function(){
  const n=((el("cName")||{}).value||"").trim(), em=((el("cEmail")||{}).value||"").trim(), m=((el("cMsg")||{}).value||"").trim();
  if(!n||!m){ alert("Write your name and message first"); return; }
  fetch("https://formsubmit.co/ajax/lecturer815@gmail.com",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({name:n,email:em,message:m})})
  .then(r=>{ if(!r.ok) throw new Error("fail"); alert("Sent ✅ Thank you "+n); })
  .catch(()=>{ location.href="mailto:lecturer815@gmail.com?subject="+encodeURIComponent("App Message from "+n)+"&body="+encodeURIComponent(m+"\nFrom: "+em); });
};
async function shareApk(){
  try{
    const r=await fetch(APK_FILE); if(!r.ok) throw new Error("no apk");
    const blob=await r.blob(); const f=new File([blob],APK_FILE,{type:"application/vnd.android.package-archive"});
    if(navigator.canShare&&navigator.canShare({files:[f]})){ await navigator.share({files:[f],title:"LectLive Score"}); return; }
  }catch(e){}
  const data={title:"LectLive Score",text:"🔥 Lecturer App - Live football, predictions and news!",url:location.href};
  try{ if(navigator.share) await navigator.share(data); else if(navigator.clipboard){ await navigator.clipboard.writeText(data.url); alert("App link copied."); } }
  catch(e){ if(e.name!=="AbortError") window.open("https://wa.me/?text="+encodeURIComponent(data.text+" "+data.url)); }
}
function initGoogle(){
  const box=el("gBtn"); if(!box) return;
  if(GOOGLE_CLIENT_ID.indexOf("PASTE_")===0 || !window.google || !google.accounts || !google.accounts.id){
    if(box.innerHTML) return;
    box.innerHTML='<button class="google" id="gFallback">Sign in with Google</button>';
    const fb=el("gFallback");
    if(fb) fb.onclick=function(){ const n=prompt("Enter your name (Google ID not set yet)"); if(n){ localStorage.setItem("user",n); box.innerHTML="Welcome "+n+" ✅"; } };
    return;
  }
  google.accounts.id.initialize({client_id:GOOGLE_CLIENT_ID,callback:function(resp){
    try{ const p=JSON.parse(atob(resp.credential.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))); localStorage.setItem("userProfile",JSON.stringify(p)); box.innerHTML="Welcome "+p.name+" ✅<br>"+(p.email||""); }catch(e){ box.innerHTML="Welcome ✅"; }
  }});
  google.accounts.id.renderButton(box,{theme:"outline",size:"large",width:320});
}
function setupNavigation(){
  document.querySelectorAll("nav [data-page]").forEach(button=>button.addEventListener("click",()=>{
    document.querySelectorAll(".page").forEach(page=>page.classList.toggle("active",page.id===button.dataset.page));
    document.querySelectorAll("nav button").forEach(item=>item.classList.toggle("active",item===button));
  }));
}
function setupAccount(){
  const input=el("displayName");
  if(input){
    input.value=localStorage.getItem("lectlive.displayName")||"";
    const saveBtn=el("saveName");
    if(saveBtn) saveBtn.addEventListener("click",()=>{
      const name=input.value.trim().slice(0,50);
      localStorage.setItem("lectlive.displayName",name);
      const msg=el("nameMessage"); if(msg) msg.textContent=name?`Saved display name: ${name}`:"Display name cleared.";
    });
  }
  const shareBtn=el("shareBtn");
  if(shareBtn && !shareBtn.getAttribute("onclick")) shareBtn.addEventListener("click",shareApk);
  const notifyBtn=el("notifyBtn")||el("notifBtn");
  if(notifyBtn && !notifyBtn.getAttribute("onclick")) notifyBtn.addEventListener("click",async()=>{
    if(!("Notification" in window)){ alert("Notifications are not supported on this device."); return; }
    const permission=await Notification.requestPermission();
    if(permission==="granted"){ try{ new Notification("🔔 Notifications ON",{body:"You will get goal alerts ⚽"}); }catch(e){} alert("Notifications enabled."); }
    else alert("Denied. Enable: Phone Settings > Apps > LectLive > Notifications ON, or Chrome > Site settings > Notifications > Allow");
  });
}
function setupTheme(){
  const dark=localStorage.getItem("lectlive.dark")==="1"||localStorage.getItem("darkMode")==="on";
  document.body.classList.toggle("dark",dark);
  const btn=el("darkBtn");
  if(btn){
    btn.textContent=dark?"☀️ Light":"🌙 Dark";
    if(!btn.getAttribute("onclick")) btn.addEventListener("click",window.toggleDark);
  }
}
document.addEventListener("DOMContentLoaded",()=>{
  setupNavigation(); setupAccount(); setupTheme(); initGoogle(); setTimeout(initGoogle,2000);
  const refreshBtn=el("refreshBtn"); if(refreshBtn) refreshBtn.addEventListener("click",refreshScores);
  const search=el("matchSearch")||el("searchInput"); if(search) search.addEventListener("input",applySearch);
  const yBtn=el("showAllYBtn"); if(yBtn) yBtn.addEventListener("click",()=>{ state.showY=!state.showY; refreshScores(); });
  const cBtn=el("showAllCBtn"); if(cBtn) cBtn.addEventListener("click",()=>{ state.showC=!state.showC; refreshComing(); });
  refreshScores(); refreshComing(); loadNews();
  setInterval(refreshScores,15000);
  setInterval(refreshComing,300000);
  setInterval(loadNews,15*60*1000);
});
})();
