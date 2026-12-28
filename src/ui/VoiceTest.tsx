// Settings → Voice → Dictation's Test: records a few seconds from the chosen microphone and sends them
// with dictation's settings or a tab's audio's (voice/try-out), then shows the text, or what the server
// said when it refused, the loudest level heard, to set Silence level by, and the silence probability the
// server gives (its no_speech_prob, asked of the same audio apart), or why none. Leaving the tab or the page
// stops it: the microphone released, nothing sent, the request dropped.
import { useEffect, useRef, useState } from 'react';
import { errorText } from '../core/errors';
import { unreachable } from '../providers/provider-access';
import type { Settings } from '../storage/settings';
import { tabAudioAvailable } from '../core/build';
import { openMic } from '../voice/mic';
import { chunkRecorder, levelMeter } from '../voice/recorder';
import { tabAudioTarget, voiceTarget } from '../voice/settings';
import type { CompareReport } from '../voice/compare';
import { dictationChunk } from '../voice/compose';
import { silenceProbability, type SilenceProbability } from '../voice/transcribe';
import { TRY_SECONDS, tryOptions, tryTranscription, type TryAs, type TryResult } from '../voice/try-out';
import { plural } from '../core/util';

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

export function VoiceTest({ settings }: { settings: Settings }) {
  const target = voiceTarget(settings);
  const [as, setAs] = useState<TryAs>('dictation');
  const [state, setState] = useState<'idle' | 'recording' | 'sending'>('idle');
  const [result, setResult] = useState<Exclude<TryResult, { aborted: true }>>();
  const [report, setReport] = useState<CompareReport>(); // with Compare transcriptions on: each step
  const [silence, setSilence] = useState<SilenceProbability | { error: string }>(); // what the server says of silence
  const busy = useRef(false); // set before the first await: a second click starts nothing
  const abort = useRef<AbortController>(undefined);
  useEffect(() => () => abort.current?.abort(), []);
  const { provider, model } = target;
  const run = async () => {
    if (!provider || !model || busy.current) return;
    busy.current = true;
    const mine = new AbortController();
    abort.current = mine;
    setResult(undefined);
    setReport(undefined);
    setSilence(undefined);
    setState('recording');
    // Dictation's, with Compare transcriptions on: composed with the default chat model.
    const compare = as === 'dictation' && target.compareModel ? { model: target.compareModel } : undefined;
    let got: CompareReport | undefined;
    let probe: Promise<SilenceProbability | { error: string }> | undefined;
    try {
      const noAccess = await unreachable(provider);
      if (mine.signal.aborted) return;
      if (noAccess) return setResult({ error: noAccess });
      const r = await tryTranscription(tryOptions(as, { ...target, model }, tabAudioTarget(settings)), {
        open: () => openMic((c) => navigator.mediaDevices.getUserMedia(c), target.deviceId),
        record: chunkRecorder,
        meter: levelMeter,
        wait,
        send: (audio, o, signal) => {
          if (!signal.aborted) setState('sending');
          // Beside it, the same audio once more for the segments' no_speech_prob: what a silence filter would read.
          probe = silenceProbability(provider, audio, o, signal).catch((e: unknown) => ({ error: errorText(e) }));
          return dictationChunk(provider, audio, o, compare, signal).then((rep) => ((got = rep), rep.text));
        },
      }, mine.signal);
      if (!('aborted' in r)) {
        setResult(r);
        if (compare) setReport(got);
        const said = await probe;
        if (said && !mine.signal.aborted) setSilence(said);
      }
    } catch (e) {
      if (!mine.signal.aborted) setResult({ error: String(e) });
    } finally {
      busy.current = false;
      if (!mine.signal.aborted) setState('idle');
    }
  };
  const peak = result?.peak;
  const tab = tabAudioAvailable();
  return (
    <li className="stack">
      <div><strong>Test</strong><span className="hint">Records {TRY_SECONDS} seconds from the microphone and transcribes them with the settings of dictation{tab && <>, or of a tab&apos;s audio (its language)</>}</span></div>
      <div className="row">
        {/* Where the browser cannot capture a tab's audio (core/build), only dictation's. */}
        {tab && <select aria-label="Test with the settings of" value={as} onChange={(e) => setAs(e.target.value as TryAs)}>
          <option value="dictation">Dictation</option>
          <option value="tab">A tab&apos;s audio</option>
        </select>}
        <button className="primary" disabled={!provider || !model || state !== 'idle'} onClick={() => void run()}>
          {state === 'recording' ? 'Recording…' : state === 'sending' ? 'Transcribing…' : 'Test'}
        </button>
        {result && <span className="hint">Loudest level: {peak === undefined ? 'not measured' : peak.toFixed(3)} (silence level {target.silenceLevel})</span>}
      </div>
      {!provider || !model ? <p className="hint">Choose an audio model first.</p> : null}
      {result && 'text' in result && <p className="msg" role="status">{result.text || '(no text)'}</p>}
      {result && 'error' in result && <p className="msg error" role="alert">{result.error}</p>}
      {silence && <p className="hint">Silence probability: {silenceText(silence)}</p>}
      {report && <CompareDetails report={report} />}
    </li>
  );
}

// Whisper's no_speech_prob of the test's segments (0: speech, 1: silence), or why the server gives none.
function silenceText(s: SilenceProbability | { error: string }): string {
  if ('error' in s) return `not known: ${s.error}`;
  if ('none' in s)
    return s.none === 'format' ? 'not given: the server refuses the verbose_json format'
      : s.none === 'empty' ? 'no segment came back (nothing heard)'
      : 'not given: its reply has no no_speech_prob';
  const range = s.min === s.max ? s.max.toFixed(2) : `${s.min.toFixed(2)} to ${s.max.toFixed(2)}`;
  return `${range} (0: speech, 1: silence; ${plural(s.segments, 'segment')})`;
}

const seconds = (ms: number | undefined) => (ms === undefined ? '' : ` · ${(ms / 1000).toFixed(1)} s`);

// Compare transcriptions, step by step: what each model heard, whether they agreed, what was composed.
function CompareDetails({ report: r }: { report: CompareReport }) {
  const outcome =
    r.secondError ? `Second model failed: ${r.secondError}. The audio model's text went.`
    : r.agreed ? 'They agree: the audio model\'s text went, nothing composed.'
    : r.unrelated ? 'They share no word (silence or noise, likely): nothing composed, the audio model\'s text went.'
    : r.composeError ? `Not composed: ${r.composeError}. The audio model's text went.`
    : r.composed !== undefined ? 'They differ: the chat model composed the text above.'
    : 'One of them gave no text: the audio model\'s text went.';
  return (
    <dl className="voice-compare" aria-label="Compare transcriptions">
      <dt>Audio model{seconds(r.ms.main)}</dt>
      <dd>{r.main || '(no text)'}</dd>
      <dt>Second model{seconds(r.ms.second)}</dt>
      <dd>{r.secondError ? <span className="error">{r.secondError}</span> : r.second || '(no text)'}</dd>
      {r.composed !== undefined || r.composeError ? (
        <>
          <dt>Composed{seconds(r.ms.compose)}</dt>
          <dd>{r.composed}{r.composed && r.composeError && ' — '}{r.composeError && <span className="error">{r.composeError}</span>}</dd>
        </>
      ) : null}
      <dt>Outcome</dt>
      <dd className="hint">{outcome}</dd>
    </dl>
  );
}
