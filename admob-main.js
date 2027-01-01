import {AdMob,BannerAdSize,BannerAdPosition} from '@capacitor-community/admob';
window.showAdMob=async()=>{try{await AdMob.initialize({requestTrackingAuthorization:true});await AdMob.createBanner({adId:'ca-app-pub-1304343909515368/2397852916',adSize:BannerAdSize.BANNER,position:BannerAdPosition.BOTTOM_CENTER,isTesting:true});}catch(e){alert('AdMob err '+e);}};
window.addEventListener('load',()=>setTimeout(()=>window.showAdMob(),1000));
