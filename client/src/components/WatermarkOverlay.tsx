interface WatermarkOverlayProps {
  /** 'center' for large product galleries, 'corner' for compact product cards */
  variant?: 'center' | 'corner';
}

export function WatermarkOverlay({ variant = 'center' }: WatermarkOverlayProps) {
  return (
    <img
      src="/watermark.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={
        variant === 'corner'
          ? 'pointer-events-none absolute bottom-2 right-2 z-10 w-[34%] max-w-[96px] select-none opacity-25'
          : 'pointer-events-none absolute left-1/2 top-1/2 z-10 w-[38%] max-w-[180px] -translate-x-1/2 -translate-y-1/2 select-none opacity-[0.22]'
      }
    />
  );
}
