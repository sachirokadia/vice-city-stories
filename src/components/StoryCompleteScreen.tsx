import type { StoryHudState } from '../game/StoryTypes';
import { SUNSET_RUN } from '../game/StoryDefinitions';

interface StoryCompleteScreenProps {
  story: StoryHudState;
  onContinue: () => void;
  onReplay: () => void;
}

/** The reward screen after a story mission is finished. */
export default function StoryCompleteScreen({
  story,
  onContinue,
  onReplay,
}: StoryCompleteScreenProps) {
  const finale = story.missionId === SUNSET_RUN.id;
  return (
    <div className="mission-complete-overlay story-complete-overlay" role="dialog" aria-label={finale ? 'Campaign complete' : 'Mission complete'}>
      <div className="mission-complete-vignette" aria-hidden="true" />
      <div className="mission-complete-content">
        <h2 className="mission-complete-title">{finale ? 'CAMPAIGN COMPLETE' : 'MISSION COMPLETE'}</h2>
        <p className="mission-complete-message">
          {story.chapterTitle} — {story.title}
        </p>
        <p className="mission-complete-reward" aria-label={`Reward $${story.reward}`}>
          +${story.reward}
        </p>
        {finale && (
          <p className="mission-complete-sub">
            {story.ending === 'mara' ? 'The city keeps its secrets' : 'The city learns the truth'}
          </p>
        )}
        {story.nextMissionTitle && (
          <p className="mission-complete-sub">Up next · {story.nextMissionTitle}</p>
        )}
        <div className="mission-complete-actions">
          <button
            type="button"
            className="play-button mission-complete-continue story-complete-continue"
            onClick={onContinue}
          >
            {finale ? 'Watch ending' : story.nextMissionTitle ? 'Continue campaign' : 'Return to the city'}
          </button>
          <button type="button" className="hud-button mission-complete-replay" onClick={onReplay}>
            ↻ Replay
          </button>
        </div>
      </div>
    </div>
  );
}
