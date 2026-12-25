const key = (visitId: string) => `vanirx-link-${visitId}`;

/** The server keeps only a hash of the link, so this browser tab holds the one readable copy. */
export function rememberLink(visitId: string, token: string): void {
  sessionStorage.setItem(key(visitId), token);
}

export const recallLink = (visitId: string): string | null => sessionStorage.getItem(key(visitId));

export const forgetLink = (visitId: string): void => sessionStorage.removeItem(key(visitId));
