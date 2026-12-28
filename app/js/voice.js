// Запис голосу: мікрофон -> крива -> текст у чернетку.
import { api, addToDraft } from './store.js';
import { t } from './i18n.js';

export class Recorder {
  /** onlevel(0..1) викликається ~16 разів на секунду */
  async start(onlevel) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(t('voice.noMic'));
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (error) {
      throw new Error(t(error.name === 'NotAllowedError' ? 'voice.denied' : 'voice.noMic'));
    }
    if (this.cancelled) return this.release();
    const type = ['audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    this.chunks = [];
    this.media = new MediaRecorder(this.stream, type ? { mimeType: type } : undefined);
    this.media.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.media.start(500);
    this.startedAt = Date.now();

    this.audio = new AudioContext();
    const analyser = this.audio.createAnalyser();
    analyser.fftSize = 1024;
    this.audio.createMediaStreamSource(this.stream).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    this.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      onlevel(Math.min(1, Math.pow(Math.sqrt(sum / data.length) * 5, 0.7)));
    }, 60);
  }

  get recording() { return this.media?.state === 'recording'; }
  get seconds() { return this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0; }

  /** Завершує запис і повертає ArrayBuffer. */
  stop() {
    return new Promise((resolve) => {
      this.media.onstop = async () => {
        this.release();
        resolve(await new Blob(this.chunks, { type: 'audio/webm' }).arrayBuffer());
      };
      this.media.stop();
    });
  }

  cancel() {
    this.cancelled = true;
    if (this.recording) { this.media.onstop = null; this.media.stop(); }
    this.release();
  }

  release() {
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((track) => track.stop());
    if (this.audio && this.audio.state !== 'closed') this.audio.close();
  }
}

/** Розпізнає запис і кладе текст у чернетку key, навіть якщо людина вже на іншому екрані. */
export async function transcribe(buffer, key) {
  const result = await api.transcribeVoice(buffer.slice(0));
  const text = result?.text?.trim();
  if (!text) throw new Error(t('voice.empty'));
  addToDraft(key, { text });
}
