import { Composition, delayRender, continueRender } from "remotion";
import { P132, P132_FRAMES } from "./P132";
import { fontsReady } from "./theme";

const handle = delayRender("fonts");
fontsReady.then(() => continueRender(handle));

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="P132" component={P132} durationInFrames={P132_FRAMES} fps={30} width={1920} height={1080} />
  </>
);
