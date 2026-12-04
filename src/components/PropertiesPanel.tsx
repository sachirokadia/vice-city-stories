import { useEffect, useState } from 'react';
import type { GameEngine } from '../game/GameEngine';
import type { EstateAction } from '../game/PropertyMarket';
import { VcPanel } from './ui/VcPanel';
import { VcButton } from './ui/VcButton';

export default function PropertiesPanel({ engine, close }: { engine: GameEngine; close: () => void }) {
  const [list, setList] = useState(() => engine.propertyListings());
  const [id, select] = useState('marina-house-v2');
  const [message, setMessage] = useState('');
  const site = list.find(property => property.id === id)!;
  useEffect(() => {
    const timer = window.setInterval(() => setList(engine.propertyListings()), 1000);
    return () => clearInterval(timer);
  }, [engine]);
  function deal(action: EstateAction) {
    if (engine.propertyTransaction(id, action)) {
      setMessage(action === 'collect' ? 'Rent deposited.' : action === 'buy' ? 'Deed recorded in your name.' : 'Construction complete. Look up at the roof to see the addition.');
    } else setMessage('The transaction could not be completed. Check the balance and location.');
    setList(engine.propertyListings());
  }
  const buildCost = site.level === 0 ? site.terraceCost : site.studioCost;
  return (
    <VcPanel title="Ocean Drive properties" className="property-panel" subtitle={`Available cash · $${site.balance.toLocaleString()}`} onClose={close}>
      <label>Address <select value={id} onChange={event => { select(event.target.value); setMessage(''); }}>
        {list.map(property => <option key={property.id} value={property.id}>{property.name}</option>)}
      </select></label>
      <h3>{site.name}</h3>
      <p>{site.level < 0 ? (site.price ? `For sale · $${site.price.toLocaleString()}` : 'Family property · Claim the deed for free') :
        ['Owned · Original building', 'Owned · Roof terrace', 'Owned · Terrace and rooftop studio'][site.level]}</p>
      <p>Rent · ${site.rent * (Math.max(0, site.level) + 1)} per minute of ownership</p>
      {!site.atSite && <VcButton onClick={() => {
        if (engine.visitProperty(id)) { setList(engine.propertyListings()); setMessage('At the property entrance.'); }
        else setMessage('Visit on foot in free roam, or travel to the Ocean Drive entrance yourself.');
      }}>Visit property</VcButton>}
      {site.level < 0 ? (
        <VcButton disabled={!site.atSite || site.balance < site.price} onClick={() => deal('buy')}>{site.price ? 'Buy property' : 'Claim deed'}</VcButton>
      ) : (<>
        {site.level < 2 && <VcButton disabled={!site.atSite || site.balance < buildCost} onClick={() => deal('build')}>
          {site.level === 0 ? 'Build roof terrace' : 'Build rooftop studio'} · {buildCost ? '$' + buildCost : 'Included'}
        </VcButton>}
        <VcButton disabled={!site.atSite || !site.due} onClick={() => deal('collect')}>Collect rent · ${site.due}</VcButton>
      </>)}
      <p role="status">{message}</p>
    </VcPanel>
  );
}
