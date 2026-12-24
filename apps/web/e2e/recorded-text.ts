export const withoutImageBytes = (stored: string): string =>
  stored
    .replace(/(\\*"base64\\*":\\*")[A-Za-z0-9+/=]*/g, "$1")
    .replace(/(data:[\w./+-]+;base64,)[A-Za-z0-9+/=]*/g, "$1");
