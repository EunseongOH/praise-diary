import type { ArtworkRendererProps } from '../artworkRegistry';
import { FebruaryArtwork } from './FebruaryArtwork';
import type { Art } from './art';
import data from './slots/forget-me-not.json';

export const FORGET_ME_NOT: Art = { id: 'forget-me-not', data, glow: 0.5 };
export const ForgetMeNot = (props: ArtworkRendererProps) => <FebruaryArtwork {...props} art={FORGET_ME_NOT} />;
