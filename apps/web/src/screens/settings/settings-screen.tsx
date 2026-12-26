import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetMeQueryKey,
  getGetMySettingLayersQueryKey,
  getListNotificationPreferencesQueryKey,
  getListPasskeysQueryKey,
  getListSessionsQueryKey,
  type MySettingLayers,
  type NotificationKind,
  type Preference,
  resolveSettings,
  type SettingValues,
  useEndOtherSessions,
  useGetMe,
  useGetMySettingLayers,
  useGetSessionPolicy,
  useListDisplayPresets,
  useListNotificationPreferences,
  useListPasskeys,
  useListSessions,
  useRemovePasskey,
  useSetMySettingLayers,
  useSetNotificationPreferences,
  useUpdateMe,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Input } from "@parfocal/ui/components/input";
import { PersonAvatar } from "@parfocal/ui/components/person";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import {
  SettingsDialog,
  SettingsEmpty,
  SettingsFact,
  SettingsNav,
  SettingsNavItem,
  SettingsRow,
  SettingsRows,
  SettingsScopeLegend,
} from "@parfocal/ui/components/settings-dialog";
import { Switch } from "@parfocal/ui/components/switch";
import { Toast } from "@parfocal/ui/components/undo-toast";
import type { WordingSetting } from "@parfocal/ui/lib/confidence-words";
import { keyText } from "@parfocal/ui/lib/key-text";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { now } from "../../clock.ts";
import {
  type Calibration,
  calibrationDefaults,
  calibrationRanges,
  type Range,
  readCalibration,
  writeCalibration,
} from "../../devices/calibration.ts";
import {
  chooseFeel,
  type Navigation,
  readNavigation,
  type WheelChoice,
  writeNavigation,
} from "../../devices/navigation.ts";
import { type HidLike, hasWebHid, requestSpaceMouse } from "../../devices/spacemouse-source.ts";
import { useTouring } from "../../help/tour-state.ts";
import { useHintsSeen } from "../../hints/hints-seen.ts";
import { settingValuesOfShortcuts, shortcutsOfSettings } from "../../keys/shortcut-settings.ts";
import { setLengthUnits } from "../../measure/length-units.ts";
import { FreshSignInModal } from "../../session/fresh-sign-in-modal.tsx";
import { addPasskey, PasskeyCancelledError, rememberPasskeyEmail } from "../../session/passkeys.ts";
import { needsFreshSignIn } from "../../session/signature-sign-in.ts";
import { applyDensity } from "../../shell/density.ts";
import { readDeviceSettings, writeDeviceSetting } from "../../shell/device-settings.ts";
import {
  type ClassPalette,
  type ColormapChoice,
  type ConfidenceForm,
  chooseDisplayDefault,
  fillOpacityRange,
  heatmapOpacityRange,
  type TextSize,
  useDisplayDefaults,
} from "../../shell/display-defaults.ts";
import { personOf } from "../../shell/global-shell.tsx";
import { chooseMotion, type MotionChoice, readMotion } from "../../shell/motion.ts";
import { readStatNotice, writeStatChannel, writeStatSound } from "../../shell/notification-gate.ts";
import { usePinnedStrip } from "../../shell/pinned-strip.ts";
import { chooseTheme, readTheme, type ThemeChoice } from "../../shell/theme.ts";
import {
  type OutlineModeChoice,
  outlineModeChoices,
  outlineModeLabels,
  useOutlineMode,
} from "../../viewer/outline-mode.ts";
import {
  brightnessStep,
  maxBrightness,
  minBrightness,
  setSlideBrightness,
  useSlideBrightness,
} from "../../viewer/slide-brightness.ts";
import { andJoin } from "../format.ts";
import { type HomeLayoutChoice, homeLayoutOptions } from "../home/home-layout.ts";
import { failedToLoad } from "../load-failed.tsx";
import { LoadFailedModal } from "../load-failed-modal.tsx";
import { okData } from "../placeholder.tsx";
import { deviceName } from "./device-name.ts";
import { FeelPreview } from "./feel-preview.tsx";
import { forgetNotesRead, readNotesRead, rememberNotesRead } from "./notes-read.ts";
import { lockAfterText } from "./privacy.ts";
import { Segments, Stepper } from "./row-controls.tsx";
import {
  hintId,
  matchCount,
  matchingRows,
  normalQuery,
  type RowKey,
  type SettingRow,
  type SettingsScene,
  type SettingsSection,
  shortcutSceneOf,
  shownSection,
  showsOnce,
  visibleSections,
} from "./sections.ts";
import {
  cancelRecording,
  freshShortcuts,
  type Outcome,
  type ShortcutState,
  sceneShortcuts,
  shortcutSettingsOf,
} from "./shortcuts.ts";
import { isListening, ShortcutsSection, useKeyCapture } from "./shortcuts-section.tsx";
import { wordingExample } from "./wording-example.ts";
import { wordingNow, wordingPairs } from "./wording-row.ts";

type Device = {
  device: string;
  speed: number;
  deadZone: number;
  spaceMouseRotation: boolean;
};

const deviceDefaults: Device = {
  device: "mouse",
  speed: calibrationDefaults.speed,
  deadZone: calibrationDefaults.deadZone,
  spaceMouseRotation: false,
};

type Channel = "email" | "bell" | "quiet";

const channelOf = (preference: Preference | undefined): Channel =>
  preference === undefined || !preference.in_app ? "quiet" : preference.email ? "email" : "bell";

const noticeKinds: Partial<Record<RowKey, string>> = {
  noticeTask: "task-assigned",
  noticeMention: "mention",
  noticeReply: "reply",
  noticeRun: "model-run-finished",
  noticeDue: "task-due-soon",
};

const brightnessRange: Range = {
  min: minBrightness,
  max: maxBrightness,
  step: brightnessStep,
};

const toggle = (label: string, checked: boolean, onChange: (value: boolean) => void) => (
  <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
);

const clockTime = (at: Date) =>
  `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

const withArticle = (device: string) => `${/^[aeiouAEIOU]/.test(device) ? "an" : "a"} ${device}`;

type SettingsScreenProps = {
  section: SettingsSection;
  scene: SettingsScene | undefined;
  query: string;
  onQuery: (query: string) => void;
  onSection: (section: SettingsSection) => void;
  onEditPresets: (() => void) | undefined;
  onClose: () => void;
};

export function SettingsScreen(props: SettingsScreenProps) {
  const layersQuery = useGetMySettingLayers();
  const layers = okData(layersQuery.data);
  const { t } = useLingui();
  if (failedToLoad(layersQuery)) {
    return (
      <LoadFailedModal
        heading={t`Settings`}
        title={t`Settings could not load`}
        queries={[layersQuery]}
        onClose={props.onClose}
      />
    );
  }
  if (layers === undefined) return null;
  return <LoadedSettings {...props} layers={layers} />;
}

function LoadedSettings({
  section,
  scene,
  query: typed,
  onQuery,
  onSection,
  onEditPresets,
  onClose,
  layers,
}: SettingsScreenProps & { layers: MySettingLayers }) {
  const { t } = useLingui();

  const touring = useTouring();
  const me = okData(useGetMe().data);
  const sessionsQuery = useListSessions();
  const passkeysQuery = useListPasskeys();
  const sessions = okData(sessionsQuery.data) ?? [];
  const passkeys = okData(passkeysQuery.data) ?? [];
  const [addingPasskey, setAddingPasskey] = useState(false);
  const [confirmingPasskey, setConfirmingPasskey] = useState(false);
  const removePasskey = useRemovePasskey();
  const policy = okData(useGetSessionPolicy().data);
  const preferencesQuery = useListNotificationPreferences();
  const preferences = okData(preferencesQuery.data) ?? [];
  const queryClient = useQueryClient();
  const endOthers = useEndOtherSessions();
  const saveLayers = useSetMySettingLayers({
    mutation: {
      onSuccess: () =>
        void queryClient.invalidateQueries({ queryKey: getGetMySettingLayersQueryKey() }),
      onError: (_error, { data }) => putBack(Object.keys(data.values)),
    },
  });
  const { mutate: saveShortcutValues } = saveLayers;
  const hints = useHintsSeen();
  const [notesRead, setNotesRead] = useState(readNotesRead);
  const seenOrRead = new Set([...hints.seen, ...notesRead]);
  const [hintsShownAgain, setHintsShownAgain] = useState(0);
  const [picked, setPicked] = useState<Partial<SettingValues>>({});
  const values: SettingValues = {
    ...resolveSettings({ ...layers, device: readDeviceSettings() }),
    ...picked,
  };
  const save = (change: Partial<SettingValues>) => {
    setPicked((previous) => ({ ...previous, ...change }));
    saveLayers.mutate({ data: { values: change } });
  };
  const [device, setDevice] = useState<Device>(() => {
    const chosen = readDeviceSettings().device;
    const main = typeof chosen === "string" ? chosen : deviceDefaults.device;
    const rotation = readDeviceSettings().spaceMouseRotation === true;
    return {
      ...deviceDefaults,
      device: main,
      spaceMouseRotation: rotation,
      ...readCalibration(main),
    };
  });
  const [navigation, setNavigation] = useState(() => readNavigation());
  const changeNavigation = (change: Partial<Navigation>) => {
    writeNavigation(change);
    setNavigation(readNavigation());
  };
  const [pinnedStrip, setPinnedStrip] = usePinnedStrip();
  const [, setOutlineMode] = useOutlineMode();
  const [theme, setTheme] = useState<ThemeChoice>(() => readTheme());
  const displayDefaults = useDisplayDefaults();
  const [motionChoice, setMotionChoice] = useState<MotionChoice>(() => readMotion());
  const [slideBrightness] = useSlideBrightness();
  const [stat, setStat] = useState(readStatNotice);
  const savePreferences = useSetNotificationPreferences({
    mutation: {
      onSuccess: () =>
        void queryClient.invalidateQueries({ queryKey: getListNotificationPreferencesQueryKey() }),
      onError: () => {
        setChannels({});
        notify(t`The setting was not saved. Try again.`);
      },
    },
  });
  const [channels, setChannels] = useState<Partial<Record<RowKey, Channel>>>({});
  const [signedOutAt, setSignedOutAt] = useState<{ count: number; at: Date } | null>(null);
  const savedShortcuts = shortcutsOfSettings(values);
  const base = freshShortcuts({
    preset: savedShortcuts.preset,
    custom: savedShortcuts.custom,
    singleLetter: savedShortcuts.single_letter,
    byPosition: savedShortcuts.by_position,
    wholeSlide: savedShortcuts.whole_slide_key,
  });
  const [shortcuts, setShortcuts] = useState<ShortcutState>(() =>
    sceneShortcuts(shortcutSceneOf(scene), base),
  );
  const [message, setMessage] = useState<{ id: number; text: string } | null>(null);
  const [savedName, setSavedName] = useState<string | null>(null);
  const updateMe = useUpdateMe();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [lastScene, setLastScene] = useState(scene);
  if (scene !== lastScene) {
    setLastScene(scene);
    if (scene !== undefined) setShortcuts(sceneShortcuts(shortcutSceneOf(scene), base));
  }

  const notify = useCallback((text: string) => setMessage({ id: Date.now(), text }), []);
  const apply = useCallback(
    (outcome: Outcome) => {
      const saved = shortcutSettingsOf(outcome.state);
      if (JSON.stringify(saved) !== JSON.stringify(shortcutSettingsOf(shortcuts))) {
        const change = settingValuesOfShortcuts(saved);
        setPicked((previous) => ({ ...previous, ...change }));
        saveShortcutValues({ data: { values: change } });
      }
      setShortcuts(outcome.state);
      if (outcome.message) notify(keyText(outcome.message));
    },
    [notify, shortcuts, saveShortcutValues],
  );
  useKeyCapture(shortcuts, apply);
  function putBack(keys: string[]) {
    setPicked((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([key]) => !keys.includes(key))),
    );
    const saved = resolveSettings({ ...layers, device: readDeviceSettings() });
    applyDensity(saved.density);
    setLengthUnits(saved.length_unit);
    setOutlineMode(saved.outline_mode);
    if (keys.some((key) => key.startsWith("shortcut_"))) {
      const kept = shortcutsOfSettings(saved);
      setShortcuts(
        freshShortcuts({
          preset: kept.preset,
          custom: kept.custom,
          singleLetter: kept.single_letter,
          byPosition: kept.by_position,
          wholeSlide: kept.whole_slide_key,
        }),
      );
    }
    notify(t`The setting was not saved. Try again.`);
  }
  useEffect(() => {
    if (message === null) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  const query = normalQuery(typed);
  const sectionTitles: Record<SettingsSection, string> = {
    display: t`Display`,
    review: t`Review`,
    layout: t`Layout`,
    ai: t`AI and confidence`,
    navigation: t`Navigation and devices`,
    shortcuts: t`Shortcuts`,
    notifications: t`Notifications`,
    privacy: t`Privacy and session`,
    account: t`Account`,
  };
  const shown = shownSection(section, query);
  const visible = visibleSections(query);
  const myPresets = okData(useListDisplayPresets().data) ?? [];
  const presetNames = ["task", ...myPresets.slice(0, 3).map((item) => item.name)];
  const presetName = (name: string) => (name === "task" ? t`Task default` : name);
  const others = sessions.filter((session) => !session.current);
  const changeCalibration = (change: Partial<Calibration>) => {
    setDevice((previous) => ({ ...previous, ...writeCalibration(previous.device, change) }));
    writeNavigation({});
  };
  const channel = (key: RowKey): Channel =>
    channels[key] ??
    (key === "noticeStat"
      ? stat.channel
      : channelOf(preferences.find((item) => item.kind === noticeKinds[key])));
  const chooseChannel = (key: RowKey, choice: Channel) => {
    setChannels((previous) => ({ ...previous, [key]: choice }));
    if (key === "noticeStat") {
      const kept = choice === "quiet" ? "quiet" : "bell";
      writeStatChannel(kept);
      setStat((previous) => ({ ...previous, channel: kept }));
      return;
    }
    const kind = noticeKinds[key];
    if (kind === undefined) return;
    savePreferences.mutate({
      data: {
        preferences: [
          {
            kind: kind as NotificationKind,
            in_app: choice !== "quiet",
            email: choice === "email",
            realtime: false,
          },
        ],
      },
    });
  };
  const workspace = me?.workspaces.find((item) => item.tenant_id === me.active_tenant_id);

  const controls: Record<RowKey, () => ReactNode> = {
    homeLayout: () => (
      <Segments
        label={t`Home`}
        value={values.home_layout}
        pairs={homeLayoutOptions.map((option) => [option.value, option.label])}
        onChange={(value) => {
          const choice = value as HomeLayoutChoice;
          setPicked((previous) => ({ ...previous, home_layout: choice }));
          saveLayers.mutate({
            data: { values: { home_layout: choice === "role" ? null : choice } },
          });
        }}
      />
    ),
    theme: () => (
      <Segments
        label={t`Theme`}
        value={theme}
        pairs={[
          ["dark", t`Dark`],
          ["light", t`Light`],
          ["system", t`System`],
        ]}
        onChange={(value) => {
          setTheme(value as ThemeChoice);
          chooseTheme(value as ThemeChoice);
        }}
      />
    ),
    motion: () => (
      <Segments
        label={t`Motion`}
        value={motionChoice}
        pairs={[
          ["normal", t`Normal`],
          ["presenting", t`Slower`],
          ["reduced", t`Reduced`],
        ]}
        onChange={(value) => {
          setMotionChoice(value as MotionChoice);
          chooseMotion(value as MotionChoice);
        }}
      />
    ),
    textSize: () => (
      <Segments
        label={t`Text size`}
        value={displayDefaults.textSize}
        pairs={[
          ["small", t`Small`],
          ["normal", t`Normal`],
          ["large", t`Large`],
        ]}
        onChange={(value) => chooseDisplayDefault("textSize", value as TextSize)}
      />
    ),
    classPalette: () => (
      <Segments
        label={t`Class colors`}
        value={displayDefaults.classPalette}
        pairs={[
          ["standard", t`Standard`],
          ["safe", t`Color-blind safe`],
        ]}
        onChange={(value) => chooseDisplayDefault("classPalette", value as ClassPalette)}
      />
    ),
    fillOpacity: () => (
      <Stepper
        label={t`Object opacity`}
        value={displayDefaults.fillOpacity}
        unit="%"
        range={fillOpacityRange}
        onChange={(value) => chooseDisplayDefault("fillOpacity", value)}
      />
    ),
    confidenceForm: () => (
      <Segments
        label={t`Confidence shown as`}
        value={displayDefaults.confidence}
        pairs={[
          ["number", t`Number`],
          ["word", t`Word`],
          ["color", t`Color`],
          ["hidden", t`Hidden`],
        ]}
        onChange={(value) => chooseDisplayDefault("confidence", value as ConfidenceForm)}
      />
    ),
    heatmapOpacity: () => (
      <Stepper
        label={t`Heatmap opacity`}
        value={displayDefaults.heatmapOpacity}
        unit="%"
        range={heatmapOpacityRange}
        onChange={(value) => chooseDisplayDefault("heatmapOpacity", value)}
      />
    ),
    colormap: () => (
      <Segments
        label={t`Heatmap colors`}
        value={displayDefaults.colormap}
        pairs={[
          ["viridis", t`Viridis`],
          ["inferno", t`Inferno`],
          ["turbo", t`Turbo`],
        ]}
        onChange={(value) => chooseDisplayDefault("colormap", value as ColormapChoice)}
      />
    ),
    brightness: () => (
      <Stepper
        label={t`Slide brightness`}
        value={slideBrightness}
        unit="%"
        range={brightnessRange}
        onChange={setSlideBrightness}
      />
    ),
    density: () => (
      <Segments
        label={t`Density`}
        value={values.density}
        pairs={[
          ["comfortable", t`Comfortable`],
          ["compact", t`Compact`],
        ]}
        onChange={(value) => {
          const density = value as SettingValues["density"];
          save({ density });
          applyDensity(density);
        }}
      />
    ),
    lengths: () => (
      <Segments
        label={t`Lengths`}
        value={values.length_unit}
        pairs={[
          ["auto", t`µm and mm`],
          ["um", "Always µm"],
        ]}
        onChange={(value) => {
          const lengths = value === "um" ? "um" : "auto";
          save({ length_unit: lengths });
          setLengthUnits(lengths);
        }}
      />
    ),
    language: () => (
      <SegmentedControl
        fill
        aria-label={t`Language`}
        value="en"
        onValueChange={() => undefined}
        options={[
          { value: "en", label: t`English` },
          { value: "cs", label: "Čeština", disabled: true },
        ]}
      />
    ),
    hints: () => (
      <Button
        disabled={seenOrRead.size === 0}
        onClick={() => {
          hints.showAllAgain();
          forgetNotesRead();
          setNotesRead(new Set());
          setHintsShownAgain((count) => count + 1);
          notify(t`Every hint shows again, once, under its setting.`);
        }}
      >
        <Trans>Show all hints again</Trans>
      </Button>
    ),
    magnificationLabel: () => (
      <Segments
        label={t`Magnification label`}
        value={values.magnification_label}
        pairs={[
          ["objective", t`Objective`],
          ["microns-per-pixel", t`µm per pixel`],
        ]}
        onChange={(value) =>
          save({ magnification_label: value as SettingValues["magnification_label"] })
        }
      />
    ),
    presets: () => (
      <Button
        onClick={onEditPresets}
        disabled={onEditPresets === undefined}
        title={onEditPresets === undefined ? t`Open a review task first` : undefined}
      >
        <Icon name="sliders" />
        <Trans>Edit in the Display panel</Trans>
      </Button>
    ),
    tools: () => (
      <Segments
        label={t`Tools`}
        preview="tools"
        value={values.tools}
        pairs={[
          ["rail", t`Left rail`],
          ["dock", t`Bottom dock`],
        ]}
        onChange={(value) => save({ tools: value as SettingValues["tools"] })}
      />
    ),
    panelWidth: () => (
      <Segments
        label={t`Side panel width`}
        value={String(values.side_panel_width)}
        pairs={[
          ["300", t`Narrow`],
          ["340", t`Default`],
          ["420", t`Wide`],
        ]}
        onChange={(value) => save({ side_panel_width: Number(value), hide_side_panel: false })}
      />
    ),
    hidePanel: () =>
      toggle(t`Hide the panel`, values.hide_side_panel, (value) =>
        save({ hide_side_panel: value }),
      ),
    panelMoving: () => (
      <Segments
        label={t`Panel while moving`}
        value={values.panel_while_moving}
        pairs={[
          ["pinned", t`Stays put`],
          ["auto", t`Hides while panning`],
        ]}
        onChange={(value) =>
          save({ panel_while_moving: value as SettingValues["panel_while_moving"] })
        }
      />
    ),
    minimap: () => (
      <Segments
        label={t`Minimap`}
        value={values.minimap}
        pairs={[
          ["useful", t`When useful`],
          ["always", t`Always`],
          ["never", t`Never`],
        ]}
        onChange={(value) => save({ minimap: value as SettingValues["minimap"] })}
      />
    ),
    strip: () => toggle(t`Pinned slide strip`, pinnedStrip, setPinnedStrip),
    defaultPreset: () => (
      <Segments
        label={t`Default preset`}
        value={String(values.default_preset < presetNames.length ? values.default_preset : 0)}
        pairs={presetNames.map((name, index) => [String(index), presetName(name)])}
        onChange={(value) => {
          const index = Number(value);
          save({ default_preset: index });
          notify(
            t`${presetName(presetNames[index] ?? "task")} is your default preset. Settings a task locks still follow the task.`,
          );
        }}
      />
    ),
    outlineMode: () => (
      <Segments
        label={t`Outline display`}
        value={values.outline_mode}
        pairs={outlineModeChoices.map((choice) => [choice, outlineModeLabels[choice]])}
        onChange={(value) => {
          setOutlineMode(value as OutlineModeChoice);
          save({ outline_mode: value as OutlineModeChoice });
        }}
      />
    ),
    confidenceWording: () => {
      const current =
        picked.confidence_wording ??
        wordingNow({ lab: layers.lab, personal: layers.personal, device: {} });
      return (
        <span className="grid gap-1.5">
          <Segments
            label={t`Confidence wording`}
            value={current}
            pairs={wordingPairs}
            onChange={(value) => save({ confidence_wording: value as WordingSetting })}
          />
          <small className="text-caption text-fg-dim" data-slot="wording-example">
            <Trans>Example: {wordingExample(current)}</Trans>
          </small>
        </span>
      );
    },
    decisionCutoff: () =>
      lockedValue(`${values.decision_cutoff}%`, t`Set by your lab for everyone`),
    tierOutline: () => (
      <Segments
        label={t`Outline model tier`}
        value={values.tier_outline}
        pairs={[
          ["best", t`Best`],
          ["good", t`Good`],
          ["fast", t`Fast`],
        ]}
        onChange={(value) => save({ tier_outline: value as SettingValues["tier_outline"] })}
      />
    ),
    trackRecord: () =>
      toggle(t`Track record block`, values.inspector_track_record, (value) =>
        save({ inspector_track_record: value }),
      ),
    calibration: () =>
      toggle(t`Calibration details block`, values.inspector_calibration, (value) =>
        save({ inspector_calibration: value }),
      ),
    modelWarnings: () =>
      toggle(t`Model warnings`, values.model_warnings, (value) => save({ model_warnings: value })),
    device: () => (
      <Segments
        label={t`Main input device`}
        value={device.device}
        pairs={[
          ["mouse", t`Mouse`],
          ["trackpad", t`Trackpad`],
          ["spacemouse", "SpaceMouse"],
          ["gamepad", t`Gamepad`],
          ["pen", "Pen"],
        ]}
        onChange={(value) => {
          writeDeviceSetting("device", value);
          if (value === "spacemouse" && hasWebHid(navigator)) {
            void requestSpaceMouse((navigator as unknown as { hid: HidLike }).hid);
          }
          writeNavigation({});
          setDevice((previous) => ({ ...previous, device: value, ...readCalibration(value) }));
        }}
      />
    ),
    wheel: () => (
      <Segments
        label={t`Mouse wheel`}
        value={navigation.wheel}
        pairs={[
          ["zoom", t`Zoom`],
          ["pan", "Pan"],
          ["detect", t`Detect device`],
        ]}
        onChange={(value) => changeNavigation({ wheel: value as WheelChoice })}
      />
    ),
    doubleClick: () => (
      <Segments
        label={t`Double-click`}
        value={values.double_click}
        pairs={[
          ["zoom", t`Zoom in 2×`],
          ["toggle", t`Last two magnifications`],
        ]}
        onChange={(value) => save({ double_click: value as SettingValues["double_click"] })}
      />
    ),
    speed: () => (
      <Stepper
        label={t`Pan and zoom speed`}
        value={device.speed}
        unit=""
        range={calibrationRanges.speed}
        onChange={(value) => changeCalibration({ speed: value })}
      />
    ),
    deadZone: () => (
      <Stepper
        label={t`Dead zone`}
        value={device.deadZone}
        unit="%"
        range={calibrationRanges.deadZone}
        onChange={(value) => changeCalibration({ deadZone: value })}
      />
    ),
    invertZoom: () =>
      toggle(t`Invert zoom direction`, navigation.invertZoom, (value) =>
        changeNavigation({ invertZoom: value }),
      ),
    spaceMouseRotation: () =>
      toggle("SpaceMouse rotation", device.spaceMouseRotation, (value) => {
        writeDeviceSetting("spaceMouseRotation", value);
        setDevice((previous) => ({ ...previous, spaceMouseRotation: value }));
      }),
    feel: () => (
      <Segments
        label={t`Camera feel`}
        value={navigation.feel}
        pairs={[
          ["smooth", t`Smooth`],
          ["precise", t`Precise`],
          ["instant", t`Instant`],
        ]}
        onChange={(value) => {
          chooseFeel(value as Navigation["feel"]);
          setNavigation(readNavigation());
        }}
      />
    ),
    coasting: () =>
      toggle(t`Coasting`, navigation.coasting, (value) => changeNavigation({ coasting: value })),
    animatedJumps: () =>
      toggle(t`Animated jumps`, navigation.animatedJumps, (value) =>
        changeNavigation({ animatedJumps: value }),
      ),
    zoomAnchor: () => (
      <Segments
        label={t`Zoom anchor`}
        value={navigation.zoomAnchor}
        pairs={[
          ["cursor", t`Cursor`],
          ["centre", t`View centre`],
        ]}
        onChange={(value) => changeNavigation({ zoomAnchor: value as Navigation["zoomAnchor"] })}
      />
    ),
    objectiveDetents: () =>
      toggle(t`Objective detents`, navigation.objectiveDetents, (value) =>
        changeNavigation({ objectiveDetents: value }),
      ),
    feelPreview: () => <FeelPreview navigation={navigation} calibration={device} />,
    noticeTask: () => notice("noticeTask", t`A task is given to me`),
    noticeMention: () => notice("noticeMention", t`Someone mentions me`),
    noticeReply: () => notice("noticeReply", t`Someone replies to me`),
    noticeStat: () => notice("noticeStat", t`A STAT task is given to me`, ["bell", "quiet"]),
    statSound: () =>
      toggle(t`Sound for STAT tasks`, stat.sound, (value) => {
        writeStatSound(value);
        setStat((previous) => ({ ...previous, sound: value }));
      }),
    noticeRun: () => notice("noticeRun", t`A model run finishes`),
    noticeDue: () => notice("noticeDue", t`A reminder before a due date`),
    analytics: () =>
      values.analytics_policy === "person"
        ? toggle(t`Share usage statistics`, !values.analytics_opt_out, (value) =>
            save({ analytics_opt_out: !value }),
          )
        : lockedValue(
            values.analytics_policy === "on" ? "On" : "Off",
            t`Set by your lab for everyone`,
          ),
    lockAfter: () => lockAfterText(policy?.idle_lock_minutes),
    passkeys: () => (
      <span className="inline-flex flex-wrap items-center gap-3">
        {passkeys.length === 0 ? (
          <span className="text-body text-fg">
            <Trans>None saved</Trans>
          </span>
        ) : (
          passkeys.map((item) => (
            <span key={item.id} className="inline-flex items-center gap-2">
              <span className="text-body text-fg">{item.name}</span>
              <Button
                size="sm"
                aria-label={t`Remove the passkey ${item.name}`}
                disabled={removePasskey.isPending && removePasskey.variables?.passkeyId !== item.id}
                busy={removePasskey.isPending && removePasskey.variables?.passkeyId === item.id}
                onClick={() =>
                  removePasskey.mutate(
                    { passkeyId: item.id },
                    {
                      onSuccess: () => {
                        notify(t`Passkey removed. It no longer signs you in`);
                        void queryClient.invalidateQueries({
                          queryKey: getListPasskeysQueryKey(),
                        });
                      },
                      onError: () => notify(t`Could not remove the passkey. Try again.`),
                    },
                  )
                }
              >
                <Trans>Remove</Trans>
              </Button>
            </span>
          ))
        )}
        <Button busy={addingPasskey} onClick={savePasskeyHere}>
          <Icon name="key" />
          <Trans>Add a passkey</Trans>
        </Button>
        {confirmingPasskey ? (
          <FreshSignInModal
            reason="passkey"
            email={me?.email ?? ""}
            onClose={() => setConfirmingPasskey(false)}
            onConfirmed={() => {
              setConfirmingPasskey(false);
              savePasskeyHere();
            }}
          />
        ) : null}
      </span>
    ),
    otherDevices: () =>
      others.length === 0 ? (
        <span className="text-body text-fg">
          <Trans>Only this device</Trans>
        </span>
      ) : (
        <Button
          busy={endOthers.isPending}
          onClick={() =>
            endOthers.mutate(undefined, {
              onSuccess: (response) => {
                const count = response.status === 200 ? response.data.ended : others.length;
                setSignedOutAt({ count, at: now() });
                notify(
                  plural(count, {
                    one: "Signed out of the # other device",
                    other: "Signed out of the # other devices",
                  }),
                );
                void queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
              },
            })
          }
        >
          <Trans>Sign out on other devices</Trans>
        </Button>
      ),
    name: () => (
      <span className="inline-flex items-center gap-2">
        <PersonAvatar person={personOf(me)} size={20} />
        <Input
          aria-label={t`Name`}
          maxLength={200}
          className="w-64"
          value={nameDraft ?? shownName}
          onChange={(event) => setNameDraft(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              event.stopPropagation();
              setNameDraft(null);
            }
          }}
        />
      </span>
    ),
    email: () => lockedValue(me?.email ?? "", t`Comes from your sign-in`, "font-mono"),
    role: () => lockedValue(me?.title ?? "", t`Set by your lab admin`),
    workspace: () => lockedValue(workspace?.name ?? "", t`Set by your lab admin`),
  };

  const shownName = savedName ?? me?.display_name ?? "";

  function savePasskeyHere() {
    setAddingPasskey(true);
    addPasskey().then(
      () => {
        setAddingPasskey(false);
        if (me?.email) rememberPasskeyEmail(me.email);
        notify(t`Passkey saved. Next time sign in with it instead of your password`);
        void queryClient.invalidateQueries({ queryKey: getListPasskeysQueryKey() });
      },
      (error: unknown) => {
        setAddingPasskey(false);
        if (needsFreshSignIn(error)) {
          setConfirmingPasskey(true);
          return;
        }
        if (!(error instanceof PasskeyCancelledError)) {
          notify(t`Could not save the passkey. Try again.`);
        }
      },
    );
  }

  function commitName() {
    const next = (nameDraft ?? shownName).trim();
    setNameDraft(null);
    if (next === shownName) return;
    if (next === "") {
      notify(t`Your name can't be empty`);
      return;
    }
    setSavedName(next);
    updateMe.mutate(
      { data: { display_name: next } },
      {
        onSuccess: () => {
          notify(t`Name saved`);
          void queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        },
        onError: () => {
          setSavedName(null);
          notify(t`Your name was not saved. Try again.`);
        },
      },
    );
  }

  function lockedValue(value: string, reason: string, className?: string) {
    return (
      <span className="inline-flex items-center gap-2" data-locked>
        <Icon name="lock" size="xs" label={t`Locked`} className="text-fg-faint" />
        <span className={className}>{value}</span>
        <small className="text-caption text-fg-faint">{reason}</small>
      </span>
    );
  }

  function notice(key: RowKey, label: string, offered = ["email", "bell", "quiet"]) {
    return (
      <Segments
        label={label}
        value={channel(key)}
        pairs={(
          [
            ["email", t`Email`],
            ["bell", t`Bell`],
            ["quiet", t`Quiet`],
          ] as [string, string][]
        ).filter(([value]) => offered.includes(value))}
        onChange={(value) => chooseChannel(key, value as Channel)}
      />
    );
  }

  const help = (item: SettingRow): string => {
    if (item.key !== "otherDevices") return item.help;
    if (signedOutAt && others.length === 0) {
      const at = clockTime(signedOutAt.at);
      return plural(signedOutAt.count, {
        one: `Signed out of # other device at ${at}. They ask for a sign-in next time.`,
        other: `Signed out of # other devices at ${at}. They ask for a sign-in next time.`,
      });
    }
    if (others.length === 0) return t`No other device is signed in.`;
    const names = andJoin(others.map((session) => withArticle(deviceName(session.user_agent))));
    if (others.length === 2) return t`Two other devices are signed in: ${names}.`;
    return plural(others.length, {
      one: `# other device is signed in: ${names}.`,
      other: `# other devices are signed in: ${names}.`,
    });
  };

  const facts: RowKey[] = ["lockAfter"];
  const factIcons = { name: "user", email: "mail", role: "flag", workspace: "folder" } as const;

  const sectionKey = shown?.key;
  const [entry, setEntry] = useState({
    key: sectionKey,
    again: hintsShownAgain,
    seen: seenOrRead,
  });
  if (entry.key !== sectionKey || entry.again !== hintsShownAgain) {
    setEntry({
      key: sectionKey,
      again: hintsShownAgain,
      seen: entry.again !== hintsShownAgain ? new Set<string>() : seenOrRead,
    });
  }
  const notedRows =
    sectionKey === undefined || sectionKey === "shortcuts"
      ? []
      : matchingRows(sectionKey, query)
          .filter(showsOnce)
          .map((item) => hintId(item.key));
  const leavingNotes = useRef<string[]>([]);
  const visiting = useRef<string | undefined>(undefined);
  useEffect(() => {
    leavingNotes.current = notedRows;
  });
  useEffect(() => {
    if (sectionKey === undefined) return;
    visiting.current = sectionKey;
    return () => {
      const leaving = leavingNotes.current;
      visiting.current = undefined;
      setTimeout(() => {
        if (visiting.current !== sectionKey) setNotesRead(rememberNotesRead(leaving));
      }, 0);
    };
  }, [sectionKey]);

  const body = (() => {
    if (shown === undefined) {
      return <SettingsEmpty query={typed.trim()} onClear={() => onQuery("")} />;
    }
    if (shown.key === "shortcuts") {
      return <ShortcutsSection state={shortcuts} query={query} apply={apply} notify={notify} />;
    }
    const rows = matchingRows(shown.key, query);
    if (shown.key === "account") {
      return (
        <div className="pt-1.5">
          {rows.map((item) => (
            <SettingsFact
              key={item.key}
              icon={factIcons[item.key as keyof typeof factIcons]}
              label={item.label}
            >
              {controls[item.key]()}
            </SettingsFact>
          ))}
        </div>
      );
    }
    return (
      <SettingsRows>
        {rows.map((item) => (
          <SettingsRow
            key={item.key}
            label={item.label}
            {...(showsOnce(item)
              ? {
                  note: item.help,
                  noteHidden: entry.seen.has(hintId(item.key)),
                  onControlChange: () => hints.markSeen([hintId(item.key)]),
                }
              : { help: help(item) })}
            scope={item.scope}
            fact={facts.includes(item.key)}
          >
            {controls[item.key]()}
          </SettingsRow>
        ))}
      </SettingsRows>
    );
  })();

  const needed =
    section === "account"
      ? [sessionsQuery, passkeysQuery]
      : section === "notifications"
        ? [preferencesQuery]
        : [];
  if (needed.some(failedToLoad)) {
    return (
      <LoadFailedModal
        heading={t`Settings`}
        title={t`Settings could not load`}
        queries={needed}
        onClose={onClose}
      />
    );
  }
  return (
    <SettingsDialog
      modal={!touring}
      title={shown ? sectionTitles[shown.key] : t`Settings`}
      hint={query && shown ? t`Matching "${typed.trim()}"` : undefined}
      onOpenChange={(open) => {
        if (open) return;
        if (shortcuts.recording !== null || shortcuts.finding) {
          if (!isListening(shortcuts)) setShortcuts(cancelRecording(shortcuts));
          return;
        }
        onClose();
      }}
      nav={
        <SettingsNav
          data-tour="settings-nav"
          query={typed}
          onQueryChange={onQuery}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !query) return;
            event.preventDefault();
            event.stopPropagation();
            onQuery("");
          }}
          empty={visible.length === 0 ? t`No section matches` : undefined}
        >
          {visible.map((item) => (
            <SettingsNavItem
              key={item.key}
              icon={item.icon}
              label={sectionTitles[item.key]}
              current={item.key === shown?.key}
              count={query && item.key !== "shortcuts" ? matchCount(item.key, query) : undefined}
              onClick={() => (item.key === shown?.key ? undefined : onSection(item.key))}
            />
          ))}
          <SettingsScopeLegend />
        </SettingsNav>
      }
    >
      {body}
      {message ? (
        <Toast key={message.id} className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2">
          {message.text}
        </Toast>
      ) : null}
    </SettingsDialog>
  );
}
