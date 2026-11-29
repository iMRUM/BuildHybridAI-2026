import { Composition, delayRender, continueRender } from "remotion";
import { Demo, DEMO_FRAMES } from "./Demo";
import { fontsReady } from "./theme";

const handle = delayRender("fonts");
fontsReady.then(() => continueRender(handle));

export const RemotionRoot: React.FC = () => (
  <Composition id="Demo" component={Demo} durationInFrames={DEMO_FRAMES(30)} fps={30} width={1920} height={1080} />
);
