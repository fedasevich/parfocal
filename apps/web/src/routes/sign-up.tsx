import { createFileRoute } from "@tanstack/react-router";
import { readBuildConfig } from "../config.ts";
import { safeReturnPath } from "../screens/onboarding/sign-in-rules.ts";
import { SignUpScreen } from "../screens/onboarding/sign-up-screen.tsx";
import { signUpSearch } from "../search/route-searches.ts";
import { BootLoader } from "../session/boot-loader.tsx";
import { leaveFor, loginUrl, passwordSignInAvailable } from "../session/sign-in-redirect.ts";

export const Route = createFileRoute("/sign-up")({
  validateSearch: signUpSearch,
  beforeLoad: async ({ search }) => {
    if (await passwordSignInAvailable(readBuildConfig().fakeApi)) return;
    await leaveFor(loginUrl(safeReturnPath(search.return_to) ?? "/"));
  },
  pendingComponent: BootLoader,
  pendingMs: 0,
  pendingMinMs: 0,
  component: SignUp,
});

function SignUp() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <SignUpScreen
      scene={search.scene ?? "form"}
      returnTo={safeReturnPath(search.return_to)}
      change={(scene) => void navigate({ search: (previous) => ({ ...previous, scene }) })}
    />
  );
}
