/* ============================================================================
 * Hasan Chisthiyya Academy — Sanad 2027 Photo Frame Generator
 * 100% Client-Side Vanilla JavaScript • Image-Only • Zero External Libraries
 * ============================================================================ */

(() => {
  'use strict';

  /* ==========================================================================
   * FRAME CUTOUT CONFIGURATION
   * --------------------------------------------------------------------------
   * Adjust these coordinates if you replace ./assets/frame.png with a custom
   * frame design that has a different size, aspect ratio, or cutout shape.
   *
   * All values are in pixels relative to the native frame image dimensions.
   * ========================================================================== */
  const FRAME_CONFIG = {
    canvasWidth: 3867,           // Native width of assets/frame.png
    canvasHeight: 4898,          // Native height of assets/frame.png
    // Lightweight live editor preview (exact 3867/4898 aspect ratio) for smooth touch/pinch
    previewWidth: 1161,
    previewHeight: 1470,
    // iOS Safari hard-limits canvas area to 16,777,216 px (4096×4096).
    // 3867×4898 = 18.94 MP, so iOS exports cap safely at 15.5 MP while desktop/Android get full native 3867×4898.
    iosMaxExportPixels: 15500000,
    frameSrc: './assets/frame.png?v=2',
    bgColor: '#1C2C5A',          // Royal Navy Blue backdrop matching frame.png

    // Photo cutout geometry:
    //   shape: 'roundedRect' | 'rect' | 'circle'
    // Matched precisely to the transparent rounded-rectangle window in frame.png (3867×4898):
    //   transparent area (alpha==0): x=1073..2793, y=1241..3238 (1721 x 1998), corner radius ~222
    //   with 8px outward bleed tucked safely under the 30px opaque gold border
    cutout: {
      shape: 'roundedRect',
      x: 1065,
      y: 1233,
      width: 1737,
      height: 2014,
      borderRadius: 222,
      // Used if you switch shape to 'circle':
      cx: 1933,
      cy: 2240,
      radius: 860
    },

    // Higher cap preserves sharpness for high-res portraits inside the 1721×1998 cutout (even when zoomed)
    maxSourceDim: 4096,
    iosMaxSourceDim: 3200,

    // Zoom slider range (relative to cover-fit scale = 1.0)
    minZoom: 1,
    maxZoom: 4
  };

  /* ---------- DOM References ---------- */
  const landingView = document.getElementById('landingView');
  const editorView = document.getElementById('editorView');
  const resultView = document.getElementById('resultView');

  const brandHome = document.getElementById('brandHome');
  const previewUploadTrigger = document.getElementById('previewUploadTrigger');
  const photoInput = document.getElementById('photoInput');
  const uploadError = document.getElementById('uploadError');

  const editorCanvas = document.getElementById('editorCanvas');
  const editorCtx = editorCanvas.getContext('2d');
  const exportCanvas = document.getElementById('exportCanvas');
  const exportCtx = exportCanvas.getContext('2d');
  const touchTip = document.getElementById('touchTip');

  const zoomSlider = document.getElementById('zoomSlider');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomOutBtn = document.getElementById('zoomOutBtn');
  const zoomValue = document.getElementById('zoomValue');
  const rotateBtn = document.getElementById('rotateBtn');
  const resetBtn = document.getElementById('resetBtn');

  const generateBtn = document.getElementById('generateBtn');
  const backToHomeBtn = document.getElementById('backToHomeBtn');

  const resultImg = document.getElementById('resultImg');
  const resultMeta = document.getElementById('resultMeta');
  const iosFallbackBox = document.getElementById('iosFallbackBox');
  const downloadBtn = document.getElementById('downloadBtn');
  const shareBtn = document.getElementById('shareBtn');
  const editAgainBtn = document.getElementById('editAgainBtn');
  const changePhotoBtn = document.getElementById('changePhotoBtn');
  const downloadStatus = document.getElementById('downloadStatus');

  const saveModal = document.getElementById('saveModal');
  const modalImg = document.getElementById('modalImg');
  const closeModalBtn = document.getElementById('closeModalBtn');

  /* ---------- Ensure canvases match FRAME_CONFIG ---------- */
  editorCanvas.width = FRAME_CONFIG.previewWidth;
  editorCanvas.height = FRAME_CONFIG.previewHeight;
  exportCanvas.width = FRAME_CONFIG.canvasWidth;
  exportCanvas.height = FRAME_CONFIG.canvasHeight;

  /* ---------- App State ---------- */
  const state = {
    frameImg: null,
    frameReady: false,
    userImg: null,         // Normalized Canvas
    userW: 0,
    userH: 0,
    rotation: 0,           // Degrees: 0, 90, 180, 270
    zoom: 1,               // Multiplier >= 1 relative to cover scale
    offsetX: 0,            // Pan offset in native canvas coordinates
    offsetY: 0,
    resultBlob: null,
    resultUrl: '',
    resultDataUrl: '',
    rafPending: false,
    hasInteracted: false
  };

  /* ---------- Pointer / Pinch Gesture Tracking ---------- */
  const activePointers = new Map();
  let lastDragX = 0;
  let lastDragY = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;

  /* ---------- Environment Detection ---------- */
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isInAppBrowser = /(Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|Twitter|Snapchat|MicroMessenger|wv\))/i.test(ua);

  /* ---------- Helpers ---------- */
  function showView(name) {
    landingView.hidden = name !== 'landing';
    editorView.hidden = name !== 'editor';
    resultView.hidden = name !== 'result';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setUploadError(msg) {
    if (!msg) {
      uploadError.hidden = true;
      uploadError.textContent = '';
      return;
    }
    uploadError.textContent = msg;
    uploadError.hidden = false;
  }

  function getCutoutBounds() {
    const c = FRAME_CONFIG.cutout;
    if (c.shape === 'circle') {
      const size = c.radius * 2;
      return {
        x: c.cx - c.radius,
        y: c.cy - c.radius,
        width: size,
        height: size,
        cx: c.cx,
        cy: c.cy
      };
    }
    return {
      x: c.x,
      y: c.y,
      width: c.width,
      height: c.height,
      cx: c.x + c.width / 2,
      cy: c.y + c.height / 2
    };
  }

  function getRotatedDimensions() {
    const swapped = state.rotation % 180 !== 0;
    return swapped
      ? { w: state.userH, h: state.userW }
      : { w: state.userW, h: state.userH };
  }

  function getCoverScale() {
    const b = getCutoutBounds();
    const { w, h } = getRotatedDimensions();
    if (!w || !h) return 1;
    // Slight bleed avoids hairline gaps around rounded cutout corners
    return Math.max((b.width + 12) / w, (b.height + 12) / h);
  }

  function clampPan() {
    if (!state.userImg) return;
    const b = getCutoutBounds();
    const { w, h } = getRotatedDimensions();
    const scale = getCoverScale() * state.zoom;
    const drawW = w * scale;
    const drawH = h * scale;
    const maxOffsetX = Math.max(0, (drawW - b.width) / 2);
    const maxOffsetY = Math.max(0, (drawH - b.height) / 2);

    if (state.offsetX > maxOffsetX) state.offsetX = maxOffsetX;
    if (state.offsetX < -maxOffsetX) state.offsetX = -maxOffsetX;
    if (state.offsetY > maxOffsetY) state.offsetY = maxOffsetY;
    if (state.offsetY < -maxOffsetY) state.offsetY = -maxOffsetY;
  }

  function updateZoomUI() {
    const z = Math.min(FRAME_CONFIG.maxZoom, Math.max(FRAME_CONFIG.minZoom, state.zoom));
    state.zoom = z;
    zoomSlider.value = z.toFixed(2);
    zoomValue.textContent = z.toFixed(1) + '\u00d7';
  }

  function scheduleRender() {
    if (state.rafPending) return;
    state.rafPending = true;
    requestAnimationFrame(() => {
      state.rafPending = false;
      renderComposition(editorCtx, { isExport: false });
    });
  }

  /* ---------- Preload Frame Overlay ---------- */
  function loadFrameImage() {
    return new Promise((resolve) => {
      if (state.frameReady && state.frameImg) {
        resolve(state.frameImg);
        return;
      }
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        state.frameImg = img;
        state.frameReady = true;
        if (!editorView.hidden) scheduleRender();
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = FRAME_CONFIG.frameSrc;
    });
  }

  /* ---------- Safe Client-Side Photo Loader ---------- */
  function downscaleToCanvas(source, w, h) {
    const maxDim = isIOS ? FRAME_CONFIG.iosMaxSourceDim : FRAME_CONFIG.maxSourceDim;
    let tw = w;
    let th = h;
    if (tw > maxDim || th > maxDim) {
      const ratio = Math.min(maxDim / tw, maxDim / th);
      tw = Math.round(tw * ratio);
      th = Math.round(th * ratio);
    }
    const off = document.createElement('canvas');
    off.width = tw;
    off.height = th;
    const octx = off.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(source, 0, 0, tw, th);
    return { canvas: off, width: tw, height: th };
  }

  function loadImageViaElement(file) {
    return new Promise((resolve, reject) => {
      const objUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(downscaleToCanvas(img, img.naturalWidth || img.width, img.naturalHeight || img.height));
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Unsupported image format. Please choose a JPG, PNG, or WebP photo.'));
      };
      img.src = objUrl;
    });
  }

  async function loadUserFile(file) {
    // Respect EXIF orientation automatically when createImageBitmap supports it
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const normalized = downscaleToCanvas(bitmap, bitmap.width, bitmap.height);
        if (typeof bitmap.close === 'function') bitmap.close();
        return normalized;
      } catch (_) {
        // Fallback for older Safari / Android WebViews
      }
    }
    return loadImageViaElement(file);
  }

  /* ---------- Cutout Clipping Helper ---------- */
  function traceCutoutPath(ctx) {
    const c = FRAME_CONFIG.cutout;
    ctx.beginPath();
    if (c.shape === 'circle') {
      ctx.arc(c.cx, c.cy, c.radius + 1, 0, Math.PI * 2);
    } else if (c.shape === 'roundedRect') {
      const r = Math.min(c.borderRadius || 24, c.width / 2, c.height / 2);
      const x = c.x;
      const y = c.y;
      const w = c.width;
      const h = c.height;
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    } else {
      ctx.rect(c.x, c.y, c.width, c.height);
    }
  }

  /* ---------- Core Composition Renderer (scales native 3867×4898 to target ctx) ---------- */
  function renderComposition(ctx, { isExport = false } = {}) {
    const cw = FRAME_CONFIG.canvasWidth;
    const ch = FRAME_CONFIG.canvasHeight;
    const targetW = ctx.canvas.width;
    const targetH = ctx.canvas.height;
    const b = getCutoutBounds();

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);

    // Map native 3867×4898 coordinates onto preview or export canvas seamlessly
    ctx.scale(targetW / cw, targetH / ch);

    // 1. Solid Royal Navy backdrop matching frame.png
    ctx.fillStyle = FRAME_CONFIG.bgColor;
    ctx.fillRect(0, 0, cw, ch);

    // 2. Clipped user photo inside the rounded cutout window
    if (state.userImg) {
      ctx.save();
      traceCutoutPath(ctx);
      ctx.clip();

      ctx.fillStyle = '#16244b';
      ctx.fillRect(b.x - 12, b.y - 12, b.width + 24, b.height + 24);

      const scale = getCoverScale() * state.zoom;
      ctx.translate(b.cx + state.offsetX, b.cy + state.offsetY);
      ctx.rotate((state.rotation * Math.PI) / 180);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = isExport ? 'high' : 'medium';

      const dw = state.userW * scale;
      const dh = state.userH * scale;
      ctx.drawImage(state.userImg, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }

    // 3. Official frame overlay on top of the cropped photo
    if (state.frameReady && state.frameImg) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(state.frameImg, 0, 0, cw, ch);
    }

    ctx.restore();
  }

  /* ---------- Handle File Selection ---------- */
  async function handleFileSelected(file) {
    setUploadError('');
    if (!file) return;
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.name)) {
      setUploadError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }

    try {
      await loadFrameImage();
      const loaded = await loadUserFile(file);
      state.userImg = loaded.canvas;
      state.userW = loaded.width;
      state.userH = loaded.height;
      state.rotation = 0;
      state.zoom = 1;
      state.offsetX = 0;
      state.offsetY = 0;
      state.hasInteracted = false;

      touchTip.classList.remove('hidden');
      updateZoomUI();
      clampPan();
      showView('editor');
      scheduleRender();
    } catch (err) {
      setUploadError(err && err.message ? err.message : 'Could not open that image. Please try another photo.');
    } finally {
      photoInput.value = '';
    }
  }

  /* ---------- Canvas Pointer & Pinch Events ---------- */
  function canvasScaleRatio() {
    const rect = editorCanvas.getBoundingClientRect();
    return rect.width > 0 ? FRAME_CONFIG.canvasWidth / rect.width : 1;
  }

  function pointerDistance(p1, p2) {
    return Math.hypot(p2.x - p1.x, p2.y - p1.y);
  }

  function hideTipOnce() {
    if (!state.hasInteracted) {
      state.hasInteracted = true;
      touchTip.classList.add('hidden');
    }
  }

  editorCanvas.addEventListener('pointerdown', (e) => {
    if (!state.userImg) return;
    e.preventDefault();
    hideTipOnce();
    try { editorCanvas.setPointerCapture(e.pointerId); } catch (_) {}
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      editorCanvas.classList.add('dragging');
    } else if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      pinchStartDist = pointerDistance(pts[0], pts[1]);
      pinchStartZoom = state.zoom;
    }
  });

  editorCanvas.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId) || !state.userImg) return;
    e.preventDefault();
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      const ratio = canvasScaleRatio();
      const dx = (e.clientX - lastDragX) * ratio;
      const dy = (e.clientY - lastDragY) * ratio;
      lastDragX = e.clientX;
      lastDragY = e.clientY;

      state.offsetX += dx;
      state.offsetY += dy;
      clampPan();
      scheduleRender();
    } else if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const dist = pointerDistance(pts[0], pts[1]);
      if (pinchStartDist > 0) {
        state.zoom = pinchStartZoom * (dist / pinchStartDist);
        updateZoomUI();
        clampPan();
        scheduleRender();
      }
    }
  });

  function endPointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 1) {
      const remaining = Array.from(activePointers.values())[0];
      lastDragX = remaining.x;
      lastDragY = remaining.y;
    }
    if (activePointers.size === 0) {
      editorCanvas.classList.remove('dragging');
      pinchStartDist = 0;
    }
  }

  editorCanvas.addEventListener('pointerup', endPointer);
  editorCanvas.addEventListener('pointercancel', endPointer);
  editorCanvas.addEventListener('pointerleave', (e) => {
    if (activePointers.has(e.pointerId) && e.buttons === 0) endPointer(e);
  });

  // Desktop mouse wheel zoom bonus
  editorCanvas.addEventListener('wheel', (e) => {
    if (!state.userImg) return;
    e.preventDefault();
    hideTipOnce();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    state.zoom += delta;
    updateZoomUI();
    clampPan();
    scheduleRender();
  }, { passive: false });

  /* ---------- Controls ---------- */
  zoomSlider.addEventListener('input', () => {
    hideTipOnce();
    state.zoom = parseFloat(zoomSlider.value) || 1;
    updateZoomUI();
    clampPan();
    scheduleRender();
  });

  zoomInBtn.addEventListener('click', () => {
    state.zoom += 0.2;
    updateZoomUI();
    clampPan();
    scheduleRender();
  });

  zoomOutBtn.addEventListener('click', () => {
    state.zoom -= 0.2;
    updateZoomUI();
    clampPan();
    scheduleRender();
  });

  rotateBtn.addEventListener('click', () => {
    state.rotation = (state.rotation + 90) % 360;
    clampPan();
    scheduleRender();
  });

  resetBtn.addEventListener('click', () => {
    state.zoom = 1;
    state.offsetX = 0;
    state.offsetY = 0;
    updateZoomUI();
    clampPan();
    scheduleRender();
  });

  /* ---------- Generate Final HD PNG ---------- */
  function revokeResultUrl() {
    if (state.resultUrl && state.resultUrl.startsWith('blob:')) {
      URL.revokeObjectURL(state.resultUrl);
    }
    state.resultUrl = '';
  }

  const OUTPUT_FILENAME = 'sanad-2027-hasan-chisthiyya-frame.png';

  function getSafeExportSize() {
    const cw = FRAME_CONFIG.canvasWidth;
    const ch = FRAME_CONFIG.canvasHeight;
    const totalPixels = cw * ch;
    if (isIOS && totalPixels > FRAME_CONFIG.iosMaxExportPixels) {
      const s = Math.sqrt(FRAME_CONFIG.iosMaxExportPixels / totalPixels);
      return { w: Math.floor(cw * s), h: Math.floor(ch * s) };
    }
    return { w: cw, h: ch };
  }

  function exportCanvasToPngBlob(w, h) {
    exportCanvas.width = w;
    exportCanvas.height = h;
    renderComposition(exportCtx, { isExport: true });

    return new Promise((resolve) => {
      if (exportCanvas.toBlob) {
        try {
          exportCanvas.toBlob((b) => resolve(b), 'image/png');
        } catch (_) {
          resolve(null);
        }
      } else {
        resolve(null);
      }
    });
  }

  async function generateFinalImage() {
    if (!state.userImg) return;
    generateBtn.disabled = true;
    const origHTML = generateBtn.innerHTML;
    generateBtn.textContent = 'Generating Full-HD Frame...';

    try {
      await loadFrameImage();

      // Primary export: full native 3867×4898 on desktop/Android, or 15.5 MP safe cap on iOS Safari
      let { w, h } = getSafeExportSize();
      let blob = await exportCanvasToPngBlob(w, h);

      // Automatic fallback if a low-memory device rejects full 18.9 MP canvas encoding
      if (!blob && w * h > FRAME_CONFIG.iosMaxExportPixels) {
        const s = Math.sqrt(FRAME_CONFIG.iosMaxExportPixels / (FRAME_CONFIG.canvasWidth * FRAME_CONFIG.canvasHeight));
        w = Math.floor(FRAME_CONFIG.canvasWidth * s);
        h = Math.floor(FRAME_CONFIG.canvasHeight * s);
        blob = await exportCanvasToPngBlob(w, h);
      }

      revokeResultUrl();
      state.resultBlob = blob;
      state.resultDataUrl = '';

      if (blob) {
        state.resultUrl = URL.createObjectURL(blob);
        resultImg.src = state.resultUrl;
      } else {
        // Last-resort data URL fallback only when toBlob is unavailable/fails
        const dataUrl = exportCanvas.toDataURL('image/png');
        state.resultDataUrl = dataUrl;
        resultImg.src = dataUrl;
      }

      if (resultMeta) {
        const sizeMb = blob ? ` (${(blob.size / (1024 * 1024)).toFixed(1)} MB)` : '';
        resultMeta.textContent = `Full-resolution ${w}\u00d7${h} lossless PNG${sizeMb} \u2022 Created privately on your device`;
      }

      iosFallbackBox.hidden = !(isIOS || isInAppBrowser);
      downloadStatus.hidden = true;

      let canFileShare = false;
      if (blob && navigator.canShare) {
        try {
          const testFile = new File([blob], OUTPUT_FILENAME, { type: 'image/png' });
          canFileShare = navigator.canShare({ files: [testFile] });
        } catch (_) {
          canFileShare = false;
        }
      }
      shareBtn.hidden = !canFileShare;

      showView('result');
    } finally {
      generateBtn.disabled = false;
      generateBtn.innerHTML = origHTML;
    }
  }

  /* ---------- Download & iOS / In-App Fallback ---------- */
  function showStatus(text) {
    downloadStatus.textContent = text;
    downloadStatus.hidden = false;
  }

  function openSaveModal() {
    modalImg.src = state.resultUrl || state.resultDataUrl || resultImg.src;
    saveModal.hidden = false;
  }

  function downloadResult() {
    const href = state.resultUrl || state.resultDataUrl;
    if (!href) return;

    if (isInAppBrowser) {
      openSaveModal();
      showStatus('Long-press the image to save to your gallery.');
      return;
    }

    try {
      const a = document.createElement('a');
      a.href = href;
      a.download = OUTPUT_FILENAME;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      if (isIOS) {
        iosFallbackBox.hidden = false;
        showStatus('Saved! If nothing downloaded, press & hold the image above to Save to Photos.');
      } else {
        showStatus('HD image downloaded successfully!');
      }
    } catch (_) {
      openSaveModal();
    }
  }

  async function shareResult() {
    if (!state.resultBlob || !navigator.share) return;
    try {
      const file = new File([state.resultBlob], OUTPUT_FILENAME, { type: 'image/png' });
      await navigator.share({
        title: 'Sanad 2027 • Hasan Chisthiyya Academy',
        text: '4th Anniversary & Sanad Conferment • Silver Jubilee Celebration (2027 Jan 02, 03)',
        files: [file]
      });
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        openSaveModal();
      }
    }
  }

  /* ---------- Event Wiring ---------- */
  photoInput.addEventListener('change', () => {
    const file = photoInput.files && photoInput.files[0];
    handleFileSelected(file);
  });

  previewUploadTrigger.addEventListener('click', () => photoInput.click());
  previewUploadTrigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      photoInput.click();
    }
  });

  generateBtn.addEventListener('click', generateFinalImage);
  downloadBtn.addEventListener('click', downloadResult);
  shareBtn.addEventListener('click', shareResult);

  editAgainBtn.addEventListener('click', () => {
    showView('editor');
    scheduleRender();
  });

  changePhotoBtn.addEventListener('click', () => photoInput.click());

  backToHomeBtn.addEventListener('click', () => showView('landing'));

  brandHome.addEventListener('click', (e) => {
    e.preventDefault();
    showView('landing');
  });

  closeModalBtn.addEventListener('click', () => {
    saveModal.hidden = true;
  });

  saveModal.addEventListener('click', (e) => {
    if (e.target === saveModal) saveModal.hidden = true;
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !saveModal.hidden) saveModal.hidden = true;
  });

  // Preload official frame right away so opening the editor is instantaneous
  loadFrameImage();
})();
