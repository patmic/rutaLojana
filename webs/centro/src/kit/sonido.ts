/** Notes made in the browser with Web Audio: nothing to download, and nothing sounds until the visitor touches. */
export type Timbre = 'piano' | 'cuerda' | 'flauta';

let audio: AudioContext | undefined;
let salida: GainNode;

function enciende() {
  if (!audio) {
    audio = new AudioContext();
    salida = new GainNode(audio, { gain: 0.5 });
    salida.connect(audio.createDynamicsCompressor()).connect(audio.destination);
  }
  if (audio.state === 'suspended') void audio.resume();
  return audio;
}

/** Karplus-Strong: a burst of noise that decays inside a loop as long as the string. */
function cuerda(ac: AudioContext, hz: number) {
  const DURA = 2;
  const vuelta = Math.round(ac.sampleRate / hz);
  const muestra = ac.createBuffer(1, ac.sampleRate * DURA, ac.sampleRate);
  const onda = muestra.getChannelData(0);
  for (let i = 0; i < onda.length; i++) {
    onda[i] = i < vuelta ? Math.random() * 2 - 1 : (onda[i - vuelta] + onda[Math.max(0, i - vuelta - 1)]) * 0.498;
  }
  const volumen = new GainNode(ac, { gain: 0.8 });
  volumen.gain.linearRampToValueAtTime(0, ac.currentTime + DURA);
  const fuente = new AudioBufferSourceNode(ac, { buffer: muestra });
  fuente.connect(volumen).connect(salida);
  fuente.start();
}

/** A held note as a sum of harmonics: [multiple of the note, volume, seconds it lasts]. */
function tono(ac: AudioContext, hz: number, ataque: number, armonicos: [number, number, number][]) {
  const t = ac.currentTime;
  armonicos.forEach(([multiplo, fuerza, dura]) => {
    const volumen = new GainNode(ac, { gain: 0 });
    volumen.gain.setValueAtTime(0, t);
    volumen.gain.linearRampToValueAtTime(fuerza, t + ataque);
    volumen.gain.exponentialRampToValueAtTime(0.0008, t + dura);
    const oscila = new OscillatorNode(ac, { frequency: hz * multiplo });
    oscila.connect(volumen).connect(salida);
    oscila.start(t);
    oscila.stop(t + dura);
  });
}

/** Plays a MIDI note (69 is the A of 440 Hz). */
export function suena(nota: number, timbre: Timbre) {
  const ac = enciende();
  const hz = 440 * 2 ** ((nota - 69) / 12);
  if (timbre === 'cuerda') cuerda(ac, hz);
  else if (timbre === 'flauta')
    tono(ac, hz, 0.07, [
      [2, 0.5, 0.9],
      [4, 0.07, 0.9],
    ]);
  else
    tono(ac, hz, 0.006, [
      [1, 0.6, 1.7],
      [2, 0.26, 1.12],
      [3, 0.12, 0.88],
      [4, 0.06, 0.74],
      [5.02, 0.03, 0.65],
    ]);
}
