import { Link } from "react-router";

/**
 * The empty hub's extra action for a guest (every guest household is a demo one): back to the demo camera
 * picker (P87), say after a failed seed or after removing every camera.
 */
export function DemoEmptyHubAction() {
  return (
    <Link to="/demo/cameras" className="button">
      Pick demo cameras
    </Link>
  );
}
