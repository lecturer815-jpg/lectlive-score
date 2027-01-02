(() => {
  "use strict";

  // ESPN public soccer scoreboard endpoints. League codes are stable ESPN identifiers.
  const LEAGUES = [
    {id:"eng.1", name:"Premier League"},
    {id:"esp.1", name:"La Liga"},
    {id:"ita.1", name:"Serie A"},
    {id:"ger.1", name:"Bundesliga"},
    {id:"fra.1", name:"Ligue 1"}
  ];
  const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
  const $ = id => document.getElementById(id);
  const state = {events:[], loading:false, lastUpdated:null};
  const dateKey = (date) => {
    const y=date.getFullYear(), m=String(date.getMonth()+1).padStart(2,"0"), d=String(date.getDate()).padStart(2,"0");
    return `${y}${m}${d}`;
  };
  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const safeImage = url => /^https:\/\/(a\.espncdn\.com|site\.web\.api\.espn\.com)\//i.test(url || "") ? url : "";

  async function getJSON(url) {
    const response = await fetch(url, {headers:{Accept:"application/json"}});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  function normalizeEvent(event, leagueName) {
    const comp = event.competitions?.[0];
    const competitors = comp?.competitors || [];
    const home = competitors.find(c=>c.homeAway==="home") || competitors[0] || {};
    const away = competitors.find(c=>c.homeAway==="away") || competitors[1] || {};
    const status = comp?.status || event.status || {};
    const stateCode = status.type?.state || "pre";
    const completed = Boolean(status.type?.completed) || stateCode==="post";
    const live = stateCode==="in" && !completed;
    const kickoff = event.date || comp?.date || null;
    const date = kickoff ? new Date(kickoff) : null;
    const validDate = date && !Number.isNaN(date.getTime());
    const statusText = status.type?.shortDetail || status.type?.detail || status.displayClock || (live?"LIVE":completed?"FT":"Scheduled");
    return {
      id:event.id || `${home.team?.id}-${away.team?.id}-${kickoff}`,
      league:leagueName || event.season?.name || "Football",
      home:home.team?.displayName || home.team?.name || "Home",
      away:away.team?.displayName || away.team?.name || "Away",
      homeLogo:safeImage(home.team?.logo),
      awayLogo:safeImage(away.team?.logo),
      homeScore:home.score ?? "—",
      awayScore:away.score ?? "—",
      live, completed, stateCode, statusText,
      kickoff:validDate?date:null,
      dateLabel:validDate?date.toLocaleString([],{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"Time unavailable"
    };
  }

  async function fetchDay(date) {
    const day=dateKey(date);
    const results=await Promise.allSettled(LEAGUES.map(async league=>{
      const data=await getJSON(`${ESPN}/${league.id}/scoreboard?dates=${day}&limit=100`);
      return (data.events||[]).map(event=>normalizeEvent(event,league.name));
    }));
    const events=[];
    let failures=0;
    results.forEach(result=>{
      if(result.status==="fulfilled") events.push(...result.value);
      else failures++;
    });
    const unique=[...new Map(events.map(e=>[e.id,e])).values()];
    unique.sort((a,b)=>(a.kickoff?.getTime()||0)-(b.kickoff?.getTime()||0));
    return {events:unique, failures};
  }

  function matchHTML(match) {
    const statusClass=match.live?"status-live":match.completed?"status-finished":"muted";
    const score=match.live||match.completed
      ? `<span class="score">${escapeHTML(match.homeScore)} - ${escapeHTML(match.awayScore)}</span>`
      : `<span class="score">vs</span>`;
    const homeImg=match.homeLogo?`<img src="${match.homeLogo}" alt="" loading="lazy" onerror="this.remove()">`:"";
    const awayImg=match.awayLogo?`<img src="${match.awayLogo}" alt="" loading="lazy" onerror="this.remove()">`:"";
    return `<article class="match" data-search="${escapeHTML((match.home+" "+match.away+" "+match.league).toLowerCase())}">
      <div class="muted">${escapeHTML(match.league)}</div>
      <div class="teams"><div class="team">${homeImg}<span>${escapeHTML(match.home)}</span></div>${score}<div class="team">${awayImg}<span>${escapeHTML(match.away)}</span></div></div>
      <div class="match-meta"><span class="${statusClass}">${escapeHTML(match.live?"🔴 "+match.statusText:match.completed?"FT · "+match.statusText:match.statusText)}</span>
      <div class="muted">${escapeHTML(match.dateLabel)}</div></div>
    </article>`;
  }

  function renderList(id, matches, emptyText, errorText) {
    const el=$(id);
    if(!el)return;
    el.innerHTML=matches.length?matches.map(matchHTML).join(""):`<div class="${errorText?"error":"empty"}">${escapeHTML(errorText||emptyText)}</div>`;
  }

  function applySearch() {
    const query=($("matchSearch")?.value||"").trim().toLowerCase();
    document.querySelectorAll("#liveList .match,#upcomingList .match,#yesterdayList .match").forEach(node=>{
      node.hidden=Boolean(query)&&!node.dataset.search.includes(query);
    });
  }

  async function refreshScores() {
    if(state.loading)return;
    state.loading=true;
    $("refreshBtn").disabled=true;
    $("liveList").textContent="Loading live matches…";
    try {
      const now=new Date(), yesterday=new Date(now), tomorrow=new Date(now);
      yesterday.setDate(now.getDate()-1); tomorrow.setDate(now.getDate()+1);
      const [todayData,yesterdayData,tomorrowData]=await Promise.all([fetchDay(now),fetchDay(yesterday),fetchDay(tomorrow)]);
      const all=[...todayData.events,...tomorrowData.events];
      const live=all.filter(m=>m.live);
      const upcoming=all.filter(m=>!m.live&&!m.completed&&m.kickoff&&m.kickoff.getTime()>Date.now()).sort((a,b)=>a.kickoff-b.kickoff);
      const finishedToday=todayData.events.filter(m=>m.completed);
      const yesterdayFinished=yesterdayData.events.filter(m=>m.completed);
      state.events=todayData.events;
      renderList("liveList",live,"No live matches at the moment. Fixtures will appear here when matches start.",
        todayData.failures===LEAGUES.length?"Live scores could not be reached. Check your connection and try again.":null);
      renderList("upcomingList",upcoming.slice(0,35),"No upcoming fixtures were returned for today or tomorrow.",
        tomorrowData.failures===LEAGUES.length?"Upcoming fixtures could not be reached.":null);
      renderList("yesterdayList",yesterdayFinished,"No completed matches were returned for yesterday.",
        yesterdayData.failures===LEAGUES.length?"Yesterday's results could not be reached.":null);
      const today=[...live,...finishedToday,...todayData.events.filter(m=>!m.live&&!m.completed)];
      renderList("todayList",today,"No matches were returned for today.",
        todayData.failures===LEAGUES.length?"Today's fixtures could not be reached.":null);
      state.lastUpdated=new Date();
      $("updatedAt").textContent=`Last updated: ${state.lastUpdated.toLocaleTimeString()}`;
      applySearch();
    } catch(error) {
      console.error("Score refresh failed:",error);
      ["liveList","upcomingList","yesterdayList","todayList"].forEach(id=>{
        if($(id))$(id).innerHTML='<div class="error">Unable to load match data. Check your internet connection and refresh.</div>';
      });
    } finally {
      state.loading=false;
      $("refreshBtn").disabled=false;
    }
  }

  async function loadNews() {
    const target=$("newsList");
    try {
      const data=await getJSON("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?limit=12");
      const articles=data.articles||[];
      if(!articles.length){target.textContent="No football news available right now.";return;}
      target.innerHTML=articles.map(article=>{
        const headline=escapeHTML(article.headline||"Football news");
        const desc=escapeHTML(article.description||article.story||"");
        const url=article.links?.web?.href;
        const image=safeImage(article.images?.[0]?.url);
        return `<article class="match">${image?`<img src="${image}" alt="" loading="lazy" style="width:100%;max-height:190px;object-fit:cover;border-radius:9px">`:""}
          <h3>${headline}</h3><p>${desc}</p>${url?`<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Read full story ↗</a>`:""}</article>`;
      }).join("");
    } catch(error) {
      console.error("News load failed:",error);
      target.innerHTML='<div class="error">Football news is temporarily unavailable. Please try again later.</div>';
    }
  }

  function setupNavigation() {
    document.querySelectorAll("nav [data-page]").forEach(button=>button.addEventListener("click",()=>{
      document.querySelectorAll(".page").forEach(page=>page.classList.toggle("active",page.id===button.dataset.page));
      document.querySelectorAll("nav button").forEach(item=>item.classList.toggle("active",item===button));
    }));
  }
  function setupAccount() {
    const input=$("displayName"), saved=localStorage.getItem("lectlive.displayName")||"";
    input.value=saved;
    $("saveName").addEventListener("click",()=>{
      const name=input.value.trim().slice(0,50);
      localStorage.setItem("lectlive.displayName",name);
      $("nameMessage").textContent=name?`Saved display name: ${name}`:"Display name cleared.";
    });
    $("shareBtn").addEventListener("click",async()=>{
      const shareData={title:"LectLive Score",text:"Follow football scores and news with LectLive Score.",url:location.href};
      try { if(navigator.share) await navigator.share(shareData); else if(navigator.clipboard){await navigator.clipboard.writeText(shareData.url);alert("App link copied.");} }
      catch(error){if(error.name!=="AbortError")alert("Sharing is unavailable on this device.");}
    });
    $("notifyBtn").addEventListener("click",async()=>{
      if(!("Notification" in window)){alert("Notifications are not supported on this device.");return;}
      const permission=await Notification.requestPermission();
      alert(permission==="granted"?"Notifications enabled.":"Notification permission was not granted.");
    });
  }
  function setupTheme() {
    const dark=localStorage.getItem("lectlive.dark")==="1";
    document.body.classList.toggle("dark",dark);
    $("darkBtn").textContent=dark?"☀️ Light":"🌙 Dark";
    $("darkBtn").addEventListener("click",()=>{
      const enabled=document.body.classList.toggle("dark");
      localStorage.setItem("lectlive.dark",enabled?"1":"0");
      $("darkBtn").textContent=enabled?"☀️ Light":"🌙 Dark";
    });
  }

  document.addEventListener("DOMContentLoaded",()=>{
    setupNavigation();setupAccount();setupTheme();
    $("refreshBtn").addEventListener("click",refreshScores);
    $("matchSearch").addEventListener("input",applySearch);
    refreshScores();
    loadNews();
    // Refresh scores every 60 seconds; avoid overlapping requests.
    setInterval(refreshScores,60000);
    // Refresh news less frequently to avoid unnecessary requests.
    setInterval(loadNews,15*60*1000);
  });
})();