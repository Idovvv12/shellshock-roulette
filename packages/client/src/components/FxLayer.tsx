/**
 * Persistent, GSAP-owned overlay stack: a full-flash div (live shot),
 * a red vignette pulse, a global dim layer (tension holds), and an
 * empty "fx-layer" that the director populates with ephemeral,
 * imperatively-created DOM (shards, smoke, flying cards, stamps) so it
 * never fights React's reconciliation of persistent UI.
 */
export function FxLayer({
  flashRef,
  vignetteRef,
  dimRef,
  layerRef,
}: {
  flashRef: React.RefObject<HTMLDivElement>;
  vignetteRef: React.RefObject<HTMLDivElement>;
  dimRef: React.RefObject<HTMLDivElement>;
  layerRef: React.RefObject<HTMLDivElement>;
}): JSX.Element {
  return (
    <>
      <div className="fx-dim" ref={dimRef} data-fx-dim />
      <div className="fx-vignette" ref={vignetteRef} data-fx-vignette />
      <div className="fx-flash" ref={flashRef} data-fx-flash />
      <div className="fx-layer" ref={layerRef} data-fx-layer />
    </>
  );
}
