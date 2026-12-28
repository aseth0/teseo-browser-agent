// Under a message of the user's in a room's channel, a chip for each agent it concerned (rooms/chips): grey while it is
// asked whether it would answer, coloured if it would, then how it goes; and one for the moderator that coordinated
// them. A chip picked shows below what that one thought and did (RoomSteps), as it goes or once done.
import type { AgentProfile } from '../../agents/profiles';
import type { Votes } from '../../core/types';
import type { Runs, ToldRun } from '../../manager/runs';
import type { Row } from '../../manager/rows';
import type { Board, RoomTask } from '../../rooms/board';
import { chipsOf, type Chip } from '../../rooms/chips';
import { MODERATOR_ICON, MODERATOR_NAME } from '../../rooms/moderator';
import { Icon } from '../../ui/chat-icons';
import { taskShown } from './RoomBoard';
import { AgentFace } from './RoomParts';
import { AgentSteps, ModeratorSteps } from './RoomSteps';

interface Props {
  board: Board;
  agents: AgentProfile[];
  rows: Row[];
  runs: Runs;
  tasks: RoomTask[]; // given for the message
  votes?: Votes;
  asking?: AgentProfile[]; // those being asked whether they would answer
  moderator?: { turn: { from: number; to: number }; run?: ToldRun; state: 'working' | 'waiting' | 'done' }; // none: it was not its
  open?: string; // whose steps show, by name
  onToggle: (who: string) => void;
  onStop: (t: RoomTask) => void;
  onThread: (n: number) => void;
  onOpenRow: (t: RoomTask) => (() => void) | undefined; // its session, if there
  onModeratorChat: () => void;
}

type Shown = Chip['state'] | 'waiting' | 'asking';
const LOOK: Record<Shown, string> = { asking: 'asking', yes: 'yes', no: 'no', spare: 'spare', pending: 'next', working: 'yes', waiting: 'yes', done: 'yes', failed: 'bad', stopped: 'spare', cancelled: 'spare', declined: 'no', blocked: 'yes' };
// How it goes, said beside its name; and as its label says it.
const SAYS: Partial<Record<Shown, string>> = { waiting: 'needs you', failed: 'failed', stopped: 'stopped', declined: 'declined', blocked: 'needs you' };
const LABEL: Record<Shown, string> = {
  asking: 'is being asked', yes: 'wants to answer', no: 'did not want to answer', spare: 'wanted to answer, was not picked', pending: 'has yet to start', working: 'is at work', waiting: 'needs you',
  done: 'answered', failed: 'ended in an error', stopped: 'was stopped', cancelled: 'was stopped', declined: 'declined', blocked: 'needs you',
};

export function RoomChips({ board, agents, rows, runs, tasks, votes, asking, moderator, open, onToggle, onStop, onThread, onOpenRow, onModeratorChat }: Props) {
  const chips = chipsOf(board, tasks, votes, !moderator || moderator.state !== 'done');
  const iconOf = (c: Chip) => agents.find((a) => (c.now ? a.id === c.now.agentId : a.name === c.name)) ?? { name: c.name };
  const picked = chips.find((c) => c.name === open && c.now);
  const chipOf = (c: Chip) => {
    const shown: Shown = c.now ? taskShown(c.now, rows) : c.state;
    const tool = shown === 'working' ? rows.find((r) => r.key === c.now!.row)?.status?.lastTool : undefined;
    const says = shown === 'pending' ? (c.after.length ? `after ${c.after.join(', ')}` : 'waits its turn') : SAYS[shown];
    const label = `${c.name} ${c.after.length ? `starts after ${c.after.join(', ')}` : LABEL[shown]}`;
    const stops = shown === 'working' || shown === 'pending' || shown === 'waiting';
    return [
      c.then && <span key={`>${c.name}`} className="channel-then" aria-hidden="true">→</span>,
      <span key={c.name} className={`channel-chip is-${LOOK[shown]}${picked === c ? ' open' : ''}`}>
        <button disabled={!c.now} aria-expanded={c.now ? picked === c : undefined} aria-label={label} title={c.now ? `${label}: ${c.now.title}` : label} onClick={() => onToggle(c.name)}>
          <AgentFace agent={iconOf(c)} size={18} /><b>{c.name}</b>
          {shown === 'working' && <i className="channel-pulse" aria-hidden="true" />}{tool && <code>{tool}</code>}
          {says && <span className="muted">{says}</span>}
          {shown === 'done' && <Icon name="ok" size={12} />}
        </button>
        {stops && <button className="channel-chip-stop" title={`Stop ${c.name}`} aria-label={`Stop ${c.name}`} onClick={() => onStop(c.now!)}><Icon name="stop" size={11} /></button>}
      </span>,
    ];
  };
  const modOpen = open === MODERATOR_NAME && !!moderator && !picked;
  const session = picked && onOpenRow(picked.now!);
  return (
    <div className="channel-chips">
      <div className="channel-chip-row" role="group" aria-label={asking ? 'Asking who wants to answer' : 'Who answers'}>
        {moderator && (
          <span className={`channel-chip is-mod${modOpen ? ' open' : ''}`}>
            <button aria-expanded={modOpen} aria-label={`${MODERATOR_NAME} ${moderator.state === 'working' ? 'is deciding who answers' : moderator.state === 'waiting' ? 'needs you' : 'decided who answers'}`} title="What the moderator thought and did" onClick={() => onToggle(MODERATOR_NAME)}>
              <AgentFace agent={{ name: MODERATOR_NAME, icon: MODERATOR_ICON }} size={18} /><b>{MODERATOR_NAME}</b>
              {moderator.state === 'working' && <><i className="channel-pulse" aria-hidden="true" /><span className="muted">deciding</span></>}
              {moderator.state === 'waiting' && <span className="muted">needs you</span>}
            </button>
          </span>
        )}
        {asking ? asking.map((a) => (
          <span key={a.id} className="channel-chip is-asking"><button disabled aria-label={`${a.name} ${LABEL.asking}`} title={`${a.name} ${LABEL.asking}`}><AgentFace agent={a} size={18} /><b>{a.name}</b></button></span>
        )) : chips.map(chipOf)}
      </div>
      {(picked || modOpen) && (
        <div className="channel-did">
          <div className="channel-did-steps" role="region" aria-label={`What ${picked ? picked.name : 'the moderator'} did`} tabIndex={0}>
            {picked ? <AgentSteps key={picked.name} tasks={picked.tasks} runs={runs} /> : <ModeratorSteps run={moderator!.run} turn={moderator!.turn} working={moderator!.state !== 'done'} />}
          </div>
          <div className="channel-did-acts">
            {picked && <button className="icon-button" onClick={() => onThread(picked.now!.n)} title="Its thread" aria-label="Its thread"><Icon name="comment" /></button>}
            {session && <button className="icon-button" onClick={session} title="Open its session" aria-label="Open its session"><Icon name="goTo" /></button>}
            {!picked && <button className="icon-button" onClick={onModeratorChat} title="Open its chat" aria-label="Open its chat"><Icon name="goTo" /></button>}
          </div>
        </div>
      )}
    </div>
  );
}
