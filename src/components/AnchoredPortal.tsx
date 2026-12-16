import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface AnchoredPortalProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  portalRef?: React.RefObject<HTMLDivElement | null>;
  align?: 'left' | 'right' | 'center';
  placement?: 'bottom' | 'top' | 'auto';
  offsetY?: number;
  zIndex?: number;
  className?: string;
  children: React.ReactNode;
}

export const AnchoredPortal: React.FC<AnchoredPortalProps> = ({
  isOpen,
  anchorRef,
  portalRef,
  align = 'right',
  placement = 'auto',
  offsetY = 6,
  zIndex = 9990,
  className = '',
  children,
}) => {
  const internalRef = useRef<HTMLDivElement>(null);
  const activeRef = portalRef || internalRef;
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  });

  const recomputePosition = () => {
    const anchor = anchorRef.current;
    const panel = activeRef.current;
    if (!anchor || !panel) return;

    const anchorRect = anchor.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    let left = anchorRect.left;
    if (align === 'right') {
      left = anchorRect.right - panelRect.width;
    } else if (align === 'center') {
      left = anchorRect.left + anchorRect.width / 2 - panelRect.width / 2;
    }

    const maxLeft = Math.max(margin, vw - panelRect.width - margin);
    left = Math.max(margin, Math.min(maxLeft, left));

    let top = anchorRect.bottom + offsetY;
    const fitsBelow = top + panelRect.height <= vh - margin;
    const fitsAbove = anchorRect.top - offsetY - panelRect.height >= margin;

    if (placement === 'top' || (placement === 'auto' && !fitsBelow && fitsAbove)) {
      top = Math.max(margin, anchorRect.top - offsetY - panelRect.height);
    } else if (!fitsBelow) {
      top = Math.max(margin, vh - panelRect.height - margin);
    }

    setCoords({ top: Math.round(top), left: Math.round(left), ready: true });
  };

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords((prev) => (prev.ready ? { top: -9999, left: -9999, ready: false } : prev));
      return;
    }
    recomputePosition();
    const raf = requestAnimationFrame(recomputePosition);
    return () => cancelAnimationFrame(raf);
  }, [isOpen, align, placement, offsetY]);

  useEffect(() => {
    if (!isOpen) return;
    const onUpdate = () => requestAnimationFrame(recomputePosition);
    window.addEventListener('resize', onUpdate);
    window.addEventListener('scroll', onUpdate, true);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && activeRef.current) {
      ro = new ResizeObserver(onUpdate);
      ro.observe(activeRef.current);
    }

    return () => {
      window.removeEventListener('resize', onUpdate);
      window.removeEventListener('scroll', onUpdate, true);
      ro?.disconnect();
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={activeRef}
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        zIndex,
        maxHeight: 'calc(100vh - 16px)',
        maxWidth: 'calc(100vw - 16px)',
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className={className}
    >
      {children}
    </div>,
    document.body
  );
};
