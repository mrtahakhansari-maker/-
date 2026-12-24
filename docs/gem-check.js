'use strict';

(() => {
  const page = document.getElementById('page-gem-check');
  const video = document.getElementById('gem-video');
  const cameraView = document.getElementById('gem-camera-view');
  const cameraButton = document.getElementById('gem-open-camera');
  const error = document.getElementById('gem-camera-error');
  const photos = document.getElementById('gem-photos');
  const files = document.getElementById('gem-files');
  const switchCamera = document.getElementById('gem-switch-camera');
  const macroButton = document.getElementById('gem-macro');
  const macroHint = document.getElementById('gem-macro-hint');
  const torchButton = document.getElementById('gem-torch');
  const flashButton = document.getElementById('gem-flash');
  const lightMenuButton = document.getElementById('gem-light-menu');
  const cameraFrame = document.getElementById('gem-camera-frame');
  const focusIndicator = document.getElementById('gem-focus-indicator');
  const focusMessage = document.getElementById('gem-focus-message');
  const exposureControl = document.getElementById('gem-exposure-control');
  const exposureSlider = document.getElementById('gem-exposure');
  const expandButton = document.getElementById('gem-expand-camera');
  const fullscreenPhotos = document.getElementById('gem-fullscreen-photos');
  const loading = document.getElementById('gem-loading');
  let stream = null;
  let cameraRequest = 0;
  let cameras = [];
  let currentCamera = '';
  let imageCapture = null;
  let photoSettings = {};
  let focusTimer = null;
  let pendingExposure = null;
  let exposureBusy = false;
  let exposureOperation = null;
  let focusRequestId = 0;
  let flashEnabled = false;
  let expanded = false;
  let photoParent = null;
  let photoNextSibling = null;
  let frameParent = null;
  let frameNextSibling = null;
  let bodyLayout = null;
  let analysisRequest = null;
  const photoFiles = new Map();
  const draftKey = 'prestige-gem-auth-draft-v1';
  const returnKey = 'prestige-return-after-auth';

  function setControlLabel(button, text) {
    (button.querySelector?.('.gem-control-label') || button).textContent = text;
  }

  function setExpanded(value) {
    if (value === expanded) return;
    expanded = value;
    cameraFrame.classList.toggle('is-expanded', value);
    expandButton.setAttribute('aria-pressed', String(value));
    expandButton.setAttribute('aria-label', value ? 'کوچک کردن نمای دوربین' : 'بزرگ کردن نمای دوربین');
    if (value) {
      frameParent = cameraFrame.parentNode;
      frameNextSibling = cameraFrame.nextSibling;
      photoParent = photos.parentNode;
      photoNextSibling = photos.nextSibling;
      fullscreenPhotos.append(photos);
      if (document.body?.append) document.body.append(cameraFrame);
      document.body?.classList.add('gem-camera-open');
      document.documentElement?.classList.add('gem-camera-open');
      if (document.body?.style && typeof window !== 'undefined') {
        const style = document.body.style;
        bodyLayout = { position: style.position, top: style.top, width: style.width, scrollY: window.scrollY };
        style.position = 'fixed';
        style.top = `-${bodyLayout.scrollY}px`;
        style.width = '100%';
      }
    } else if (photoParent) {
      photoParent.insertBefore(photos, photoNextSibling);
      photoParent = null;
      photoNextSibling = null;
      if (frameParent) frameParent.insertBefore(cameraFrame, frameNextSibling);
      frameParent = null;
      frameNextSibling = null;
      document.body?.classList.remove('gem-camera-open');
      document.documentElement?.classList.remove('gem-camera-open');
      if (bodyLayout && document.body?.style) {
        const layout = bodyLayout;
        bodyLayout = null;
        Object.assign(document.body.style, { position: layout.position, top: layout.top, width: layout.width });
        window.scrollTo(0, layout.scrollY);
      }
      if (document.fullscreenElement === cameraFrame) document.exitFullscreen?.().catch(() => {});
    }
  }

  expandButton.addEventListener('click', () => {
    if (expanded) {
      setExpanded(false);
    } else {
      setExpanded(true);
      const request = cameraFrame.requestFullscreen?.();
      request?.catch(() => {});
    }
  });
  document.getElementById('gem-fullscreen-close').addEventListener('click', () => stopCamera());
  document.addEventListener?.('fullscreenchange', () => {
    if (expanded && !document.fullscreenElement) setExpanded(false);
  });
  document.addEventListener?.('keydown', event => {
    if (event.key === 'Escape' && expanded) setExpanded(false);
  });

  function stopCamera(preserveExpanded = false) {
    if (!preserveExpanded) setExpanded(false);
    cameraRequest += 1;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null;
    cameras = [];
    currentCamera = '';
    imageCapture = null;
    photoSettings = {};
    if (focusTimer) clearTimeout(focusTimer);
    focusIndicator.hidden = true;
    focusMessage.hidden = true;
    exposureControl.hidden = true;
    macroHint.hidden = true;
    macroButton.setAttribute('aria-pressed', 'false');
    flashEnabled = false;
    [switchCamera, macroButton, torchButton, flashButton].forEach(button => { button.hidden = true; });
    torchButton.setAttribute('aria-pressed', 'false');
    flashButton.setAttribute('aria-pressed', 'false');
    cameraFrame.classList.remove?.('is-light-menu-open');
    lightMenuButton?.setAttribute('aria-expanded', 'false');
    setControlLabel(torchButton, 'روشن کردن چراغ');
    setControlLabel(flashButton, 'فلش: خاموش');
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

  async function configureCamera(nextStream, request) {
    const track = nextStream.getVideoTracks?.()[0] || nextStream.getTracks()[0];
    if (!track) return;
    currentCamera = track.getSettings?.().deviceId || '';
    try {
      const capabilities = track.getCapabilities?.() || {};
      torchButton.hidden = capabilities.torch !== true || typeof track.applyConstraints !== 'function';
    } catch {}
    try {
      if (navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (request !== cameraRequest || stream !== nextStream) return;
        cameras = devices.filter(device => device.kind === 'videoinput' && device.deviceId);
        switchCamera.hidden = new Set(cameras.map(device => device.deviceId)).size < 2;
      }
    } catch {}
    try {
      if (typeof ImageCapture === 'function') {
        const capture = new ImageCapture(track);
        const capabilities = await capture.getPhotoCapabilities();
        if (request !== cameraRequest || stream !== nextStream) return;
        imageCapture = capture;
        if (Number.isFinite(capabilities.imageWidth?.max)) photoSettings.imageWidth = capabilities.imageWidth.max;
        if (Number.isFinite(capabilities.imageHeight?.max)) photoSettings.imageHeight = capabilities.imageHeight.max;
        if (capabilities.fillLightMode?.includes('flash')) {
          flashButton.hidden = false;
        }
      }
    } catch {}
  }

  async function startCamera(deviceId) {
    stopCamera(true);
    error.hidden = true;
    const request = cameraRequest;
    cameraButton.disabled = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
      const constraints = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } };
      const nextStream = await navigator.mediaDevices.getUserMedia({ video: { ...constraints, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: false });
      if (request !== cameraRequest || !page.classList.contains('active')) {
        nextStream.getTracks().forEach(track => track.stop());
        return;
      }
      stream = nextStream;
      video.srcObject = stream;
      cameraView.hidden = false;
      macroButton.hidden = false;
      await video.play();
      if (request === cameraRequest) {
        cameraButton.textContent = 'بستن دوربین';
        cameraButton.setAttribute('aria-pressed', 'true');
        void configureCamera(nextStream, request);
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
  }

  cameraButton.addEventListener('click', () => {
    if (stream) {
      stopCamera();
      error.hidden = true;
    } else {
      return startCamera();
    }
  });
  switchCamera.addEventListener('click', () => {
    const index = cameras.findIndex(device => device.deviceId === currentCamera);
    const next = cameras[(index + 1) % cameras.length];
    if (next) return startCamera(next.deviceId);
  });

  video.addEventListener('click', async event => {
    const requestId = ++focusRequestId;
    const activeStream = stream;
    const track = activeStream?.getVideoTracks?.()[0];
    if (!track || !video.videoWidth || !video.videoHeight) return;
    clearTimeout(focusTimer);
    focusIndicator.hidden = true;
    focusMessage.hidden = true;
    const settings = track.getSettings?.() || {};
    const capabilities = track.getCapabilities?.() || {};
    const modes = capabilities.focusMode || [];
    const mode = modes.includes('single-shot') ? 'single-shot' : modes.includes('continuous') ? 'continuous' : null;
    const exposureModes = capabilities.exposureMode || [];
    const exposureMode = exposureModes.includes('continuous') ? 'continuous' : exposureModes.includes('single-shot') ? 'single-shot' : null;
    const supported = navigator.mediaDevices.getSupportedConstraints?.().pointsOfInterest === true || Array.isArray(settings.pointsOfInterest);
    const rect = video.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const cover = getComputedStyle(video).objectFit !== 'contain';
    const scale = (cover ? Math.max : Math.min)(rect.width / video.videoWidth, rect.height / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    const offsetX = (rect.width - width) / 2;
    const offsetY = (rect.height - height) / 2;
    const x = (event.clientX - rect.left - offsetX) / width;
    const y = (event.clientY - rect.top - offsetY) / height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const frame = cameraFrame.getBoundingClientRect();
    const left = Math.max(38, Math.min(frame.width - 38, event.clientX - frame.left));
    const top = Math.max(38, Math.min(frame.height - 38, event.clientY - frame.top));
    focusIndicator.style.left = `${left}px`;
    focusIndicator.style.top = `${top}px`;
    focusIndicator.hidden = false;
    focusIndicator.classList.remove('is-confirmed');
    const exposure = capabilities.exposureCompensation;
    const adjustable = exposure && Number.isFinite(exposure.min) && Number.isFinite(exposure.max) && exposure.max > exposure.min && typeof track.applyConstraints === 'function';
    exposureControl.hidden = !adjustable;
    if (adjustable) {
      exposureSlider.min = String(exposure.min);
      exposureSlider.max = String(exposure.max);
      exposureSlider.step = Number.isFinite(exposure.step) && exposure.step > 0 ? String(exposure.step) : 'any';
      exposureSlider.value = String(settings.exposureCompensation ?? Math.max(exposure.min, Math.min(exposure.max, 0)));
      exposureControl.style.left = `${left}px`;
      exposureControl.style.top = `${Math.max(90, Math.min(frame.height - 90, top))}px`;
      exposureControl.classList.toggle('is-left', left + 85 > frame.width);
    }
    if (!adjustable) focusTimer = setTimeout(() => { focusIndicator.hidden = true; }, 2000);
    const showUnavailable = () => {
      focusMessage.textContent = 'این دوربین فوکوس روی نقطهٔ انتخابی را تأیید نمی‌کند.';
      focusMessage.hidden = false;
      setTimeout(() => { if (stream === activeStream) focusMessage.hidden = true; }, 2500);
    };
    if (typeof track.applyConstraints !== 'function') {
      showUnavailable();
      return;
    }
    try {
      pendingExposure = null;
      if (exposureOperation) await exposureOperation;
      if (stream !== activeStream || requestId !== focusRequestId) return;
      const previous = track.getConstraints?.() || {};
      const advanced = (previous.advanced || []).map(({ focusMode, exposureMode, pointsOfInterest, exposureCompensation, ...other }) => other);
      const focus = {};
      if (supported) focus.pointsOfInterest = [{ x, y }];
      if (mode) focus.focusMode = mode;
      if (exposureMode) focus.exposureMode = exposureMode;
      if (adjustable && exposureMode) focus.exposureCompensation = Math.max(exposure.min, Math.min(exposure.max, 0));
      if (!Object.keys(focus).length) {
        showUnavailable();
        return;
      }
      await track.applyConstraints({ ...previous, advanced: [...advanced, focus] });
      if (stream !== activeStream || requestId !== focusRequestId) return;
      const updatedSettings = track.getSettings?.() || {};
      if (adjustable && Number.isFinite(updatedSettings.exposureCompensation)) {
        exposureSlider.value = String(updatedSettings.exposureCompensation);
      }
      if (!supported) {
        showUnavailable();
        return;
      }
      const actual = updatedSettings.pointsOfInterest?.[0];
      if (!actual || Math.abs(actual.x - x) > 0.02 || Math.abs(actual.y - y) > 0.02) {
        showUnavailable();
        return;
      }
      focusIndicator.classList.add('is-confirmed');
    } catch {
      if (stream === activeStream) showUnavailable();
    }
  });

  exposureSlider.addEventListener('input', () => {
    const activeStream = stream;
    const track = activeStream?.getVideoTracks?.()[0];
    const value = Number(exposureSlider.value);
    if (!track || !Number.isFinite(value)) return;
    pendingExposure = { activeStream, track, value };
    if (exposureBusy) return;
    exposureBusy = true;
    exposureOperation = (async () => {
      try {
        while (pendingExposure) {
          const request = pendingExposure;
          pendingExposure = null;
          if (stream !== request.activeStream) continue;
          try {
            const previous = request.track.getConstraints?.() || {};
            const advanced = (previous.advanced || []).map(({ exposureCompensation, ...other }) => other);
            await request.track.applyConstraints({ ...previous, advanced: [...advanced, { exposureCompensation: request.value }] });
            if (stream !== request.activeStream) continue;
            const actual = request.track.getSettings?.().exposureCompensation;
            if (!Number.isFinite(actual) || Math.abs(actual - request.value) > 0.02) throw new Error('Exposure change was not confirmed');
          } catch {
            if (stream === request.activeStream) {
              pendingExposure = null;
              exposureControl.hidden = true;
              focusMessage.textContent = 'تنظیم نور در این دوربین ممکن نشد.';
              focusMessage.hidden = false;
            }
          }
        }
      } finally {
        exposureBusy = false;
        exposureOperation = null;
      }
    })();
  });
  macroButton.addEventListener('click', async () => {
    if (!macroHint.hidden) {
      macroHint.hidden = true;
      macroButton.setAttribute('aria-pressed', 'false');
      return;
    }
    const macro = cameras.find(device => /macro|ماکرو/i.test(device.label) && device.deviceId !== currentCamera);
    if (macro) await startCamera(macro.deviceId);
    if (stream) {
      macroHint.hidden = false;
      macroButton.setAttribute('aria-pressed', 'true');
    }
  });
  torchButton.addEventListener('click', async () => {
    const activeStream = stream;
    const track = activeStream?.getVideoTracks?.()[0] || activeStream?.getTracks()[0];
    if (!track) return;
    const enabled = torchButton.getAttribute('aria-pressed') !== 'true';
    torchButton.disabled = true;
    flashButton.disabled = true;
    try {
      const previous = track.getConstraints?.() || {};
      const advanced = (previous.advanced || []).map(({ torch, ...other }) => other);
      await track.applyConstraints({ ...previous, advanced: [...advanced, { torch: enabled }] });
      if (stream !== activeStream) return;
      if (enabled) {
        flashEnabled = false;
        flashButton.setAttribute('aria-pressed', 'false');
        setControlLabel(flashButton, 'فلش: خاموش');
      }
      torchButton.setAttribute('aria-pressed', String(enabled));
      setControlLabel(torchButton, enabled ? 'خاموش کردن چراغ' : 'روشن کردن چراغ');
    } catch {
      if (stream === activeStream) { error.textContent = 'تغییر وضعیت چراغ دوربین ممکن نشد.'; error.hidden = false; }
    } finally { torchButton.disabled = false; flashButton.disabled = false; }
  });
  lightMenuButton?.addEventListener('click', () => {
    const open = !cameraFrame.classList.contains?.('is-light-menu-open');
    cameraFrame.classList.toggle?.('is-light-menu-open', open);
    lightMenuButton.setAttribute('aria-expanded', String(open));
  });
  flashButton.addEventListener('click', async () => {
    const activeStream = stream;
    const enabled = !flashEnabled;
    if (enabled && torchButton.getAttribute('aria-pressed') === 'true') {
      const track = activeStream?.getVideoTracks?.()[0] || activeStream?.getTracks()[0];
      if (!track) return;
      torchButton.disabled = true;
      flashButton.disabled = true;
      try {
        const previous = track.getConstraints?.() || {};
        const advanced = (previous.advanced || []).map(({ torch, ...other }) => other);
        await track.applyConstraints({ ...previous, advanced: [...advanced, { torch: false }] });
        if (stream !== activeStream) return;
        torchButton.setAttribute('aria-pressed', 'false');
        setControlLabel(torchButton, 'روشن کردن چراغ');
      } catch {
        if (stream === activeStream) { error.textContent = 'خاموش کردن چراغ ممکن نشد؛ فلش فعال نشد.'; error.hidden = false; }
        return;
      } finally { torchButton.disabled = false; flashButton.disabled = false; }
    }
    if (stream !== activeStream || !activeStream) return;
    flashEnabled = enabled;
    flashButton.setAttribute('aria-pressed', String(flashEnabled));
    setControlLabel(flashButton, flashEnabled ? 'فلش: روشن' : 'فلش: خاموش');
  });

  function cropPhoto(source, width, height) {
    const portrait = window.matchMedia('(pointer: coarse), (max-width: 1024px)').matches;
    const ratio = portrait ? 9 / 16 : 16 / 9;
    const cropWidth = Math.min(width, height * ratio);
    const cropHeight = cropWidth / ratio;
    const scale = Math.min(1, 4096 / Math.max(cropWidth, cropHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(cropWidth * scale);
    canvas.height = Math.round(cropHeight * scale);
    canvas.getContext('2d').drawImage(source, (width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Unable to create photo')), 'image/jpeg', 0.95));
  }

  async function takeCameraPhoto(capture, flash, settings) {
    const base = flash ? { fillLightMode: 'flash' } : {};
    try {
      return await capture.takePhoto({ ...base, ...settings });
    } catch (failure) {
      if (!Object.keys(settings).length) throw failure;
      return capture.takePhoto(base);
    }
  }

  function loadCapturedPhoto(blob) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(blob);
      image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Unable to load photo')); };
      image.src = url;
    });
  }

  document.getElementById('gem-capture').addEventListener('click', async () => {
    if (!video.videoWidth || !video.videoHeight) return;
    if ([...photoFiles.values()].filter(photo => photo.source === 'camera').length >= 6) {
      error.textContent = 'حداکثر ۶ عکس با دوربین بگیرید.';
      error.hidden = false;
      return;
    }
    error.hidden = true;
    const activeStream = stream;
    const usingFlash = flashEnabled && imageCapture;
    const captureButton = document.getElementById('gem-capture');
    captureButton.disabled = true;
    try {
      let image = video;
      if (imageCapture && typeof imageCapture.takePhoto === 'function') {
        try {
          image = await loadCapturedPhoto(await takeCameraPhoto(imageCapture, usingFlash, photoSettings));
        } catch (failure) {
          if (usingFlash) throw failure;
        }
      }
      const blob = await cropPhoto(image, image === video ? video.videoWidth : image.naturalWidth, image === video ? video.videoHeight : image.naturalHeight);
      if (stream === activeStream && page.classList.contains('active')) addPhoto(blob, 'camera');
    } catch {
      if (stream === activeStream) { error.textContent = usingFlash ? 'عکس‌برداری با فلش ممکن نشد. فلش را خاموش کنید و دوباره تلاش کنید.' : 'عکس‌برداری ممکن نشد. دوباره تلاش کنید.'; error.hidden = false; }
    } finally {
      captureButton.disabled = false;
    }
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
    result.hidden = true;
    loading.hidden = false;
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
      result.hidden = false;
      result.textContent = data.answer;
      result.style.whiteSpace = 'pre-wrap';
      try { GemHistory.add(session.phone, data.answer); }
      catch { toast('نتیجه نمایش داده شد، اما ذخیره آن در این مرورگر ممکن نبود.', true); }
    } catch (failure) {
      if (failure.name !== 'AbortError') { result.hidden = false; result.textContent = failure.message || 'ارتباط برقرار نشد. دوباره تلاش کنید.'; }
    } finally {
      if (analysisRequest === controller) { analysisRequest = null; submit.disabled = false; loading.hidden = true; }
    }
  });

  function clearSession() {
    sessionStorage.removeItem(draftKey);
    if (analysisRequest) analysisRequest.abort();
    analysisRequest = null;
    loading.hidden = true;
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
