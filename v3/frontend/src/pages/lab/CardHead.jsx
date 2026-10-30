// A lab card's header (spec 5B): the title, anything beside it, anything at the right (`aside`), and a quiet
// Details link that opens this card's section of the page's Details drawer.
import { useDetails } from '../../components/details.jsx';
import { GButton } from './Glass.jsx';

export default function CardHead({ id, title, section, aside, children }) {
  const details = useDetails();
  return (
    <div className="lab-card-head">
      <h2 className="lab-eyebrow" id={id}>{title}</h2>
      {children}
      <span className="spacer" />
      {aside}
      {details?.has(section) && <GButton variant="clear" className="lab-details" onClick={() => details.open(section)}>Details</GButton>}
    </div>
  );
}
