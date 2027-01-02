// admob-main.js - v7 repaired, verified against @capacitor-community/admob@7 docs
var USE_TEST_ADS = true;
var TEST_BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';
var REAL_BANNER_ID = 'ca-app-pub-1304343909515368/2397852916';
var admobStarted = false;
var admobRetries = 0;

async function startAdMob(){
  if(admobStarted) return;
  var Cap = window.Capacitor;
  if(!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform()){
    console.log('AdMob: not native, skip');
    return;
  }
  var AdMob = Cap.Plugins && Cap.Plugins.AdMob;
  if(!AdMob){
    if(admobRetries < 10){
      admobRetries++;
      setTimeout(startAdMob, 1500);
    } else {
      console.log('AdMob: plugin NOT found. Check package.json admob@7 and cap sync');
    }
    return;
  }
  admobStarted = true;
  try{
    if(AdMob.addListener){
      try{ AdMob.addListener('onBannerAdLoaded', function(){ console.log('Banner loaded'); }); }catch(e){}
      try{ AdMob.addListener('onBannerAdFailedToLoad', function(e){ console.log('Banner failed', e); }); }catch(e){}
    }
  }catch(e){}
  try{
    await AdMob.initialize({
      initializeForTesting: USE_TEST_ADS,
      requestTrackingAuthorization: true
    });
    var options = {
      adId: USE_TEST_ADS ? TEST_BANNER_ID : REAL_BANNER_ID,
      adSize: 'BANNER',
      position: 'BOTTOM_CENTER',
      margin: 0,
      isTesting: USE_TEST_ADS
    };
    if(AdMob.showBanner){
      await AdMob.showBanner(options);
    } else if(AdMob.createBanner){
      await AdMob.createBanner(options);
    }
    console.log('AdMob banner shown, test=' + USE_TEST_ADS);
  }catch(e){
    admobStarted = false;
    console.log('AdMob error', e);
  }
}
document.addEventListener('deviceready', function(){
  setTimeout(startAdMob, 1000);
});
window.addEventListener('load', function(){
  setTimeout(startAdMob, 2500);
});
