import "./firebase/app"; // must stay first: App Check before anything else
import { createRoot } from "react-dom/client";

createRoot(document.getElementById("root")!).render(<h1>Hearthguard</h1>);
