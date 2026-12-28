import { minPasswordLength } from "./sign-in-rules.ts";

export type SignUpDetails = {
  name: string;
  email: string;
  password: string;
  acceptedTerms: boolean;
};

export const setupAfterSignUp = "/setup?step=role";

export const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export type SignUpField = "name" | "email" | "password" | "terms";

export function signUpFault(details: SignUpDetails): { field: SignUpField; text: string } | null {
  if (details.name.trim() === "") return { field: "name", text: "Enter your name." };
  if (!looksLikeEmail(details.email)) {
    return { field: "email", text: "Enter your work email, like name@institution.org." };
  }
  if (details.password.length < minPasswordLength) {
    return {
      field: "password",
      text: `Use at least ${minPasswordLength} characters for the password.`,
    };
  }
  if (!details.acceptedTerms) {
    return { field: "terms", text: "Agree to the terms and the data processing agreement." };
  }
  return null;
}

export const signUpProblem = (details: SignUpDetails): string | null =>
  signUpFault(details)?.text ?? null;

export function strengthLine(label: string, password: string): string {
  return password === "" ? "" : `${label} · ${password.length} characters`;
}
