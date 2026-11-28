import { useAuth } from "../auth/AuthProvider";
import { ModePicker } from "../ui/shell/ModePicker";
import { useRestartDemoAction } from "./useDemo";

/** The mode picker; a guest (every guest is in a demo household) also gets "Restart the demo". */
export function DemoModePicker() {
  const { user } = useAuth();
  const { action, error } = useRestartDemoAction();
  if (!user?.isAnonymous) return <ModePicker />;
  return (
    <>
      {error && (
        <p role="alert" className="banner error">
          {error}
        </p>
      )}
      <ModePicker demo={action} />
    </>
  );
}
