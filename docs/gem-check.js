'use strict';

(() => {
  const page = document.getElementById('page-gem-check');
  const video = document.getElementById('gem-video');
  const cameraView = document.getElementById('gem-camera-view');
  const cameraButton = document.getElementById('gem-open-camera');
  const error = document.getElementById('gem-camera-error');
  const photos = document.getElementById('gem-photos');
  const files = document.getElementById('gem-files');
  let stream = null;
  let cameraRequest = 0;
  let analysisRequest = null;
  const photoFiles = new Map();
  const draftKey = 'prestige-gem-auth-draft-v1';
  const returnKey = 'prestige-return-after-auth';

  function stopCamera() {
    cameraRequest += 1;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    cameraView.hidden = true;
    cameraButton.textContent = 'باز کردن دوربین';
    cameraButton.setAttribute('aria-pressed', 'false');
    cameraButton.disabled = false;
  }

  function addPhoto(blob, source) {
    if (!blob.type.startsWith('image/')) return;
    if ([...photoFiles.values()].filter(photo => photo.source === source).length >= (source === 'camera' ? 6 : 4)) return;
    const url = URL.createObjectURL(blob);
    const figure = document.createElement('figure');
    const image = document.createElement('img');
    const remove = document.createElement('button');
    image.src = url;
    image.alt = 'عکس گوهر';
    remove.type = 'button';
    remove.className = 'btn btn-ghost btn-sm';
    remove.textContent = 'حذف عکس';
    remove.addEventListener('click', () => {
      URL.revokeObjectURL(url);
      photoFiles.delete(url);
      figure.remove();
    });
    figure.dataset.url = url;
    photoFiles.set(url, { blob, source });
    figure.append(image, remove);
    photos.append(figure);
  }

  cameraButton.addEventListener('click', async () => {
    if (stream) {
      stopCamera();
      error.hidden = true;
      return;
    }
    stopCamera();
    error.hidden = true;
    const request = cameraRequest;
    cameraButton.disabled = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
      const nextStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (request !== cameraRequest || !page.classList.contains('active')) {
        nextStream.getTracks().forEach(track => track.stop());
        return;
      }
      stream = nextStream;
      video.srcObject = stream;
      cameraView.hidden = false;
      await video.play();
      if (request === cameraRequest) {
        cameraButton.textContent = 'بستن دوربین';
        cameraButton.setAttribute('aria-pressed', 'true');
      }
    } catch {
      if (request === cameraRequest) {
        stopCamera();
        error.textContent = 'دوربین در دسترس نیست. مجوز دوربین و اتصال امن را بررسی کنید یا از فایل‌ها عکس انتخاب کنید.';
        error.hidden = false;
      }
    } finally {
      if (request === cameraRequest) cameraButton.disabled = false;
    }
  });

  document.getElementById('gem-capture').addEventListener('click', () => {
    if (!video.videoWidth || !video.videoHeight) return;
    if ([...photoFiles.values()].filter(photo => photo.source === 'camera').length >= 6) {
      error.textContent = 'حداکثر ۶ عکس با دوربین بگیرید.';
      error.hidden = false;
      return;
    }
    error.hidden = true;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 2048 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => { if (blob && page.classList.contains('active')) addPhoto(blob, 'camera'); }, 'image/jpeg', 0.88);
  });
  files.addEventListener('change', () => {
    const selected = [...files.files];
    const existing = [...photoFiles.values()].filter(photo => photo.source === 'file').length;
    if (selected.length + existing > 4) {
      error.textContent = 'حداکثر ۴ عکس از فایل‌ها انتخاب کنید.';
      error.hidden = false;
    } else {
      error.hidden = true;
      selected.forEach(file => addPhoto(file, 'file'));
    }
    files.value = '';
  });

  const simple = document.getElementById('gem-simple');
  const professional = document.getElementById('gem-professional');
  const professionalFields = document.getElementById('gem-professional-fields');
  function setMode(isProfessional) {
    professionalFields.hidden = !isProfessional;
    document.getElementById('gem-appearance-label').textContent = isProfessional ? 'رنگ گوهر چیست؟' : 'رنگ و طرح';
    document.getElementById('gem-inclusions-label').textContent = isProfessional ? 'اینکلوژن گوهر چیست؟' : 'آنچه در سطح یا داخل گوهر می‌بینید';
    simple.setAttribute('aria-pressed', String(!isProfessional));
    professional.setAttribute('aria-pressed', String(isProfessional));
    simple.className = 'btn ' + (isProfessional ? 'btn-ghost' : 'btn-primary');
    professional.className = 'btn ' + (isProfessional ? 'btn-primary' : 'btn-ghost');
  }
  simple.addEventListener('click', () => setMode(false));
  professional.addEventListener('click', () => setMode(true));
  const result = document.getElementById('gem-result');
  const submit = document.querySelector('#gem-form button[type="submit"]');
  const endpoint = 'https://prestige-gemologist.vercel.app/api/gem-check';
  function encodePhoto(blob) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(blob);
      image.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, 700 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.65));
      };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('خواندن عکس ممکن نیست.')); };
      image.src = url;
    });
  }
  async function goToLogin(form) {
    sessionStorage.setItem(returnKey, '#gem-check');
    try {
      const entries = [...photoFiles.values()];
      const images = await Promise.all(entries.map(photo => encodePhoto(photo.blob)));
      if (!page.classList.contains('active') || sessionStorage.getItem(returnKey) !== '#gem-check') return;
      const fields = Object.fromEntries(new FormData(form));
      sessionStorage.setItem(draftKey, JSON.stringify({ images, sources: entries.map(photo => photo.source), fields, professional: !professionalFields.hidden }));
    } catch {
      try { sessionStorage.removeItem(draftKey); } catch {}
      toast('عکس‌ها در این صفحه می‌مانند، اما ممکن است با بارگذاری دوباره پاک شوند.', true);
    }
    if (page.classList.contains('active') && sessionStorage.getItem(returnKey) === '#gem-check') location.hash = '#login';
  }
  function restoreAuthDraft() {
    if (sessionStorage.getItem(returnKey) !== '#gem-check') return;
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (!draft || !Array.isArray(draft.images) || !Array.isArray(draft.sources)) return;
      const form = document.getElementById('gem-form');
      draft.images.forEach((image, index) => {
        const source = draft.sources[index];
        if (!['camera', 'file'].includes(source) || typeof image !== 'string' || !image.startsWith('data:image/jpeg;base64,')) return;
        const bytes = Uint8Array.from(atob(image.split(',')[1]), character => character.charCodeAt(0));
        addPhoto(new Blob([bytes], { type: 'image/jpeg' }), source);
      });
      for (const [name, value] of Object.entries(draft.fields || {})) {
        const field = form.elements.namedItem(name);
        if (field && typeof value === 'string') field.value = value;
      }
      setMode(draft.professional === true);
    } catch {
      sessionStorage.removeItem(draftKey);
    }
  }
  restoreAuthDraft();
  document.getElementById('gem-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const session = SmsSession.read();
    if (!session?.token) {
      submit.disabled = true;
      try { await goToLogin(form); } finally { submit.disabled = false; }
      return;
    }
    if (analysisRequest) return;
    result.hidden = false;
    result.textContent = '';
    const selectedPhotos = [...photoFiles.values()];
    const cameraCount = selectedPhotos.filter(photo => photo.source === 'camera').length;
    const fileCount = selectedPhotos.filter(photo => photo.source === 'file').length;
    if (cameraCount > 0 && (cameraCount < 3 || cameraCount > 6)) {
      result.textContent = 'برای عکس‌های دوربین، حداقل ۳ و حداکثر ۶ عکس بگیرید.';
      return;
    }
    if ((!cameraCount && !fileCount) || fileCount > 4) {
      result.textContent = 'از فایل‌ها ۱ تا ۴ عکس انتخاب کنید یا با دوربین ۳ تا ۶ عکس بگیرید.';
      return;
    }
    const controller = new AbortController();
    analysisRequest = controller;
    submit.disabled = true;
    result.textContent = 'در حال بررسی عکس‌ها…';
    const fields = new FormData(form);
    try {
      const photos = await Promise.all(selectedPhotos.map(photo => encodePhoto(photo.blob)));
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, signal: controller.signal,
        body: JSON.stringify({
          photos, photoSources: selectedPhotos.map(photo => photo.source), appearance: fields.get('appearance'), transparency: fields.get('transparency'), inclusions: fields.get('inclusions'),
          mode: professionalFields.hidden ? 'ordinary' : 'professional',
          measurements: { sg: fields.get('sg'), ri: fields.get('ri'), polariscope: fields.get('polariscope') },
          language: localStorage.getItem('prestige-language') || 'fa'
        })
      });
      const data = await response.json();
      if (response.status === 401) {
        SmsSession.clear();
        await goToLogin(form);
        return;
      }
      if (!response.ok) throw new Error(data.error || 'بررسی انجام نشد.');
      result.textContent = data.answer;
      result.style.whiteSpace = 'pre-wrap';
      try { GemHistory.add(session.phone, data.answer); }
      catch { toast('نتیجه نمایش داده شد، اما ذخیره آن در این مرورگر ممکن نبود.', true); }
    } catch (failure) {
      if (failure.name !== 'AbortError') result.textContent = failure.message || 'ارتباط برقرار نشد. دوباره تلاش کنید.';
    } finally {
      if (analysisRequest === controller) { analysisRequest = null; submit.disabled = false; }
    }
  });

  function clearSession() {
    sessionStorage.removeItem(draftKey);
    if (analysisRequest) analysisRequest.abort();
    analysisRequest = null;
    submit.disabled = false;
    stopCamera();
    [...photos.children].forEach(figure => URL.revokeObjectURL(figure.dataset.url));
    photoFiles.clear();
    photos.replaceChildren();
    document.getElementById('gem-form').reset();
    document.getElementById('gem-result').hidden = true;
    error.hidden = true;
    setMode(false);
  }
  window.addEventListener('hashchange', () => {
    const destination = location.hash.split('?')[0];
    const returningAfterAuth = sessionStorage.getItem('prestige-return-after-auth') === '#gem-check';
    if (destination === '#gem-check') {
      sessionStorage.removeItem(draftKey);
      return;
    }
    if (returningAfterAuth && ['#login', '#register', '#register-profile', '#account'].includes(destination)) {
      stopCamera();
      return;
    }
    sessionStorage.removeItem('prestige-return-after-auth');
    clearSession();
  });
  window.addEventListener('pagehide', () => {
    if (sessionStorage.getItem(returnKey) === '#gem-check') stopCamera();
    else clearSession();
  });
})();
