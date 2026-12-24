import { useState } from 'react';
import { useLocation } from 'react-router-dom';

/** The welcome offer, above the header. It can be closed, and is back when the page is loaded again. */
export function OfferBar() {
  const { pathname } = useLocation();
  const [closed, setClosed] = useState(false);
  const [copied, setCopied] = useState('');
  if (closed || pathname === '/admin') return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText('WELCOME10');
      setCopied('Copied');
      setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('Select it');
    }
  }

  return (
    <section className="top-strip" aria-label="Offer">
      <p><b>10% off orders of ₹500 or more</b><span> · Free delivery on every order</span></p>
      <div className="code-box">
        <code>WELCOME10</code>
        <button type="button" aria-label="Copy code WELCOME10" onClick={copy}><span aria-live="polite">{copied || 'Copy'}</span></button>
      </div>
      <button type="button" className="close" aria-label="Dismiss offer" onClick={() => setClosed(true)}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
      </button>
    </section>
  );
}
