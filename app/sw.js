/* 예전 앱을 저장해 둔 기기에서 저장본을 지우고 물러난다. 새 앱의 저장본(다른 번호)은 건드리지 않는다 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.delete('trip-maker-1').then(() => self.registration.unregister())));
