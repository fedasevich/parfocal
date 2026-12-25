import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetMyAvailabilityQueryKey,
  type Me,
  useGetMyAvailability,
  useListTenantMembers,
  useSetMyAvailability,
} from "@parfocal/api-client";
import { AccountMenu as AccountMenuView } from "@parfocal/ui/components/account-menu";
import { DropdownMenuItem, DropdownMenuSeparator } from "@parfocal/ui/components/dropdown-menu";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { PersonAvatar, type PersonInfo } from "@parfocal/ui/components/person";
import { onMac } from "@parfocal/ui/lib/key-text";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { openTourMenu } from "../app-tour/tour-menu-event.ts";
import { now } from "../clock.ts";
import { openFeedback } from "../feedback/feedback-state.ts";
import { failedToLoad } from "../screens/load-failed.tsx";
import { toPersonInfo } from "../screens/people.ts";
import { okData } from "../screens/placeholder.tsx";
import { lockRequestEvent } from "../session/lock-rules.ts";
import {
  availabilityChange,
  presenceChoices,
  presenceOf,
  shownPerson,
} from "./account-presence.ts";
import { destinations } from "./destinations.ts";
import type { PersonaKey } from "./overlays.ts";
import { useGoTo } from "./router-link.tsx";
import { shellStore, useShell } from "./shell-store.ts";
import { readTheme, chooseTheme as storeTheme, type ThemeChoice } from "./theme.ts";

const lockTheScreen = () => window.dispatchEvent(new Event(lockRequestEvent));
const openHelp = () => window.dispatchEvent(new Event("help"));

export const logOutUrl = "/api/auth/logout";

function useEntries(home: boolean) {
  const { t } = useLingui();
  return [
    ...(home
      ? [{ icon: "home" as const, label: t`Parfocal home`, href: destinations.home() }]
      : []),
    { icon: "gear", label: t`Settings`, href: destinations.settings("display"), keys: "⌘," },
    {
      icon: "keyboard",
      label: t`Keyboard shortcuts`,
      href: destinations.settings("shortcuts"),
      keys: "?",
    },
    { icon: "pen", label: t`Profile and signature`, href: destinations.settings("account") },
    {
      icon: "lock",
      label: t`Lock the screen`,
      ...(onMac() ? { keys: "⌃⌘Q" } : {}),
      action: "lock",
    },
    { icon: "comment", label: t`Send feedback`, action: "feedback" },
    { icon: "help", label: t`Help and what's new`, action: "help" },
    { icon: "arrow", label: t`Tour of the app`, action: "tour" },
  ] satisfies {
    icon: IconName;
    label: string;
    href?: string;
    action?: "feedback" | "help" | "lock" | "tour";
    keys?: string;
    disabledReason?: string;
  }[];
}

const viewAs: PersonaKey[] = ["DH", "LM", "AK", "TB"];

function ViewAs({ current }: { current: string | undefined }) {
  const members = okData(useListTenantMembers().data) ?? [];
  const navigate = useNavigate();
  const shown = viewAs.flatMap((key) => {
    const member = members.find((candidate) => candidate.initials === key);
    return member ? [{ key, person: toPersonInfo(member) }] : [];
  });
  return (
    <>
      <DropdownMenuSeparator />
      <div className="px-2.5 pt-1 pb-0.5 text-caption font-semibold text-fg-dim">
        <Trans>View as, dev build only</Trans>
      </div>
      {shown.map(({ key, person }) => (
        <DropdownMenuItem
          key={key}
          onClick={() =>
            void navigate({
              to: ".",
              search: (previous: Record<string, unknown>) => ({
                ...previous,
                as: key === "LM" ? undefined : key,
              }),
            })
          }
          className="grid grid-cols-[18px_1fr_auto] items-center gap-2.5"
        >
          <PersonAvatar person={person} size={18} />
          <span>{person.name}</span>
          {current === person.initials ? <Icon name="check" /> : <span />}
        </DropdownMenuItem>
      ))}
    </>
  );
}

export function AccountMenu({
  me,
  person,
  home = false,
}: {
  me: Me | undefined;
  person: PersonInfo;
  home?: boolean;
}) {
  const { t } = useLingui();
  const entries = useEntries(home);
  const [theme, setTheme] = useState<ThemeChoice>(() => readTheme());
  const initialsOnly = useShell((state) => state.initialsOnly);
  const goTo = useGoTo();
  const queryClient = useQueryClient();
  const availabilityQuery = useGetMyAvailability();
  const availability = okData(availabilityQuery.data);
  const setAvailability = useSetMyAvailability({
    mutation: {
      onSuccess: (response) => {
        queryClient.setQueryData(getGetMyAvailabilityQueryKey(), response);
      },
    },
  });
  const workspace = me?.workspaces.find((item) => item.tenant_id === me.active_tenant_id);
  const chooseTheme = (choice: ThemeChoice) => {
    setTheme(choice);
    storeTheme(choice);
  };
  return (
    <AccountMenuView
      person={shownPerson(person, initialsOnly)}
      organisation={workspace?.organisation_name ?? workspace?.name}
      presence={presenceOf(availability, now())}
      statuses={presenceChoices}
      onPresenceChange={(key) => {
        const change = availabilityChange(key, availability, now());
        if (change) setAvailability.mutate({ data: change });
      }}
      presenceBusy={setAvailability.isPending}
      theme={theme}
      onThemeChange={chooseTheme}
      initialsOnly={initialsOnly}
      onInitialsOnlyChange={(value) => shellStore.setState({ initialsOnly: value })}
      entries={[
        ...(failedToLoad(availabilityQuery)
          ? [
              {
                icon: "warn" as const,
                label: t`Your status could not load. Try again`,
                onSelect: () => void availabilityQuery.refetch(),
              },
            ]
          : []),
        ...entries.map(({ href, action, ...entry }) => ({
          ...entry,
          ...(href ? { onSelect: () => void goTo(href) } : {}),
          ...(action === "feedback" ? { onSelect: openFeedback } : {}),
          ...(action === "help" ? { onSelect: openHelp } : {}),
          ...(action === "tour" ? { onSelect: openTourMenu } : {}),
          ...(action === "lock" ? { onSelect: lockTheScreen } : {}),
        })),
      ]}
      extra={
        import.meta.env.PARFOCAL_PUBLIC_DEV_TOOLS === "on" ? (
          <ViewAs current={me?.initials} />
        ) : null
      }
      onLogOut={() => window.location.assign(logOutUrl)}
    />
  );
}
