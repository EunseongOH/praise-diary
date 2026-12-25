import type { ArtworkRendererProps } from '../artworkRegistry';
import { FebruaryArtwork } from './FebruaryArtwork';
import type { Art } from './art';
import data from './slots/moon-rabbit.json';

export const MOON_RABBIT: Art = { id: 'moon-rabbit', data, glow: 0.6 };
export const MoonRabbit = (props: ArtworkRendererProps) => <FebruaryArtwork {...props} art={MOON_RABBIT} />;
