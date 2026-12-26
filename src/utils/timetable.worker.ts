import { generateWeek, type GenerationInput } from './generateWeek.ts';

self.onmessage = ({ data }: MessageEvent<GenerationInput>) => {
  self.postMessage(generateWeek(data));
};
