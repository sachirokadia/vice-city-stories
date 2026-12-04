import { useState } from 'react';
import type { GameSettings } from '../game/Settings';
import { loadStoryProgress } from '../game/StoryProgress';
import AboutPanel from './AboutPanel';
import SettingsPanel from './SettingsPanel';
import { VcButton } from './ui/VcButton';
import { VcStatBar } from './ui/VcStatBar';

interface MainMenuProps {
  settings: GameSettings;
  onSettingsChange: (next: GameSettings) => void;
  onPlay: () => void;
}

export default function MainMenu({ settings, onSettingsChange, onPlay }: MainMenuProps) {
  const [panel, setPanel] = useState<'settings' | 'about' | null>(null);
  const progress = loadStoryProgress();
  const missions = Object.values(progress.missions);
  const completed = missions.filter(mission => mission.completed).length;
  const finished = progress.flags['ending-seen'] === true;
  const playLabel = finished ? 'Return to the city' : completed || progress.checkpoint ? 'Continue campaign' : 'Start campaign';

  return (
    <main className="menu">
      <div className="menu-city-view" aria-hidden="true" />
      <div className="menu-scrim" aria-hidden="true" />
      <div className="menu-content">
        <h1 className="menu-title">Harbor Ledger</h1>
        <p className="menu-tagline">
          Claim Marina House, build your waterfront business, and follow courier Mira Reyes through the port.
        </p>
        <nav className="menu-nav" aria-label="Main menu">
          <VcButton variant="primary" size="lg" icon="play" trailingIcon="chevron-right"
            onClick={onPlay} autoFocus className="menu-nav-button menu-nav-play">
            {playLabel}
          </VcButton>
          <VcButton variant="secondary" size="md" icon="settings" onClick={() => setPanel('settings')}
            className="menu-nav-button">
            Settings
          </VcButton>
          <VcButton variant="secondary" size="md" icon="info" onClick={() => setPanel('about')}
            className="menu-nav-button">
            About
          </VcButton>
        </nav>
        {completed > 0 && (
          <div className="menu-progress">
            <VcStatBar label={finished ? 'Campaign complete' : 'Campaign progress'} value={completed}
              max={missions.length} display={`${completed} / ${missions.length}`} tone="story" />
          </div>
        )}
        <p className="menu-footer">
          North Harbor map data · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap contributors
          </a>
        </p>
      </div>
      {panel === 'settings' && <SettingsPanel settings={settings} onChange={onSettingsChange} onClose={() => setPanel(null)} />}
      {panel === 'about' && <AboutPanel onClose={() => setPanel(null)} />}
    </main>
  );
}
