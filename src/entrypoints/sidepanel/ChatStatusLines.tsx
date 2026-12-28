// The lines under the conversation: compacting, what the agent (or an agent it asked) is doing (the
// phase of the turn going on, and for how long: core/phases),
// notices, a run stopped at its step limit, and why a message was not sent or a run failed.
import { useContext, useMemo } from 'react';
import type { Message } from '../../core/types';
import { ChatViewContext, subRunStatus, toolResultsById } from '../../ui/ChatMessages';
import { Icon } from '../../ui/chat-icons';
import { MenuButton } from '../../ui/MenuButton';
import { continueStepOptions, DEFAULT_MAX_STEPS } from '../../core/limits';
import { UntilStreaming } from './LiveStream';
import { PhaseNow, TurnPhases } from '../../ui/chat/TurnPhases';
import { typedText } from '../../ui/chat/turns';
import type { Agent } from './useAgent';
import { WatchPaused } from './WatchesMenu';

// A server that refuses the images of your last message: most likely its model does not take images.
const IMAGES_REFUSED = 'This model may not take images: choose one that does (a "vision" model), or send the message without them.';
const imagesRefused = (history: Message[], error: string) =>
  /image|vision|multimodal/i.test(error) && !!history.findLast((m) => m.role === 'user')?.parts.some((p) => p.type === 'image' && p.data);

interface Props {
  agent: Agent;
  results: ReturnType<typeof toolResultsById>; // the conversation's tool results, by call
  compacting: string | undefined; // what compaction is doing now
  sendError: string;
  onContinue: (maxSteps?: number) => void; // none: with the default step limit
  allPhases: boolean; // Layers: every phase of the turn and its time, in place of the one going on
}

export function ChatStatusLines({ agent, results, compacting, sendError, onContinue, allPhases: inLayers }: Props) {
  // Hidden in Settings → Appearance → Layers: the phase going on alone, as in the other views.
  const hidden = useContext(ChatViewContext).phases === 'hidden';
  const allPhases = inLayers && !hidden;
  const { history, live, busy, status, error, notices, stepLimit, confirmations } = agent;
  // What you typed in the message the turn answers: the first node of its phases' flow.
  const typedNow = useMemo(() => {
    const m = history.findLast((h) => h.role === 'user');
    return m && typedText(m);
  }, [history]);
  // The agent asked last that has not answered yet: one an agent asked in turn comes after it, and
  // its answer is in that agent's run.
  const subWorking = useMemo(() => {
    const runs = Object.entries(agent.subs);
    const inRuns = new Set(runs.flatMap(([, r]) => [...toolResultsById(r.messages).keys()]));
    return runs.findLast(([callId]) => !results.has(callId) && !inRuns.has(callId))?.[1];
  }, [agent.subs, results]);
  return (
    <>
      {compacting && <div className="msg pending compaction-status" role="status"><span className="status-dot busy" /> {compacting}</div>}
      {busy && allPhases && agent.phases.length > 0 && <div className="msg pending"><TurnPhases phases={agent.phases} running typed={typedNow} /></div>}
      {/* Not while the turn waits on a card; one of an agent started in the background is not the turn's. */}
      {busy && !confirmations.some((c) => c.row === undefined) && !(allPhases && agent.phases.length) && (
        <UntilStreaming live={live}><div className="msg pending">{status || <PhaseNow phases={agent.phases} fallback={subWorking ? <><Icon name="agent" size={12} /> {subRunStatus(subWorking)}</> : '…'} />}</div></UntilStreaming>
      )}
      {notices.map((n) => <div key={n} className="msg notice">{n}</div>)}
      <WatchPaused conversationId={agent.conversationId} />
      {stepLimit !== null && !busy && (
        <div className="msg notice step-limit">
          Stopped after {stepLimit} rounds of tool calls without an answer.
          <ContinueButton stoppedAt={stepLimit} onContinue={onContinue} />
        </div>
      )}
      {sendError && <div className="msg error">{sendError}</div>}
      {error && <div className="msg error">{error}{imagesRefused(history, error) && <div className="small">{IMAGES_REFUSED}</div>}</div>}
    </>
  );
}

// Continue at the step limit: as many steps again; its ▾, a run of up to as many as picked, for that run
// only. The choices count from the default, the one this run stopped at in force.
function ContinueButton({ stoppedAt, onContinue }: { stoppedAt: number; onContinue: (maxSteps?: number) => void }) {
  const items = continueStepOptions().map((n) => ({ label: String(n), current: n === stoppedAt, onSelect: () => onContinue(n === DEFAULT_MAX_STEPS ? undefined : n) }));
  return <MenuButton label="Rounds to continue for (this time only)" main={{ label: 'Continue', onClick: () => onContinue() }} items={items} />;
}
