// admob-main.js - v7, test banner first
async function startAdMob() {
  try {
    var Cap = window.Capacitor;
    if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform()) {
      console.log('AdMob: not native, skip');
      return;
    }
    var AdMob = Cap.Plugins && Cap.Plugins.AdMob;
    if (!AdMob) {
      console.log('AdMob: plugin not loaded yet');
      setTimeout(startAdMob, 1500);
      return;
    }

    try {
      AdMob.addListener('onAdLoaded', function () { console.log('Banner loaded'); });
      AdMob.addListener('onAdFailedToLoad', function (e) { console.log('Banner failed', e); });
    } catch (e) {}

    await AdMob.initialize({ initializeForTesting: true });

    var options = {
      adId: 'ca-app-pub-3940256099942544/6300978111',
      adSize: 'BANNER',
      position: 'BOTTOM_CENTER',
      margin: 0,
      isTesting: true
    };

    if (AdMob.showBanner) {
      await AdMob.showBanner(options);
    } else if (AdMob.createBanner) {
      await AdMob.createBanner(options);
    }
    console.log('AdMob banner shown');
  } catch (e) {
    console.log('AdMob error', e);
  }
}

document.addEventListener('deviceready', function () {
  setTimeout(startAdMob, 1000);
});
window.addEventListener('load', function () {
  setTimeout(startAdMob, 2500);
});
