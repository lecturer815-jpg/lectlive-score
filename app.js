(function(){
"use strict";
window._lectLiveStarted = true;
var GOOGLE_CLIENT_ID = 'PASTE_YOUR_GOOGLE_CLIENT_ID_HERE';
var APK_FILE = 'app-debug.apk';
var LEAGUES = [
  {id:4328, name:"English Premier League"},
  {id:4335, name:"Spanish La Liga"},
  {id:4332, name:"Italian Serie A"},
  {id:4331, name:"German Bundesliga"},
  {id:4334, name:"French Ligue 1"},
  {id:4329, name:"English League Championship"}
];
var API = "https://www.thesportsdb.com/api/v1/json/123/";
var cache = {};
var state = {loading:false, showY:false, showC:false};

function el(id){ return document.getElementById(id); }
function addDays(date, n){
  var d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}
function dateKeyDash(date){
  var m = String(date.getMonth() + 1);
  var d = String(date.getDate());
  if(m.length < 2) m = "0" + m;
  if(d.length < 2) d = "0" + d;
  return date.getFullYear() + "-" + m + "-" + d;
}
function escapeHTML(v){
  var s = (v === null || v === undefined) ? "" : String(v);
  return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
          .replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function safeImage(url){
  if(!url) return "";
  return /^https:\/\/[^\s"']+$/i.test(url) ? url : "";
}
function parseUTC(str){
  if(!str) return null;
  var s = String(str).trim();
  if(s.indexOf("Z") === -1 && s.indexOf("+") === -1) s = s + "Z";
  var d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
function getJSON(url){
  return new Promise(function(resolve, reject){
    var controller = null;
    var timer = null;
    if("AbortController" in window){
      controller = new AbortController();
      timer = setTimeout(function(){ controller.abort(); }, 8000);
    }
    var opts = {headers:{Accept:"application/json"}};
    if(controller) opts.signal = controller.signal;
    fetch(url, opts).then(function(r){
      if(timer) clearTimeout(timer);
      if(!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(resolve).catch(function(e){
      if(timer) clearTimeout(timer);
      reject(e);
    });
  });
}
function countdownText(ts){
  var diff = ts - Date.now();
  if(diff <= 0) return "Starting now";
  var h = Math.floor(diff / 3600000);
  var m = Math.floor((diff % 3600000) / 60000);
  var s = Math.floor((diff % 60000) / 1000);
  return "Starts in " + h + "h " + m + "m " + s + "s";
}
function normalizeEvent(e, leagueName){
  var date = parseUTC(e.strTimestamp);
  if(!date && e.dateEvent){
    date = parseUTC(e.dateEvent + "T" + (e.strTime || "00:00:00"));
  }
  var ts = date ? date.getTime() : null;
  var now = Date.now();
  var st = String(e.strStatus || "").toUpperCase();
  var completed = st === "FT" || st === "AET" || st === "PEN";
  var live = !completed && ts !== null && st !== "NS" && st !== "PST"
    && ts <= now + 300000 && ts >= now - 150 * 60000;
  var valid = !!date;
  return {
    id: e.idEvent || ((e.idHomeTeam || "h") + "-" + (e.idAwayTeam || "a") + "-" + ts),
    league: e.strLeague || leagueName || "Football",
    home: e.strHomeTeam || "Home",
    away: e.strAwayTeam || "Away",
    homeLogo: safeImage(e.strHomeTeamBadge),
    awayLogo: safeImage(e.strAwayTeamBadge),
    homeTeamId: e.idHomeTeam || null,
    awayTeamId: e.idAwayTeam || null,
    homeScore: (e.intHomeScore === null || e.intHomeScore === undefined) ? "-" : e.intHomeScore,
    awayScore: (e.intAwayScore === null || e.intAwayScore === undefined) ? "-" : e.intAwayScore,
    live: live,
    completed: completed,
    statusRaw: st,
    kickoff: date,
    dateLabel: valid ? date.toLocaleString([], {weekday:"short", day:"numeric", month:"short", hour:"2-digit", minute:"2-digit"}) : "Time unavailable"
  };
}
function fetchDay(date){
  var day = dateKeyDash(date);
  var ttl = (day === dateKeyDash(new Date())) ? 15000 : 300000;
  var c = cache[day];
  if(c && Date.now() - c.t < ttl) return Promise.resolve(c);
  var failures = 0;
  var requests = LEAGUES.map(function(league){
    var url = API + "eventsday.php?d=" + day + "&l=" + league.id;
    return getJSON(url).then(function(data){
      var evs = data.events || [];
      return evs.map(function(e){ return normalizeEvent(e, league.name); });
    }).catch(function(){
      failures++;
      return [];
    });
  });
  return Promise.all(requests).then(function(lists){
    var events = [];
    var seen = {};
    lists.forEach(function(list){
      list.forEach(function(e){
        if(!seen[e.id]){ seen[e.id] = true; events.push(e); }
      });
    });
    events.sort(function(a,b){
      var ta = a.kickoff ? a.kickoff.getTime() : 0;
      var tb = b.kickoff ? b.kickoff.getTime() : 0;
      return ta - tb;
    });
    var out = {events:events, failures:failures, t:Date.now()};
    cache[day] = out;
    return out;
  });
}
function matchHTML(match, extra){
  var score = (match.live || match.completed)
    ? escapeHTML(match.homeScore) + " - " + escapeHTML(match.awayScore)
    : "vs";
  var homeImg = match.homeLogo
    ? '<img src="' + escapeHTML(match.homeLogo) + '" alt="" loading="lazy" style="width:28px;height:28px;vertical-align:middle" onerror="this.remove()">'
    : "";
  var awayImg = match.awayLogo
    ? '<img src="' + escapeHTML(match.awayLogo) + '" alt="" loading="lazy" style="width:28px;height:28px;vertical-align:middle" onerror="this.remove()">'
    : "";
  var headHtml = "";
  var headColor = "inherit";
  var ts = match.kickoff ? match.kickoff.getTime() : 0;
  if(match.completed){
    headHtml = "FT";
  } else if(match.live){
    headColor = "red";
    if(match.statusRaw === "HT"){
      headHtml = "HT";
    } else {
      var mins = ts ? Math.max(0, Math.floor((Date.now() - ts) / 60000)) : 0;
      headHtml = '<span class="liveMin" data-t="' + ts + '" data-st="' + escapeHTML(match.statusRaw) + '">' + mins + ' min</span>';
    }
  } else if(ts){
    headHtml = '<span class="cd" data-t="' + ts + '">' + escapeHTML(countdownText(ts)) + '</span>';
  } else {
    headHtml = escapeHTML(match.dateLabel);
  }
  return '<article class="match matchcard" data-search="'
    + escapeHTML((match.home + " " + match.away + " " + match.league).toLowerCase()) + '">'
    + '<div style="font-size:12px;color:#888">' + escapeHTML(match.league) + '</div>'
    + '<div>' + homeImg + '<span><b>' + escapeHTML(match.home) + '</b></span> '
    + '<span style="font-weight:bold;font-size:18px">' + score + '</span> '
    + '<span><b>' + escapeHTML(match.away) + '</b></span>' + awayImg + '</div>'
    + '<div><span style="font-weight:bold;color:' + headColor + '">' + headHtml + '</span>'
    + '<div style="font-size:12px;color:#888">' + escapeHTML(match.dateLabel) + '</div>'
    + (extra || "")
    + '</div></article>';
}
function renderList(id, matches, emptyText){
  var node = el(id);
  if(!node) return;
  if(matches.length){
    node.innerHTML = matches.map(function(m){ return matchHTML(m); }).join("");
  } else {
    node.innerHTML = "<div>" + escapeHTML(emptyText) + "</div>";
  }
}
function applySearch(){
  var input = el("searchInput");
  var q = ((input && input.value) || "").trim().toLowerCase();
  var nodes = document.querySelectorAll("#liveList .match,#upcomingList .match,#yesterdayList .match,#comingList .match");
  nodes.forEach(function(node){
    node.hidden = !!q && (node.dataset.search || "").indexOf(q) === -1;
  });
}
function winningTip(m){
  var hs = parseInt(m.homeScore, 10);
  var as = parseInt(m.awayScore, 10);
  if(isNaN(hs) || isNaN(as)) return null;
  var t = hs + as;
  var b = hs > 0 && as > 0;
  if(t >= 3 && b) return "Over 2.5 + BTTS";
  if(t >= 3) return "Over 2.5";
  if(t === 2 && b) return "Over 1.5 + BTTS";
  if(t === 2) return "Over 1.5";
  return "Under 2.5";
}
function leagueAvg(events, league){
  var done = events.filter(function(e){ return e.completed && e.league === league; });
  if(!done.length) return 2.4;
  var goals = 0;
  done.forEach(function(e){
    goals += (parseInt(e.homeScore,10) || 0) + (parseInt(e.awayScore,10) || 0);
  });
  return goals / done.length;
}
function fallbackTip(m, allDone){
  var avg = leagueAvg(allDone, m.league);
  var tip = avg >= 2.9 ? "Over 2.5 Goals"
    : avg >= 2.2 ? "BTTS: Yes / Over 1.5"
    : avg >= 1.6 ? "Over 1.5 Goals" : "Under 2.5 Goals";
  return tip + " (League avg " + avg.toFixed(1) + ")";
}
function teamAvgGoals(teamId){
  if(!teamId) return Promise.resolve(null);
  return getJSON(API + "eventslast.php?id=" + teamId).then(function(data){
    var list = data.results || data.events || [];
    var filtered = list.filter(function(x){
      return x.intHomeScore !== null && x.intHomeScore !== undefined;
    }).slice(0,5);
    if(!filtered.length) return null;
    var goals = 0;
    filtered.forEach(function(x){
      goals += (parseInt(x.intHomeScore,10) || 0) + (parseInt(x.intAwayScore,10) || 0);
    });
    return goals / filtered.length;
  }).catch(function(){ return null; });
}
function tipForForm(m, allDone){
  return Promise.all([teamAvgGoals(m.homeTeamId), teamAvgGoals(m.awayTeamId)])
  .then(function(avgs){
    var a = avgs[0], b = avgs[1];
    if(a === null || b === null) return fallbackTip(m, allDone);
    var avg = (a + b) / 2;
    var tip = avg >= 2.8 ? "Over 2.5 Goals"
      : avg >= 2.0 ? "BTTS: Yes / Over 1.5"
      : avg >= 1.4 ? "Over 1.5 Goals" : "Under 2.5 Goals";
    return tip + " (Last5 avg " + avg.toFixed(1) + " goals)";
  }).catch(function(){ return fallbackTip(m, allDone); });
}
function renderAll(todayEvents, yesterdayEvents, tomorrowEvents){
  var now = Date.now();
  var all = todayEvents.concat(tomorrowEvents || []);
  var live = all.filter(function(m){ return m.live; });
  var upcoming = all.filter(function(m){
    return !m.live && !m.completed && m.kickoff
      && m.kickoff.getTime() > now
      && m.kickoff.getTime() <= now + 86400000;
  });
  upcoming.sort(function(a,b){ return a.kickoff.getTime() - b.kickoff.getTime(); });
  renderList("liveList", live, "No live matches at the moment.");
  renderList("upcomingList", upcoming, "No upcoming fixtures in next 24h.");
  if(yesterdayEvents){
    var yesterdayFinished = yesterdayEvents.filter(function(m){ return m.completed; });
    yesterdayFinished.sort(function(a,b){
      var ta = a.kickoff ? a.kickoff.getTime() : 0;
      var tb = b.kickoff ? b.kickoff.getTime() : 0;
      return tb - ta;
    });
    renderList("yesterdayList",
      yesterdayFinished.slice(0, state.showY ? yesterdayFinished.length : 3),
      "No completed matches yesterday.");
    var yBtn = el("showAllYBtn");
    if(yBtn) yBtn.textContent = state.showY ? "Show Less" : "Show All Yesterday (" + yesterdayFinished.length + ")";
    var wonEl = el("wonList");
    if(wonEl){
      var won = [];
      for(var i = 0; i < yesterdayFinished.length && won.length < 5; i++){
        var tip = winningTip(yesterdayFinished[i]);
        if(tip) won.push({m:yesterdayFinished[i], tip:tip});
      }
      wonEl.innerHTML = won.length
        ? won.map(function(x){
            return matchHTML(x.m, '<br><span style="color:green;font-weight:bold">' + escapeHTML(x.tip) + ' - WON</span>');
          }).join("")
        : "No won ticket yesterday";
    }
  }
  applySearch();
}
async function refreshScores(){
  if(state.loading) return;
  state.loading = true;
  try{
    var now = new Date();
    var todayData = await fetchDay(now);
    renderAll(todayData.events, null, []);
    var rest = await Promise.all([fetchDay(addDays(now,-1)), fetchDay(addDays(now,1))]);
    renderAll(todayData.events, rest[0].events, rest[1].events);
  }catch(e){
    console.error("Score refresh failed:", e);
    var ll = el("liveList");
    if(ll && ll.textContent.indexOf("Loading") > -1){
      ll.innerHTML = 'Scores failed to load. Check internet. <button onclick="location.reload()">Tap to Refresh</button>';
    }
  }
  state.loading = false;
}
async function refreshComing(){
  if(!el("comingList")) return;
  var now = Date.now();
  var all = [];
  var requests = LEAGUES.map(function(league){
    return getJSON(API + "eventsnextleague.php?id=" + league.id).then(function(data){
      var evs = data.events || [];
      return evs.map(function(e){ return normalizeEvent(e, league.name); });
    }).catch(function(){ return []; });
  });
  var lists = await Promise.all(requests);
  lists.forEach(function(list){ all = all.concat(list); });
  var seen = {};
  var unique = [];
  all.forEach(function(e){
    if(!seen[e.id]){ seen[e.id] = true; unique.push(e); }
  });
  var coming = unique.filter(function(m){
    return m.kickoff && m.kickoff.getTime() > now + 86400000;
  });
  coming.sort(function(a,b){ return a.kickoff.getTime() - b.kickoff.getTime(); });
  renderList("comingList",
    coming.slice(0, state.showC ? coming.length : 3),
    "No coming games found.");
  var b = el("showAllCBtn");
  if(b) b.textContent = state.showC ? "Show Less" : "Show All Coming (" + coming.length + ")";
  applySearch();
}
async function loadPred(){
  var predEl = el("predList");
  if(!predEl) return;
  try{
    var now = Date.now();
    var todayData = await fetchDay(new Date());
    var tomorrowData = await fetchDay(addDays(new Date(), 1));
    var yesterdayData = await fetchDay(addDays(new Date(), -1));
    var all = todayData.events.concat(tomorrowData.events);
    var upcoming = all.filter(function(m){
      return !m.live && !m.completed && m.kickoff && m.kickoff.getTime() >= now;
    });
    upcoming.sort(function(a,b){ return a.kickoff.getTime() - b.kickoff.getTime(); });
    var preds = upcoming.slice(0,3);
    if(!preds.length){ predEl.innerHTML = "No predictions today"; return; }
    var allDone = yesterdayData.events.concat(todayData.events).filter(function(m){ return m.completed; });
    var tips = await Promise.all(preds.map(function(m){ return tipForForm(m, allDone); }));
    predEl.innerHTML = preds.map(function(m, i){
      return matchHTML(m, '<br><span style="color:green;font-weight:bold">Prediction: ' + escapeHTML(tips[i]) + '</span>');
    }).join("");
  }catch(e){
    predEl.innerHTML = "No predictions now";
  }
}
function loadNews(){
  var target = el("newsList");
  if(!target) return;
  getJSON("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?limit=12")
  .then(function(data){
    var articles = data.articles || [];
    if(!articles.length){ target.textContent = "No football news available right now."; return; }
    var L = JSON.parse(localStorage.getItem("newsLikes") || "{}");
    target.innerHTML = articles.map(function(article){
      var headline = escapeHTML(article.headline || "Football news");
      var desc = escapeHTML(article.description || article.story || "");
      var url = (article.links && article.links.web && article.links.web.href)
        || (article.links && article.links.app && article.links.app.href) || "";
      var image = safeImage((article.images && article.images[0] && article.images[0].url)
        || (article.image && article.image.url)
        || (typeof article.image === "string" ? article.image : ""));
      var id = (article.headline || "news").replace(/[^a-zA-Z0-9]/g,"").slice(0,40);
      var html = '<article class="match card">';
      if(image) html += '<img src="' + escapeHTML(image) + '" alt="" loading="lazy" style="width:100%;max-height:190px;object-fit:cover;border-radius:9px">';
      html += "<h3>" + headline + "</h3><p>" + desc + "</p>";
      if(url) html += '<a href="' + escapeHTML(url) + '" target="_blank" rel="noopener noreferrer">Read full story</a> ';
      html += '<button onclick="likeNews(\'' + id + '\')" style="background:#e91e63;color:#fff;border:0;padding:8px 14px;border-radius:20px;margin-top:8px">Like <span id="lc-' + id + '">' + (L[id] || 0) + '</span></button>';
      html += "</article>";
      return html;
    }).join("");
  }).catch(function(e){
    console.error("News failed:", e);
    target.innerHTML = "Football news is temporarily unavailable.";
  });
}
window.likeNews = function(id){
  var L = JSON.parse(localStorage.getItem("newsLikes") || "{}");
  var liked = JSON.parse(localStorage.getItem("newsLiked") || "{}");
  if(liked[id]) return;
  liked[id] = 1;
  L[id] = (L[id] || 0) + 1;
  localStorage.setItem("newsLikes", JSON.stringify(L));
  localStorage.setItem("newsLiked", JSON.stringify(liked));
  var e = el("lc-" + id);
  if(e) e.textContent = L[id];
};
window.showPage = function(id, btn){
  document.querySelectorAll(".page").forEach(function(p){
    p.classList.toggle("active", p.id === id);
  });
  document.querySelectorAll("nav button").forEach(function(b){
    b.classList.toggle("active", b === btn);
  });
};
window.toggleDark = function(){
  var enabled = document.body.classList.toggle("dark");
  localStorage.setItem("lectlive.dark", enabled ? "1" : "0");
  localStorage.setItem("darkMode", enabled ? "on" : "off");
  var btn = el("darkBtn");
  if(btn) btn.textContent = enabled ? "☀️ Light" : "🌙 Dark";
};
window.openPred = function(){
  var codes = ["K7B9X2","M4P8L1","Z9Q3W5","R6T2Y8","H5N1K4"];
  var input = el("codeInput");
  var entered = ((input && input.value) || "").trim().toUpperCase();
  var msg = el("codeMsg");
  var list = el("predList");
  if(codes.indexOf(entered) > -1){
    if(list) list.style.filter = "none";
    if(msg) msg.innerHTML = '<b style="color:green">Correct! Predictions opened</b>';
  } else if(msg){
    msg.innerHTML = '<b style="color:red">Wrong code. Ask owner on WhatsApp</b>';
  }
};
window.sendContact = function(){
  var nInput = el("cName"), eInput = el("cEmail"), mInput = el("cMsg");
  var n = ((nInput && nInput.value) || "").trim();
  var em = ((eInput && eInput.value) || "").trim();
  var m = ((mInput && mInput.value) || "").trim();
  if(!n || !m){ alert("Write your name and message first"); return; }
  fetch("https://formsubmit.co/ajax/lecturer815@gmail.com", {
    method:"POST",
    headers:{"Content-Type":"application/json","Accept":"application/json"},
    body: JSON.stringify({name:n, email:em, message:m})
  }).then(function(r){
    if(!r.ok) throw new Error("fail");
    alert("Sent. Thank you " + n);
  }).catch(function(){
    location.href = "mailto:lecturer815@gmail.com?subject="
      + encodeURIComponent("App Message from " + n)
      + "&body=" + encodeURIComponent(m + "\nFrom: " + em);
  });
};
async function shareApk(){
  try{
    var r = await fetch(APK_FILE);
    if(!r.ok) throw new Error("no apk");
    var blob = await r.blob();
    var f = new File([blob], APK_FILE, {type:"application/vnd.android.package-archive"});
    if(navigator.canShare && navigator.canShare({files:[f]})){
      await navigator.share({files:[f], title:"LectLive Score"});
      return;
    }
  }catch(e){}
  var data = {title:"LectLive Score", text:"Lecturer App - Live football, predictions and news!", url:location.href};
  try{
    if(navigator.share){ await navigator.share(data); }
    else if(navigator.clipboard){ await navigator.clipboard.writeText(data.url); alert("App link copied."); }
  }catch(e){
    if(e.name !== "AbortError"){
      window.open("https://wa.me/?text=" + encodeURIComponent(data.text + " " + data.url));
    }
  }
}
function initGoogle(){
  var box = el("gBtn");
  if(!box || box.dataset.googleDone) return;
  if(GOOGLE_CLIENT_ID.indexOf("PASTE_") === 0){
    if(box.innerHTML) return;
    box.innerHTML = '<button class="google" id="gFallback">Sign in with Google</button>';
    var fb = el("gFallback");
    if(fb) fb.onclick = function(){
      var n = prompt("Enter your name (Google ID not set yet)");
      if(n){ localStorage.setItem("user", n); box.innerHTML = "Welcome " + n; }
    };
    return;
  }
  var hasGoogle = window.google && google.accounts && google.accounts.id;
  if(!hasGoogle){
    var tries = parseInt(box.dataset.googleTries || "0", 10);
    if(tries < 10){
      box.dataset.googleTries = String(tries + 1);
      setTimeout(initGoogle, 1000);
    }
    return;
  }
  box.dataset.googleDone = "1";
  google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: function(resp){
      try{
        var part = resp.credential.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
        var p = JSON.parse(atob(part));
        localStorage.setItem("userProfile", JSON.stringify(p));
        box.innerHTML = "Welcome " + p.name + "<br>" + (p.email || "");
      }catch(e){ box.innerHTML = "Welcome"; }
    }
  });
  google.accounts.id.renderButton(box, {theme:"outline", size:"large", width:320});
}
function setupAccount(){
  var shareBtn = el("shareBtn");
  if(shareBtn) shareBtn.addEventListener("click", shareApk);
  var notifyBtn = el("notifBtn");
  if(notifyBtn) notifyBtn.addEventListener("click", async function(){
    if(!("Notification" in window)){
      alert("Notifications are not supported on this device.");
      return;
    }
    var permission = await Notification.requestPermission();
    if(permission === "granted"){
      try{ new Notification("Notifications ON", {body:"You will get goal alerts"}); }catch(e){}
      alert("Notifications enabled.");
    } else {
      alert("Denied. Enable: Phone Settings > Apps > LectLive > Notifications ON, or Chrome > Site settings > Notifications > Allow");
    }
  });
}
function setupTheme(){
  var dark = localStorage.getItem("lectlive.dark") === "1" || localStorage.getItem("darkMode") === "on";
  document.body.classList.toggle("dark", dark);
  var btn = el("darkBtn");
  if(btn) btn.textContent = dark ? "☀️ Light" : "🌙 Dark";
}
function tick(){
  document.querySelectorAll(".liveMin").forEach(function(s){
    if(s.dataset.st === "HT") return;
    var t = parseInt(s.dataset.t, 10);
    if(t) s.textContent = Math.max(0, Math.floor((Date.now() - t) / 60000)) + " min";
  });
  document.querySelectorAll(".cd").forEach(function(s){
    var t = parseInt(s.dataset.t, 10);
    if(t) s.textContent = countdownText(t);
  });
}
document.addEventListener("DOMContentLoaded", function(){
  setupAccount();
  setupTheme();
  initGoogle();
  setTimeout(initGoogle, 2000);
  var search = el("searchInput");
  if(search) search.addEventListener("input", applySearch);
  var yBtn = el("showAllYBtn");
  if(yBtn) yBtn.addEventListener("click", function(){ state.showY = !state.showY; refreshScores(); });
  var cBtn = el("showAllCBtn");
  if(cBtn) cBtn.addEventListener("click", function(){ state.showC = !state.showC; refreshComing(); });
  refreshScores();
  setTimeout(loadNews, 3000);
  setTimeout(refreshComing, 6000);
  setTimeout(loadPred, 12000);
  setInterval(refreshScores, 20000);
  setInterval(refreshComing, 300000);
  setInterval(loadPred, 300000);
  setInterval(loadNews, 900000);
  setInterval(tick, 1000);
});
})();
