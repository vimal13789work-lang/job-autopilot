// Voice for the mock interview: speech to text with the browser's Web Speech API (free, built into
// Chrome and Edge; Chrome sends the audio to Google's speech service to turn it into text) and text to
// speech with speechSynthesis (on the device). No keys, no extra libraries.

const Rec = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null;
export const canListen = () => !!Rec();
export const canSpeak = () => typeof globalThis.speechSynthesis !== 'undefined' && typeof globalThis.SpeechSynthesisUtterance !== 'undefined';

// Starts listening. onText(finalText, interimText) is called as the person speaks; finalText grows.
// Returns stop(). Recognition restarts by itself after short pauses until stop() is called.
export function listen({ lang = 'en-IN', onText, onEnd, onError } = {}) {
  const R = Rec();
  if (!R) { onError?.('Voice typing needs Chrome or Edge.'); return () => {}; }
  let stopped = false;
  let finalText = '';
  let rec;
  const start = () => {
    rec = new R();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText = `${finalText} ${t}`.replace(/\s+/g, ' ').trim();
        else interim += t;
      }
      onText?.(finalText, interim.trim());
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      stopped = true;
      onError?.(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone permission was denied. Allow the microphone for this site in the browser settings.' : e.error === 'network' ? 'Voice typing needs the internet.' : `Voice typing stopped (${e.error}).`);
    };
    rec.onend = () => { if (stopped) onEnd?.(finalText); else { try { start(); } catch { onEnd?.(finalText); } } };
    rec.start();
  };
  try { start(); } catch (e) { onError?.(e.message); }
  return () => { stopped = true; try { rec?.stop(); } catch { /* already stopped */ } };
}

// Speaks text. Returns a promise that resolves when speaking ends (or after a safe timeout).
export function speak(text, { lang = 'en-IN', rate = 1 } = {}) {
  if (!canSpeak() || !text) return Promise.resolve();
  const s = globalThis.speechSynthesis;
  s.cancel();
  const u = new SpeechSynthesisUtterance(String(text).slice(0, 1500));
  u.lang = lang;
  u.rate = rate;
  const v = s.getVoices?.().find((x) => x.lang === lang) || s.getVoices?.().find((x) => x.lang?.startsWith(lang.split('-')[0]));
  if (v) u.voice = v;
  return new Promise((resolve) => {
    const words = String(text).split(/\s+/).length;
    const timer = setTimeout(resolve, Math.min(60000, 1500 + words * 420));
    u.onend = () => { clearTimeout(timer); resolve(); };
    u.onerror = () => { clearTimeout(timer); resolve(); };
    s.speak(u);
  });
}
export const stopSpeaking = () => { if (canSpeak()) globalThis.speechSynthesis.cancel(); };

// What to say after an answer is checked: score, verdict and the first thing to improve
export function feedbackSpeech(fb) {
  if (!fb) return '';
  const parts = [`You scored ${fb.score} out of 10.`];
  if (fb.verdict) parts.push(fb.verdict);
  if (fb.strengths?.length) parts.push(`Good: ${fb.strengths[0]}.`);
  if (fb.improve?.length) parts.push(`To improve: ${fb.improve[0].issue}${fb.improve[0].fix ? `. ${fb.improve[0].fix}` : ''}.`);
  return parts.join(' ').replace(/\.\./g, '.');
}
