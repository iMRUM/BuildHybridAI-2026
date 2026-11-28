import { useState } from "react";
import { db } from "../firebase/app";
import { seedDemo } from "./seed";
import { demoErrorMessage } from "./useDemo";

type Props = {
  hid: string;
  /** Tests: the seeder and the page reload. */
  seed?: (hid: string) => Promise<void>;
  reload?: () => void;
};

/**
 * The empty hub's extra action for a guest (every guest household is a demo one): puts the demo
 * cameras back, say after a failed seed or after removing them all. The hub loads its sources
 * once, so a reload shows them.
 */
export function DemoEmptyHubAction({ hid, seed = (h) => seedDemo(db, h), reload = () => window.location.reload() }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await seed(hid);
      reload();
    } catch (e) {
      setError(demoErrorMessage(e));
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" disabled={busy} onClick={add}>
        Add the demo cameras
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
