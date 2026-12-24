import { useLingui } from "@lingui/react/macro";
import { ApiError } from "@parfocal/api-client";
import { CodeBoxes } from "@parfocal/ui/components/auth";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@parfocal/ui/components/input-group";
import { type KeyboardEvent, useEffect, useState } from "react";
import { codeCharacters, codeLength } from "./sign-in-rules.ts";

export const handled = { mutation: { onError: () => undefined } };

export const onEnter = (action: () => void) => (event: KeyboardEvent) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  action();
};

export const problemText = (error: unknown, fallback: string) =>
  error instanceof ApiError && error.problem?.title ? error.problem.title : fallback;

export function PasswordInput({
  label,
  id,
  value,
  onChange,
  onSubmit,
  fresh = false,
  required = false,
}: {
  fresh?: boolean;
  required?: boolean;
  label: string;
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
}) {
  const { t } = useLingui();

  const [shown, setShown] = useState(false);
  return (
    <InputGroup className="h-9 rounded-ctl bg-surf-field">
      <InputGroupInput
        id={id}
        aria-label={label}
        aria-required={required}
        type={shown ? "text" : "password"}
        value={value}
        autoComplete={`${fresh ? "new" : "current"}-password`}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onSubmit ? onEnter(onSubmit) : undefined}
        className="font-mono"
      />
      <InputGroupAddon align="inline-end">
        <IconButton
          icon={shown ? "eye-off" : "eye"}
          size="xs"
          label={shown ? t`Hide what you typed` : t`Show what you typed`}
          onClick={() => setShown(!shown)}
        />
      </InputGroupAddon>
    </InputGroup>
  );
}

export function CodeInput({
  label,
  value,
  onChange,
  onSubmit,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="relative">
      <CodeBoxes digits={value} aria-hidden="true" />
      <input
        aria-label={label}
        autoCapitalize="characters"
        autoComplete="one-time-code"
        maxLength={codeLength}
        value={value}
        onChange={(event) => onChange(codeCharacters(event.target.value))}
        onKeyDown={onEnter(() => value.length === codeLength && onSubmit())}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
      />
    </div>
  );
}

export function useCountdown(initial: number): [number, (seconds: number) => void] {
  const [secondsLeft, setSecondsLeft] = useState(initial);
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);
  return [secondsLeft, setSecondsLeft];
}
