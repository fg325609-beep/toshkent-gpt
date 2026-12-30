'use client';

import { useEffect, useRef, useState } from 'react';

// Ovoz bilan yozish — Chat'dagi kabi (/api/stt). Natija onText(matn) ga beriladi.
export function useDictation({ onText, onError }) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState('idle'); // idle | listening | working
  const recRef = useRef(null);
  const cb = useRef({ onText, onError });
  useEffect(() => {
    cb.current = { onText, onError };
  });
  useEffect(() => {
    setSupported(Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder));
    return () => {
      const r = recRef.current;
      if (!r) return;
      r.onstop = null;
      r.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function toggle() {
    if (state === 'working') return;
    if (state === 'listening') {
      recRef.current?.stop();
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      cb.current.onError?.('Mikrofonga ruxsat berilmadi yoki topilmadi.');
      return;
    }
    const type = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
    const rec = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      if (blob.size < 500) return setState('idle');
      setState('working');
      try {
        const audio = await new Promise((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result).split(',')[1]);
          fr.onerror = () => rej(new Error('Ovoz oʻqilmadi'));
          fr.readAsDataURL(blob);
        });
        const r = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio, mimeType: blob.type }) });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.error || 'Ovozni matnga oʻgirib boʻlmadi.');
        if (j?.text) cb.current.onText?.(j.text);
      } catch (e) {
        cb.current.onError?.(e.message);
      } finally {
        setState('idle');
      }
    };
    recRef.current = rec;
    rec.start();
    setState('listening');
  }
  return { supported, state, toggle };
}
