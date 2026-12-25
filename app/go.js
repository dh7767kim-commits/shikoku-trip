/* 예전 주소로 온 사람을 새 앱으로 보낸다. 저장한 여행은 같은 도메인이라 그대로 보인다 */
const go = () => location.replace('https://dh7767kim-commits.github.io/trip-maker/' + location.search + location.hash);
('serviceWorker' in navigator ? navigator.serviceWorker.getRegistration('./').then(r => r && r.unregister()) : Promise.resolve()).catch(() => { }).then(go);
