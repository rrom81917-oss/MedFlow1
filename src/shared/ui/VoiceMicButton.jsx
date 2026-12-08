// shared/ui/VoiceMicButton.jsx
// Extracted verbatim from App.jsx (refactor Phase 3).

import React, { useState } from 'react';
import { transcribeToMedicalEnglish } from '../../services/ai';
import { Activity, Mic } from 'lucide-react';
import { showToast } from './toast';

export function VoiceMicButton({ onText }) {
  const [state, setState] = useState('idle'); // idle | recording | processing
  const recRef = React.useRef(null);
  const chunksRef = React.useRef([]);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const finalMime = rec.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });

        if (!chunksRef.current.length || blob.size === 0) {
          showToast('No voice captured. Please speak and try again.');
          setState('idle');
          return;
        }

        setState('processing');
        try {
          const text = await transcribeToMedicalEnglish(blob);
          if (text) onText(text);
          else showToast('No speech detected.');
        } catch (e) {
          console.error(e);
          showToast(e.message || 'Voice conversion failed. Please try again.');
        } finally {
          setState('idle');
        }
      };

      recRef.current = rec;
      rec.start();
      setState('recording');
    } catch (err) {
      console.error('Mic error:', err);
      showToast('Please allow microphone permission. Microphone access denied or unavailable. Please check your browser settings.');
      setState('idle');
    }
  };

  const stop = () => {
    if (recRef.current && recRef.current.state !== 'inactive') {
      recRef.current.stop();
    }
  };

  return (
    <button
      type="button"
      onClick={state === 'recording' ? stop : state === 'idle' ? start : undefined}
      title={state === 'recording' ? 'Stop' : 'Voice (Gemini AI)'}
      className={`absolute top-1 right-1 w-7 h-7 rounded-full flex items-center justify-center border text-xs ${
        state === 'recording'
          ? 'bg-red-600 text-white border-red-600 animate-pulse'
          : state === 'processing'
          ? 'bg-amber-100 text-amber-700 border-amber-300'
          : 'bg-white text-gray-500 border-gray-300 hover:text-indigo-600 hover:border-indigo-400'
      }`}
    >
      {state === 'processing' ? <Activity size={13} className="animate-spin" /> : <Mic size={13} />}
    </button>
  );
}
