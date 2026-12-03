import { createPortal } from 'react-dom';

/**
 * Renders modal overlays directly under document.body so no parent transform,
 * overflow, or stacking context can ever clip or offset a position:fixed backdrop.
 */
export default function ModalPortal({ children }) {
  if (!children) return null;
  if (typeof document !== 'undefined' && document.body) {
    return createPortal(children, document.body);
  }
  return children;
}
