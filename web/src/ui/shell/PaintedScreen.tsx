// The painted first screen (P78, decisions 1 and 11b): the lamplit hallway fills the screen and fades
// into walnut; the words and buttons sit at the bottom, in thumb reach, only where the painting has faded.
import type { ReactNode } from "react";
import { FirstScreenPicture } from "../art/pictures";

export function PaintedScreen({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={`painted${className ? ` ${className}` : ""}`}>
      <FirstScreenPicture className="painted-picture" />
      <div className="painted-body">{children}</div>
    </section>
  );
}
