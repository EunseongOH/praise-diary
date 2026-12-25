import { useState } from 'react';
import { Button, Dialog, TextAction } from '../components/ui';
import { ARTWORK_INTRO, CHOICE } from '../content/copy';
import type { MonthId, MonthTheme } from '../data/types';
import { ArtworkSlot } from '../graphics/ArtworkSlot';
import { previewFor } from '../graphics/artworkRegistry';
import { MonthlyArtworkPreview } from './MonthlyArtworkPreview';

/** The finished artwork made of fictional diaries (never the user's), still. */
export function ChoicePicture({ theme }: { theme: MonthTheme }) {
  const preview = previewFor(theme)?.preview;
  return preview ? <span className="artwork-choice__picture" aria-hidden="true">
    <ArtworkSlot theme={theme} entries={[...preview.entries]} writtenDays={preview.days} letterCount={preview.entries.length} reducedMotion small/>
  </span> : null;
}

function Options({ themes, selected, onSelect, disabled, layout }: {
  themes: MonthTheme[]; selected: MonthTheme; onSelect: (theme: MonthTheme) => void; disabled?: boolean; layout: 'row' | 'stacked';
}) {
  return <div className="artwork-choice__options" role="group" aria-label="작품" data-layout={layout}>
    {themes.map(theme => <button key={theme.artworkKey} type="button" className="artwork-choice__option" aria-pressed={theme === selected}
      disabled={disabled} onClick={() => onSelect(theme)}><ChoicePicture theme={theme}/><span>{theme.title}</span></button>)}
  </div>;
}

/** Choosing the month's artwork. onChoose resolves false when the choice was not saved; it moves on by itself when it was. */
export function ArtworkChoiceScreen({ month, themes, reducedMotion, onChoose, onLater }: {
  month: MonthId; themes: MonthTheme[]; reducedMotion: boolean; onChoose: (theme: MonthTheme) => Promise<boolean>; onLater: () => void;
}) {
  const [selected, setSelected] = useState(themes[0]!);
  const [state, setState] = useState<'idle' | 'confirm' | 'saving' | 'failed'>('idle');
  const save = () => {
    if (state === 'saving') return;
    setState('saving');
    void onChoose(selected).then(saved => { if (!saved) setState('failed'); });
  };
  const saving = state === 'saving';
  return <section className="artwork-choice" aria-busy={saving}>
    <h1 className="artwork-choice__title">{CHOICE.title(month)}</h1>
    <p className="artwork-choice__note">{CHOICE.body}</p>
    <div className="artwork-choice__stage"><MonthlyArtworkPreview key={selected.artworkKey} theme={selected} reducedMotion={reducedMotion}/></div>
    <div aria-live="polite">
      <h2 className="artwork-choice__name">{selected.title}</h2>
      <p className="artwork-choice__note">{ARTWORK_INTRO[selected.kind]?.grows}</p>
    </div>
    <Options themes={themes} selected={selected} disabled={saving} layout="row" onSelect={theme => { setSelected(theme); setState('idle'); }}/>
    <div className="artwork-choice__end">
      {state === 'failed' ? <p className="artwork-choice__error" role="alert">{CHOICE.failed}</p>
        : <p className="artwork-choice__note" role={saving ? 'status' : undefined}>{saving ? CHOICE.saving : CHOICE.once}</p>}
      <Button className="ui-button--full" disabled={saving} onClick={state === 'failed' ? save : () => setState('confirm')}>
        {state === 'failed' ? CHOICE.retry : CHOICE.start(selected.title)}</Button>
      <TextAction disabled={saving} onClick={onLater}>{CHOICE.later}</TextAction>
    </div>
    {state === 'confirm' && <Dialog title={CHOICE.ask(selected.title)} description={CHOICE.once} cancelLabel={CHOICE.lookMore} confirmLabel={CHOICE.go}
      onCancel={() => setState('idle')} onConfirm={save}/>}
  </section>;
}

/** The first praise of a month without a chosen artwork: choose now, then the diary is saved. The text stays as it is. */
export function ChooseBeforeSave({ themes, onChoose, onBack, onWithout }: {
  themes: MonthTheme[]; onChoose: (theme: MonthTheme) => Promise<boolean>; onBack: () => void; /** a choice that cannot be saved never keeps a diary from being saved */ onWithout: () => void;
}) {
  const [selected, setSelected] = useState(themes[0]!);
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const saving = state === 'saving', copy = CHOICE.beforeSave;
  const save = () => { if (saving) return; setState('saving'); void onChoose(selected).then(saved => { if (!saved) setState('failed'); }); };
  return <Dialog title={copy.title} cancelLabel={copy.back} confirmLabel={state === 'failed' ? CHOICE.retry : copy.save(selected.title)} confirmDisabled={saving}
    onCancel={() => { if (!saving) onBack(); }} onConfirm={save}>
    <p>{copy.body}<br/>{CHOICE.once}</p>
    <Options themes={themes} selected={selected} disabled={saving} layout="stacked" onSelect={theme => { setSelected(theme); setState('idle'); }}/>
    {state === 'failed' && <><p className="artwork-choice__error" role="alert">{CHOICE.failed}</p>
      <TextAction onClick={onWithout}>{copy.without}</TextAction></>}
  </Dialog>;
}

/** Home, and a month in the collection, before an artwork is chosen. */
export function NotChosenYet({ month, themes, onChoose }: { month: MonthId; themes: MonthTheme[]; onChoose: () => void }) {
  return <div className="artwork-not-chosen">
    <div className="artwork-not-chosen__pictures">{themes.map(theme => <ChoicePicture key={theme.artworkKey} theme={theme}/>)}</div>
    <p>{CHOICE.notYet(month)}</p>
    <button type="button" className="artwork-not-chosen__action" onClick={onChoose}>{CHOICE.choose}</button>
  </div>;
}
