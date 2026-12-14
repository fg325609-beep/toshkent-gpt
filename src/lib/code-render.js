// ============================================================
// v2.9.0: Code rejimi — videoni FOYDALANUVCHI KOMPYUTERIDA render qilish.
//
// Ota sahifa "export" rejimidagi iframe'dan kadrlarni birma-bir so'raydi
// (vaqt virtual — sekin kompyuterda ham silliq 30 kadr/s chiqadi), har bir
// kadrni brauzerning WebCodecs kodeki bilan (odatda videokartaning o'zi)
// H.264 ga siqadi va MP4 fayl yig'adi (mediabunny). Server ishtirok etmaydi.
// Ixtiyoriy: foydalanuvchining musiqasi (MP3/M4A/WAV) — videoga moslab
// kesiladi va oxirida sekin pasayadi.
// ============================================================

const AUDIO_SR = 48000;

/** Brauzer video yozishni qo'llaydimi (WebCodecs bor/yo'q). */
export function canRenderVideo() {
  return typeof window !== 'undefined' && typeof window.VideoEncoder === 'function' && typeof window.createImageBitmap === 'function';
}

function frameRequester(win, token) {
  return (index, time, timeoutMs) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(index === 0 ? 'FIRST_FRAME_TIMEOUT' : 'FRAME_TIMEOUT'));
      }, timeoutMs);
      function onMsg(ev) {
        if (ev.source !== win) return;
        const d = ev.data;
        if (!d || d.__tg !== token || d.index !== index) return;
        if (d.type === 'frame') {
          cleanup();
          resolve(d);
        } else if (d.type === 'frame-error') {
          cleanup();
          reject(new Error(d.message || 'Kadr chizilmadi'));
        }
      }
      function cleanup() {
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
      }
      window.addEventListener('message', onMsg);
      win.postMessage({ __tg: token, type: 'frame', index, time }, '*');
    });
}

async function prepareAudio(file, duration, numberOfChannels = 2) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || typeof window.OfflineAudioContext !== 'function') return null;
  const ac = new AC();
  let decoded;
  try {
    decoded = await ac.decodeAudioData(await file.arrayBuffer());
  } finally {
    ac.close?.();
  }
  const length = Math.ceil(duration * AUDIO_SR);
  const off = new OfflineAudioContext(numberOfChannels, length, AUDIO_SR);
  const src = off.createBufferSource();
  src.buffer = decoded;
  const gain = off.createGain();
  const fade = Math.min(1.5, duration / 4);
  gain.gain.setValueAtTime(0, 0);
  gain.gain.linearRampToValueAtTime(1, 0.25);
  gain.gain.setValueAtTime(1, Math.max(0.3, duration - fade));
  gain.gain.linearRampToValueAtTime(0, duration);
  src.connect(gain).connect(off.destination);
  src.start(0);
  const rendered = await off.startRendering();
  // 1 soniyalik bo'laklar — video kadrlari bilan aralash (interleave) qo'shiladi.
  const chunks = [];
  for (let start = 0; start < length; start += AUDIO_SR) {
    const len = Math.min(AUDIO_SR, length - start);
    const b = new AudioBuffer({ length: len, numberOfChannels, sampleRate: AUDIO_SR });
    for (let ch = 0; ch < numberOfChannels; ch++) b.copyToChannel(rendered.getChannelData(ch).subarray(start, start + len), ch);
    chunks.push(b);
  }
  return chunks;
}

/**
 * iframe — "export" rejimida yuklangan va 'ready' xabarini yuborgan iframe.
 * onProgress({ frame, total, fps, eta }) ; signal — AbortSignal (To'xtatish).
 * Natija: { blob, ext, mime, codec, withAudio, seconds }
 */
export async function renderVideo({ iframe, token, width, height, fps, duration, audioFile, onProgress, signal }) {
  const mb = await import('mediabunny');
  const { Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, AudioBufferSource, QUALITY_HIGH, getFirstEncodableVideoCodec, getFirstEncodableAudioCodec } = mb;

  const vcodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height, quality: QUALITY_HIGH, frameRate: fps });
  if (!vcodec) throw new Error('UNSUPPORTED');
  const isMp4 = vcodec === 'avc';
  const format = isMp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat();
  const output = new Output({ format, target: new BufferTarget() });

  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d', { alpha: false });
  const video = new CanvasSource(canvas, { codec: vcodec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });

  let audioChunks = null;
  let audio = null;
  if (audioFile) {
    const acodec = await getFirstEncodableAudioCodec(isMp4 ? ['aac', 'opus'] : ['opus', 'vorbis'], { numberOfChannels: 2, sampleRate: AUDIO_SR }).catch(() => null);
    if (acodec) {
      audioChunks = await prepareAudio(audioFile, duration).catch(() => null);
      if (audioChunks?.length) {
        audio = new AudioBufferSource({ codec: acodec, bitrate: QUALITY_HIGH });
        output.addAudioTrack(audio);
      }
    }
  }

  await output.start();
  const total = Math.max(1, Math.round(duration * fps));
  const request = frameRequester(iframe.contentWindow, token);
  const t0 = performance.now();
  let audioNext = 0;
  let pending = request(0, 0, 20000);
  try {
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new DOMException('Toʻxtatildi', 'AbortError');
      const d = await pending;
      if (i + 1 < total) pending = request(i + 1, (i + 1) / fps, 10000);
      // Kanvasga "contain" qilib chizamiz (o'lcham mos kelmasa ham cho'zilmaydi).
      const bw = d.bitmap.width;
      const bh = d.bitmap.height;
      const s = Math.min(width / bw, height / bh);
      const dw = Math.round(bw * s);
      const dh = Math.round(bh * s);
      if (dw !== width || dh !== height) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(d.bitmap, Math.round((width - dw) / 2), Math.round((height - dh) / 2), dw, dh);
      d.bitmap.close?.();
      // Ovoz bo'laklari video vaqtidan 1 soniya oldinda boradi.
      while (audio && audioNext < audioChunks.length && audioNext <= i / fps + 1) {
        await audio.add(audioChunks[audioNext]);
        audioNext += 1;
      }
      await video.add(i / fps, 1 / fps);
      const elapsed = (performance.now() - t0) / 1000;
      const done = i + 1;
      const rate = done / Math.max(elapsed, 0.001);
      onProgress?.({ frame: done, total, fps: rate, eta: (total - done) / Math.max(rate, 0.01) });
    }
    while (audio && audioNext < audioChunks.length) {
      await audio.add(audioChunks[audioNext]);
      audioNext += 1;
    }
    video.close();
    audio?.close();
    await output.finalize();
  } catch (err) {
    pending?.catch?.(() => {});
    await output.cancel().catch(() => {});
    throw err;
  }
  const buffer = output.target.buffer;
  const mime = format.mimeType || (isMp4 ? 'video/mp4' : 'video/webm');
  return {
    blob: new Blob([buffer], { type: mime }),
    ext: isMp4 ? 'mp4' : 'webm',
    mime,
    codec: vcodec,
    withAudio: Boolean(audio),
    seconds: (performance.now() - t0) / 1000,
  };
}
