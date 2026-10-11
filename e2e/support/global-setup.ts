/**
 * Writes the fake-microphone WAV before Chromium starts.
 *
 * 1.5 s of a 440 Hz tone, then 4.5 s of silence. Chromium loops the file,
 * so a "tap to record" session hears sound, then >3 s of silence, which
 * triggers the recorder's silence auto-stop.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FAKE_MIC_WAV, E2E_MODE } from './env';

const SAMPLE_RATE = 16_000;
const TONE_SECONDS = 1.5;
const SILENCE_SECONDS = 4.5;
const TONE_HZ = 440;
const AMPLITUDE = 0.6;

function buildWav(): Buffer {
  const toneSamples = Math.round(SAMPLE_RATE * TONE_SECONDS);
  const totalSamples = toneSamples + Math.round(SAMPLE_RATE * SILENCE_SECONDS);
  const dataBytes = totalSamples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM header size
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < toneSamples; i += 1) {
    const value = Math.sin((2 * Math.PI * TONE_HZ * i) / SAMPLE_RATE);
    buffer.writeInt16LE(Math.round(value * AMPLITUDE * 32767), 44 + i * 2);
  }
  return buffer;
}

export default function globalSetup(): void {
  if (E2E_MODE === 'real') {
    if (!fs.existsSync(FAKE_MIC_WAV)) {
      throw new Error(`Real-mode speech sample not found: ${FAKE_MIC_WAV}`);
    }
    return;
  }
  fs.mkdirSync(path.dirname(FAKE_MIC_WAV), { recursive: true });
  fs.writeFileSync(FAKE_MIC_WAV, buildWav());
}
