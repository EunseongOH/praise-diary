import { useEffect, useRef } from 'react';
import { ArtworkSlot } from '../src/graphics/ArtworkSlot';
import { themeFor } from '../src/data/themes';
import type { FirstRecord } from './guest/first-record.mjs';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource/gowun-batang/400.css';
import '../src/styles/tokens.css';
import '../src/styles/app.css';
import '../src/styles/components.css';
export default function FirstArtwork({ record, onPaint }: { record: FirstRecord; onPaint: () => void }) {
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    // A real nonempty canvas pixel, not merely a mounted component, is the QA paint signal.
    const timer=window.setInterval(()=>{
      const c=root.current?.querySelector<HTMLCanvasElement>('[data-testid="flake-canvas"]');
      if(!c?.width||!c.height)return;
      try {
        const ctx=c.getContext('2d'); if(!ctx)return;
        const pixels=ctx.getImageData(0,0,c.width,c.height).data;
        let n=0;
        for(let i=3;i<pixels.length;i+=4)if((pixels[i]??0)>20&&++n>=20){window.clearInterval(timer);onPaint();return;}
      } catch { /* no false-positive paint */ }
    },500);
    return()=>window.clearInterval(timer);
  },[onPaint]);
  return <div ref={root}><ArtworkSlot theme={themeFor('2026-12')} entries={[record]} writtenDays={1} letterCount={1} variant="home"/></div>;
}
