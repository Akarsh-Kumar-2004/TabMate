import { useCallback, useEffect, useRef, useState } from 'react';

const Recognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

const ERRORS = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser, or type instead.',
  'service-not-allowed': 'Voice input is not allowed here. Type your command instead.',
  'no-speech': "I didn't hear anything. Tap the mic and try again.",
  'audio-capture': 'No microphone was found.',
  network: 'Voice recognition needs an internet connection. Type your command instead.',
};

/** Browser speech-to-text. `onText` receives the final transcript. */
export function useSpeech(onText) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const recognition = useRef(null);
  const callback = useRef(onText);
  callback.current = onText;

  useEffect(() => () => recognition.current?.abort(), []);

  const toggle = useCallback(() => {
    if (!Recognition) return setError('This browser has no voice input. Try Chrome or Edge, or type instead.');
    if (recognition.current) return recognition.current.stop();
    const r = new Recognition();
    r.lang = 'en-IN';
    r.interimResults = true;
    let final = '';
    r.onresult = (event) => {
      let partial = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += chunk;
        else partial += chunk;
      }
      setInterim(final + partial);
    };
    r.onerror = (e) => e.error !== 'aborted' && setError(ERRORS[e.error] || 'Voice input failed. Type your command instead.');
    r.onend = () => {
      recognition.current = null;
      setListening(false);
      setInterim('');
      if (final.trim()) callback.current(final.trim());
    };
    recognition.current = r;
    setError('');
    setListening(true);
    r.start();
  }, []);

  return { supported: Boolean(Recognition), listening, interim, error, toggle };
}
