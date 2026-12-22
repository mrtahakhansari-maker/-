'use strict';
const GemHistory = (() => {
  const key = 'prestige-gem-history-v1';
  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }
  function list(phone) {
    if (!/^09\d{9}$/.test(phone)) return [];
    const items = read()[phone];
    return Array.isArray(items) ? items.filter(item => item && typeof item.answer === 'string' && typeof item.date === 'string').slice(0, 10) : [];
  }
  function add(phone, answer) {
    if (!/^09\d{9}$/.test(phone) || typeof answer !== 'string' || !answer.trim()) throw new Error('نتیجه معتبر نیست.');
    const data = read();
    data[phone] = [{ date: new Date().toISOString(), answer }, ...list(phone)].slice(0, 10);
    localStorage.setItem(key, JSON.stringify(data));
  }
  function clear(phone) {
    if (!/^09\d{9}$/.test(phone)) return;
    const data = read();
    delete data[phone];
    localStorage.setItem(key, JSON.stringify(data));
  }
  return { list, add, clear };
})();
