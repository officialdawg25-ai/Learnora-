// Reads text aloud with the device's own voice. Works without a connection where the device has a voice installed.
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
const WORDS: [RegExp, string][] = [[/−/g, ' minus '], [/×/g, ' times '], [/÷/g, ' divided by '], [/=/g, ' equals '], [/√/g, ' the square root of '], [/²/g, ' squared'], [/³/g, ' cubed'], [/π/g, ' pi '], [/θ/g, ' theta '], [/Ω/g, ' ohms'], [/°C/g, ' degrees Celsius'], [/°/g, ' degrees'], [/m\/s\b/g, 'metres per second'], [/→/g, ' gives '], [/[₀-₉]/g, (c: string) => ` ${c.charCodeAt(0) - 0x2080}`] as unknown as [RegExp, string], [/·/g, ' times ']];
export const spoken = (t: string) => WORDS.reduce((s, [r, w]) => s.replace(r, w), t).replace(/\s+/g, ' ').trim();
export function speak(text: string, onEnd: () => void) {
  const s = window.speechSynthesis; s.cancel(); const u = new SpeechSynthesisUtterance(spoken(text)); u.lang = document.documentElement.lang || 'en-ZA'; u.rate = 0.95; u.onend = onEnd; u.onerror = onEnd; s.speak(u);
}
export const hush = () => { if (canSpeak()) window.speechSynthesis.cancel(); };
