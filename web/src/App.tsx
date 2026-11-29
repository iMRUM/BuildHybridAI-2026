import { Navigate, Route, Routes } from "react-router";
import { RequireAuth } from "./auth/RequireAuth";
import { SignIn } from "./auth/SignIn";
import { Layout } from "./ui/shell/Layout";
import { DemoModePicker } from "./demo/DemoModePicker";
import { DemoCameraPicker } from "./demo/DemoCameraPicker";
import { HubScreen } from "./ui/hub/HubScreen";
import { NodeScreen } from "./ui/node/NodeScreen";
import { AlertsScreen } from "./ui/alerts/AlertsScreen";
import { AlertDetail } from "./ui/alerts/AlertDetail";
import { JoinScreen } from "./ui/household/JoinScreen";
import { HouseholdScreen } from "./ui/household/HouseholdScreen";
import { TriggerDebugScreen } from "./triggers/debug/TriggerDebugScreen";
import { RouterDebugScreen } from "./inference/router/debug/RouterDebugScreen";

/** Route table without a router, so tests can wrap it in MemoryRouter. */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<DemoModePicker />} />
        <Route path="demo/cameras" element={<DemoCameraPicker />} />
        <Route path="hub" element={<HubScreen />} />
        <Route path="node" element={<NodeScreen />} />
        <Route path="alerts" element={<AlertsScreen />} />
        <Route path="alerts/:hid/:eventId" element={<AlertDetail />} />
        <Route path="join/:hid/:inviteId" element={<JoinScreen />} />
        <Route path="household" element={<HouseholdScreen />} />
        <Route path="debug/triggers" element={<TriggerDebugScreen />} />
        <Route path="debug/router" element={<RouterDebugScreen />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
