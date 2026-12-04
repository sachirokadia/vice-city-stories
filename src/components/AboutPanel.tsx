import { VcButton } from './ui/VcButton';
import { VcPanel } from './ui/VcPanel';

interface AboutPanelProps {
  onClose: () => void;
}

/** Accurate description of the released game — no stale Phase 1 claims. */
export default function AboutPanel({ onClose }: AboutPanelProps) {
  return (
    <VcPanel
      title="About the game"
      subtitle="An original browser-based 3D open-world game."
      onClose={onClose}
    >
      <p>
        Guide courier <strong>Mira Reyes</strong> through a fictional coastal city, from
        the beachfront avenues to the working docks of North Harbor.
      </p>
      <p>
        Ten missions take Mira from her first delivery to a decision about who gets to see the
        ledger. Progress saves as you finish missions and pass checkpoints.
      </p>
      <p>
        Explore between missions or after the ending. The city has side jobs, a garage,
        collectibles and the Sunset Sprint.
      </p>
      <p>
        Use WASD or arrow keys to move, mouse drag to look, scroll to
        zoom, Shift to sprint. On touch screens, use the left joystick and drag the right side
        of the screen to look around.
      </p>
      <p className="vc-about-meta">
        This game runs in your browser.
      </p>
      <VcButton variant="primary" onClick={onClose} className="vc-about-back">
        Back
      </VcButton>
    </VcPanel>
  );
}
