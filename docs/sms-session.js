'use strict';
const SmsSession = (() => {
  const key = 'prestige-sms-session-v1';
  function clear() {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
  function valid(session) {
    try {
      if (!session || typeof session.token !== 'string' || !/^09\d{9}$/.test(session.phone)) return false;
      const payload = JSON.parse(atob(session.token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
      return payload.phone === session.phone && Number.isInteger(payload.exp) && payload.exp > Math.floor(Date.now() / 1000);
    } catch { return false; }
  }
  function read() {
    try {
      const saved = localStorage.getItem(key) || sessionStorage.getItem(key);
      const session = saved ? JSON.parse(saved) : null;
      if (!valid(session)) { clear(); return null; }
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session));
      sessionStorage.removeItem(key);
      return session;
    } catch { return null; }
  }
  function save(session) {
    if (!valid(session)) throw new Error('اطلاعات ورود معتبر نیست.');
    localStorage.setItem(key, JSON.stringify(session));
    sessionStorage.removeItem(key);
  }
  return { read, save, clear };
})();
