import { canBack, canForward } from '../../lib/navStack';
import { goBack, goForward, useTrail } from '../../store/navTrail';
import { Icon } from './Icon';

/** Browser-style Back and Forward, so following a link never loses your place. */
export function BackForward() {
  const trail = useTrail();
  return (
    <span className="nav-trail" role="group" aria-label="Back and forward">
      <button className="btn nav-step" aria-label="Back to where you were" title="Back to where you were" disabled={!canBack(trail)} onClick={goBack}>
        <Icon name="back" />
      </button>
      <button className="btn nav-step nav-fwd" aria-label="Forward" title="Forward" disabled={!canForward(trail)} onClick={goForward}>
        <Icon name="back" />
      </button>
    </span>
  );
}
