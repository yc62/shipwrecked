// Phase 1 placeholder: proves React hydrates. Replaced in phase 3.
import { useState } from 'react';
import type { JSX } from 'react';

const ForestIsland = (): JSX.Element => {
  const [clicks, setClicks] = useState<number>(0);
  return (
    <section>
      <h2>🌲 Forest (React)</h2>
      <button type="button" onClick={(): void => setClicks(clicks + 1)}>Clicked {clicks}</button>
    </section>
  );
};

export default ForestIsland;
