import type { ComponentType } from 'react';
import { QuietEditorial } from './quietEditorial';
import { FloatingMemories } from './floatingMemories';
import { FromWordsToArt } from './fromWordsToArt';
import { Conservative } from './conservative';

export type Params = { concept: string; pair: '12' | '34'; font: 'serif' | 'sans'; season: 'rose' | 'winter'; variant: string };
export const CONCEPTS: Record<string, ComponentType<Params>> = {
  'quiet-editorial': QuietEditorial,
  'floating-memories': FloatingMemories,
  'from-words-to-art': FromWordsToArt,
  'screens-only': Conservative,
};
