// The app's night palette and fonts (web/src/styles.css), so the video matches the product.
import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

export const C = {
  bg: "#1b1510",
  card: "#241c15",
  line: "#3a2e24",
  fg: "#f3e7d3",
  muted: "#b8a690",
  accent: "#f2a54a",
  flame: "#ffd27a",
};

export const SERIF = "Literata, Georgia, serif";
export const SANS = "'Atkinson Hyperlegible Next', system-ui, sans-serif";

export const fontsReady = Promise.all([
  loadFont({ family: "Literata", url: staticFile("fonts/Literata.woff2"), weight: "600" }),
  loadFont({ family: "Atkinson Hyperlegible Next", url: staticFile("fonts/AtkinsonHyperlegibleNext.woff2"), weight: "400" }),
  loadFont({ family: "Atkinson Hyperlegible Next", url: staticFile("fonts/AtkinsonHyperlegibleNext.woff2"), weight: "700" }),
]);
