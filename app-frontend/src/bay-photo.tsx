import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { BikeArt } from "./bike-art";
import type { BikeType } from "./bike-catalog";

/**
 * My Garage's bay (Sam, 6 Dec 2026): the customer's own bike as a real photo (found once on BikeWale and cut out by the
 * server), standing on a turning stage under the bay's light. It sways a little in 3D, the light sweeps over its paint, and a
 * finger can turn it. Until the photo is there (still being found, none for this bike, or no internet) the drawing stays.
 */
export function BayBike({ photo, tone, type }: { photo?: string | null; tone: string; type: BikeType }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!photo || failed === photo) {
    return (
      <>
        <BikeArt tone={tone} type={type} />
        <BikeArt tone={tone} type={type} className="mirror" />
      </>
    );
  }
  return <BikePhoto key={photo} src={photo} tone={tone} type={type} onFail={() => setFailed(photo)} />;
}

function BikePhoto({ src, tone, type, onFail }: { src: string; tone: string; type: BikeType; onFail: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [turn, setTurn] = useState(0);
  const [dragging, setDragging] = useState(false);
  const grab = useRef({ x: 0, turn: 0 });
  const down = (event: PointerEvent<HTMLDivElement>) => {
    grab.current = { x: event.clientX, turn };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setTurn(Math.max(-30, Math.min(30, grab.current.turn + (event.clientX - grab.current.x) * 0.4)));
  };
  const up = () => {
    setDragging(false);
    setTurn(0);
  };
  const style = { "--photo": `url("${src}")`, "--turn": `${turn}deg` } as CSSProperties;
  return (
    <div
      className={`cx-photo3d${loaded ? " ready" : ""}${dragging ? " dragging" : ""}`}
      style={style}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {!loaded && (
        <div className="cx-photo3d-wait">
          <BikeArt tone={tone} type={type} />
        </div>
      )}
      <span className="cx-photo3d-stage" aria-hidden="true" />
      <div className="cx-photo3d-turn">
        <img src={src} alt="" draggable={false} onLoad={() => setLoaded(true)} onError={onFail} />
        <span className="cx-photo3d-sheen" aria-hidden="true" />
        <img className="cx-photo3d-mirror" src={src} alt="" aria-hidden="true" draggable={false} />
      </div>
    </div>
  );
}
